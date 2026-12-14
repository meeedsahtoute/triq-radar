import fs from "node:fs/promises";
import path from "node:path";
import { MOROCCO_FIXED_RADARS } from "@/data/moroccoFixedRadars";
import { resolveWritableDataDir } from "@/lib/dataDir";
import { haversineDistanceMeters } from "@/lib/geo";
import type { FixedRadar, FixedRadarKind } from "@/types/triq";

const OVERPASS_ENDPOINTS = [
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://lz4.overpass-api.de/api/interpreter",
];

// Fetches both node speed cameras and maxspeed enforcement relations across Morocco
const OVERPASS_QUERY =
  '[out:json][timeout:40];(node["highway"="speed_camera"](27.6,-13.2,35.95,-1.0);relation["enforcement"="maxspeed"](27.6,-13.2,35.95,-1.0););out center;';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const OSM_DEDUP_RADIUS_METERS = 500;

interface OverpassMember {
  type?: string;
  ref?: number;
  role?: string;
  lat?: number;
  lon?: number;
}

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  members?: OverpassMember[];
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

interface FixedRadarCachePayload {
  cachedAt: number;
  osmRadars: FixedRadar[];
}

export interface FixedRadarsFeedResult {
  radars: FixedRadar[];
  osmCount: number;
  curatedCount: number;
  communityEstimateCount: number;
  totalCount: number;
  cachedAt: number;
  sourceStatus:
    | "cached_osm_and_curated"
    | "overpass_and_curated"
    | "curated_fallback";
}

export interface GetFixedRadarsOptions {
  maxOverpassTimeoutMs?: number;
  skipLiveOverpass?: boolean;
}

let memoryCache: FixedRadarCachePayload | null = null;

export function resetFixedRadarsMemoryCacheForTests(): void {
  memoryCache = null;
}

function getCacheFilePath(): string {
  return path.join(resolveWritableDataDir(), "fixed-radars-cache.json");
}

function parseDirectionMetadata(raw?: string): {
  bearingDeg?: number;
  bidirectional?: boolean;
} {
  if (!raw) return {};
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower.includes("bidir") ||
    lower === "both" ||
    trimmed.includes("↔")
  ) {
    return { bidirectional: true };
  }
  const num = Number(trimmed);
  if (Number.isFinite(num) && num >= 0 && num <= 360) {
    return { bearingDeg: Math.round(num % 360), bidirectional: false };
  }
  const cardinalMap: Record<string, number> = {
    n: 0,
    north: 0,
    ne: 45,
    e: 90,
    east: 90,
    se: 135,
    s: 180,
    south: 180,
    sw: 225,
    w: 270,
    west: 270,
    nw: 315,
  };
  if (lower in cardinalMap) {
    return { bearingDeg: cardinalMap[lower], bidirectional: false };
  }
  return {};
}

function inferFixedRadarKind(
  tags: Record<string, string>,
  name: string,
): FixedRadarKind {
  const combined = `${name} ${tags.description ?? ""} ${tags["camera:type"] ?? ""}`.toLowerCase();
  if (combined.includes("tourelle")) return "tourelle";
  if (combined.includes("poliscan") || combined.includes("autonome")) {
    return "autonomous";
  }
  if (
    combined.includes("feu") ||
    combined.includes("red_light") ||
    tags.enforcement === "traffic_signals"
  ) {
    return "red_light";
  }
  if (
    combined.includes("tronçon") ||
    combined.includes("troncon") ||
    tags.enforcement === "average_speed"
  ) {
    return "average_speed";
  }
  return "standard";
}

function parseSpeedLimit(raw?: string): number | undefined {
  if (!raw) return undefined;
  const num = Number.parseInt(raw, 10);
  if (!Number.isFinite(num) || num < 20 || num > 140) return undefined;
  return num;
}

function resolveElementCoords(
  el: OverpassElement,
  nodeCoordsById: Map<number, { lat: number; lng: number }>,
): { lat: number; lng: number } | null {
  if (typeof el.lat === "number" && typeof el.lon === "number") {
    return { lat: el.lat, lng: el.lon };
  }
  if (
    typeof el.center?.lat === "number" &&
    typeof el.center?.lon === "number"
  ) {
    return { lat: el.center.lat, lng: el.center.lon };
  }
  if (Array.isArray(el.members)) {
    const preferred =
      el.members.find((m) => m.role === "device") ?? el.members[0];
    if (
      preferred &&
      typeof preferred.lat === "number" &&
      typeof preferred.lon === "number"
    ) {
      return { lat: preferred.lat, lng: preferred.lon };
    }
    if (preferred?.type === "node" && typeof preferred.ref === "number") {
      const resolved = nodeCoordsById.get(preferred.ref);
      if (resolved) return resolved;
    }
  }
  return null;
}

/**
 * Merges live OSM speed cameras (`osm_verified`) with unverified curated
 * reference markers (`community_estimate`), deduplicating any curated marker
 * within 500m of a real OSM camera.
 */
export function mergeAndTagRadars(osmRadars: FixedRadar[]): FixedRadar[] {
  const verifiedOsm: FixedRadar[] = osmRadars.map((osm) => {
    const nearestCurated = MOROCCO_FIXED_RADARS.find(
      (cur) =>
        haversineDistanceMeters(
          { lat: cur.lat, lng: cur.lng },
          { lat: osm.lat, lng: osm.lng },
        ) <= OSM_DEDUP_RADIUS_METERS,
    );

      const hasGenericName = osm.name === "Radar Fixe OSM";
      const dirMeta = parseDirectionMetadata(
        osm.direction ?? nearestCurated?.direction,
      );
      return {
        ...osm,
        name: hasGenericName && nearestCurated ? nearestCurated.name : osm.name,
        road:
          osm.road === "Route Nationale / Autoroute" && nearestCurated
            ? nearestCurated.road
            : osm.road,
        city:
          osm.city === "Maroc" && nearestCurated ? nearestCurated.city : osm.city,
        ...(typeof osm.bearingDeg === "number"
          ? { bearingDeg: osm.bearingDeg }
          : typeof dirMeta.bearingDeg === "number"
            ? { bearingDeg: dirMeta.bearingDeg }
            : {}),
        ...(typeof osm.bidirectional === "boolean"
          ? { bidirectional: osm.bidirectional }
          : typeof dirMeta.bidirectional === "boolean"
            ? { bidirectional: dirMeta.bidirectional }
            : {}),
        source: "osm",
        verificationStatus: "osm_verified",
      };
  });

  const communityEstimates: FixedRadar[] = MOROCCO_FIXED_RADARS.filter(
    (cur) =>
      !verifiedOsm.some(
        (osm) =>
          haversineDistanceMeters(
            { lat: cur.lat, lng: cur.lng },
            { lat: osm.lat, lng: osm.lng },
          ) <= OSM_DEDUP_RADIUS_METERS,
      ),
  ).map((cur) => {
    const dirMeta = parseDirectionMetadata(cur.direction);
    return {
      ...cur,
      ...(typeof dirMeta.bearingDeg === "number"
        ? { bearingDeg: dirMeta.bearingDeg }
        : {}),
      ...(typeof dirMeta.bidirectional === "boolean"
        ? { bidirectional: dirMeta.bidirectional }
        : {}),
      source: "curated",
      verificationStatus: "community_estimate",
    };
  });

  return [...verifiedOsm, ...communityEstimates];
}

async function readDiskCache(
  nowMs: number,
): Promise<FixedRadarCachePayload | null> {
  try {
    const raw = await fs.readFile(getCacheFilePath(), "utf8");
    const parsed = JSON.parse(raw) as Partial<FixedRadarCachePayload>;
    if (
      typeof parsed.cachedAt === "number" &&
      nowMs - parsed.cachedAt < CACHE_TTL_MS &&
      Array.isArray(parsed.osmRadars) &&
      parsed.osmRadars.length > 0
    ) {
      return {
        cachedAt: parsed.cachedAt,
        osmRadars: parsed.osmRadars,
      };
    }
  } catch {
    // Missing or stale cache
  }
  return null;
}

async function writeDiskCache(payload: FixedRadarCachePayload): Promise<void> {
  try {
    const filePath = getCacheFilePath();
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(payload), "utf8");
  } catch {
    // Ignore cache write failures on read-only filesystems
  }
}

export async function fetchOsmRadarsFromOverpass(
  timeoutMs: number = 36_000,
): Promise<FixedRadar[] | null> {
  const maxAttemptsPerMirror = timeoutMs >= 15_000 ? 2 : 1;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    for (let attempt = 1; attempt <= maxAttemptsPerMirror; attempt += 1) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const url = `${endpoint}?data=${encodeURIComponent(OVERPASS_QUERY)}`;
        const response = await fetch(url, {
          method: "GET",
          headers: {
            "User-Agent": "TriqRadar/1.0 (+https://triq-radar.vercel.app)",
            Accept: "application/json",
          },
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (!response.ok) {
          if (
            attempt < maxAttemptsPerMirror &&
            (response.status === 502 ||
              response.status === 503 ||
              response.status === 504)
          ) {
            await new Promise((resolve) => setTimeout(resolve, 750));
            continue;
          }
          break;
        }
        const text = await response.text();
        if (!text.trim().startsWith("{")) break;

        const parsed = JSON.parse(text) as OverpassResponse;
        if (!Array.isArray(parsed.elements)) break;

        const nodeCoordsById = new Map<number, { lat: number; lng: number }>();
        for (const el of parsed.elements) {
          if (
            el.type === "node" &&
            typeof el.lat === "number" &&
            typeof el.lon === "number"
          ) {
            nodeCoordsById.set(el.id, { lat: el.lat, lng: el.lon });
          }
        }

        const osmRadars: FixedRadar[] = [];
        const seenKeys = new Set<string>();

        for (const el of parsed.elements) {
          if (el.type !== "node" && el.type !== "relation") continue;
          const coords = resolveElementCoords(el, nodeCoordsById);
          if (!coords) continue;

          const key = `${el.type}-${el.id}`;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);

          const tags = el.tags ?? {};
          const speed = parseSpeedLimit(tags.maxspeed);
          const radarName = tags.name || tags.ref || "Radar Fixe OSM";
          const dirMeta = parseDirectionMetadata(tags.direction);
          const radarKind = inferFixedRadarKind(tags, radarName);
          osmRadars.push({
            id: `osm-${key}`,
            lat: coords.lat,
            lng: coords.lng,
            name: radarName,
            road:
              tags.ref || tags["addr:street"] || "Route Nationale / Autoroute",
            city: tags["addr:city"] || "Maroc",
            radarKind,
            ...(typeof dirMeta.bearingDeg === "number"
              ? { bearingDeg: dirMeta.bearingDeg }
              : {}),
            ...(typeof dirMeta.bidirectional === "boolean"
              ? { bidirectional: dirMeta.bidirectional }
              : radarKind === "tourelle" || radarKind === "autonomous"
                ? { bidirectional: true }
                : {}),
            ...(typeof speed === "number" ? { speedLimit: speed } : {}),
            ...(tags.direction ? { direction: tags.direction } : {}),
            source: "osm",
            verificationStatus: "osm_verified",
          });
        }

        if (osmRadars.length > 0) {
          return osmRadars;
        }
        break;
      } catch {
        break;
      }
    }
  }
  return null;
}

export async function getFixedRadarsFeed(
  options?: GetFixedRadarsOptions,
): Promise<FixedRadarsFeedResult> {
  const nowMs = Date.now();

  if (
    memoryCache &&
    memoryCache.osmRadars.length > 0 &&
    nowMs - memoryCache.cachedAt < CACHE_TTL_MS
  ) {
    const radars = mergeAndTagRadars(memoryCache.osmRadars);
    return {
      radars,
      osmCount: memoryCache.osmRadars.length,
      curatedCount: MOROCCO_FIXED_RADARS.length,
      communityEstimateCount: radars.filter(
        (r) => r.verificationStatus === "community_estimate",
      ).length,
      totalCount: radars.length,
      cachedAt: memoryCache.cachedAt,
      sourceStatus: "cached_osm_and_curated",
    };
  }

  const diskCache = await readDiskCache(nowMs);
  if (diskCache) {
    memoryCache = diskCache;
    const radars = mergeAndTagRadars(diskCache.osmRadars);
    return {
      radars,
      osmCount: diskCache.osmRadars.length,
      curatedCount: MOROCCO_FIXED_RADARS.length,
      communityEstimateCount: radars.filter(
        (r) => r.verificationStatus === "community_estimate",
      ).length,
      totalCount: radars.length,
      cachedAt: diskCache.cachedAt,
      sourceStatus: "cached_osm_and_curated",
    };
  }

  const skipNetwork =
    options?.skipLiveOverpass ?? process.env.VITEST === "true";

  if (!skipNetwork) {
    const osmRadars = await fetchOsmRadarsFromOverpass(
      options?.maxOverpassTimeoutMs ?? 36_000,
    );
    if (osmRadars && osmRadars.length > 0) {
      const payload: FixedRadarCachePayload = { cachedAt: nowMs, osmRadars };
      memoryCache = payload;
      await writeDiskCache(payload);
      const radars = mergeAndTagRadars(osmRadars);
      return {
        radars,
        osmCount: osmRadars.length,
        curatedCount: MOROCCO_FIXED_RADARS.length,
        communityEstimateCount: radars.filter(
          (r) => r.verificationStatus === "community_estimate",
        ).length,
        totalCount: radars.length,
        cachedAt: nowMs,
        sourceStatus: "overpass_and_curated",
      };
    }
  }

  const fallbackRadars = mergeAndTagRadars([]);
  return {
    radars: fallbackRadars,
    osmCount: 0,
    curatedCount: fallbackRadars.length,
    communityEstimateCount: fallbackRadars.length,
    totalCount: fallbackRadars.length,
    cachedAt: nowMs,
    sourceStatus: "curated_fallback",
  };
}
