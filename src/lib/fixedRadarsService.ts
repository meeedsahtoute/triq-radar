import fs from "node:fs/promises";
import path from "node:path";
import { MOROCCO_FIXED_RADARS } from "@/data/moroccoFixedRadars";
import { resolveWritableDataDir } from "@/lib/dataDir";
import { haversineDistanceMeters } from "@/lib/geo";
import type { FixedRadar, FixedRadarKind } from "@/types/triq";

const LUFOP_ENDPOINT = "https://api.lufop.net/api";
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
  lufopRadars?: FixedRadar[];
}

export interface FixedRadarsFeedResult {
  radars: FixedRadar[];
  osmCount: number;
  lufopCount: number;
  curatedCount: number;
  communityEstimateCount: number;
  totalCount: number;
  cachedAt: number;
  sourceStatus:
    | "cached_osm_and_curated"
    | "cached_osm_lufop_and_curated"
    | "cached_lufop_and_curated"
    | "overpass_and_curated"
    | "overpass_lufop_and_curated"
    | "lufop_and_curated"
    | "curated_fallback";
}

export interface GetFixedRadarsOptions {
  maxOverpassTimeoutMs?: number;
  skipLiveOverpass?: boolean;
  skipLiveLufop?: boolean;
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

function enrichFixedRadarFromCurated(
  radar: FixedRadar,
  genericName: string,
  source: FixedRadar["source"],
  verificationStatus: FixedRadar["verificationStatus"],
): FixedRadar {
  const nearestCurated = MOROCCO_FIXED_RADARS.find(
    (cur) =>
      haversineDistanceMeters(
        { lat: cur.lat, lng: cur.lng },
        { lat: radar.lat, lng: radar.lng },
      ) <= OSM_DEDUP_RADIUS_METERS,
  );

  const hasGenericName = radar.name === genericName;
  const dirMeta = parseDirectionMetadata(
    radar.direction ?? nearestCurated?.direction,
  );

  return {
    ...radar,
    name: hasGenericName && nearestCurated ? nearestCurated.name : radar.name,
    road:
      radar.road === "Route Nationale / Autoroute" && nearestCurated
        ? nearestCurated.road
        : radar.road,
    city:
      radar.city === "Maroc" && nearestCurated ? nearestCurated.city : radar.city,
    ...(typeof radar.bearingDeg === "number"
      ? { bearingDeg: radar.bearingDeg }
      : typeof dirMeta.bearingDeg === "number"
        ? { bearingDeg: dirMeta.bearingDeg }
        : {}),
    ...(typeof radar.bidirectional === "boolean"
      ? { bidirectional: radar.bidirectional }
      : typeof dirMeta.bidirectional === "boolean"
        ? { bidirectional: dirMeta.bidirectional }
        : {}),
    source,
    verificationStatus,
  };
}

/**
 * Merges live OSM speed cameras (`osm_verified`), optional Lufop cameras
 * (`lufop_verified`), and unverified curated reference markers
 * (`community_estimate`), deduplicating within 500m (`osm` > `lufop` > `curated`).
 */
export function mergeAndTagRadars(
  osmRadars: FixedRadar[],
  lufopRadars: FixedRadar[] = [],
): FixedRadar[] {
  const verifiedOsm: FixedRadar[] = osmRadars.map((osm) =>
    enrichFixedRadarFromCurated(
      osm,
      "Radar Fixe OSM",
      "osm",
      "osm_verified",
    ),
  );

  const seenLufopIds = new Set<string>();
  const verifiedLufop: FixedRadar[] = lufopRadars
    .filter((lufop) => {
      if (seenLufopIds.has(lufop.id)) return false;
      seenLufopIds.add(lufop.id);
      return !verifiedOsm.some(
        (osm) =>
          haversineDistanceMeters(
            { lat: lufop.lat, lng: lufop.lng },
            { lat: osm.lat, lng: osm.lng },
          ) <= OSM_DEDUP_RADIUS_METERS,
      );
    })
    .map((lufop) =>
      enrichFixedRadarFromCurated(
        lufop,
        "Radar Fixe Lufop",
        "lufop",
        "lufop_verified",
      ),
    );

  const verifiedAnchors = [...verifiedOsm, ...verifiedLufop];

  const communityEstimates: FixedRadar[] = MOROCCO_FIXED_RADARS.filter(
    (cur) =>
      !verifiedAnchors.some(
        (anchor) =>
          haversineDistanceMeters(
            { lat: cur.lat, lng: cur.lng },
            { lat: anchor.lat, lng: anchor.lng },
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

  return [...verifiedOsm, ...verifiedLufop, ...communityEstimates];
}

async function readDiskCache(
  nowMs: number,
): Promise<FixedRadarCachePayload | null> {
  try {
    const raw = await fs.readFile(getCacheFilePath(), "utf8");
    const parsed = JSON.parse(raw) as Partial<FixedRadarCachePayload>;
    const osmRadars = Array.isArray(parsed.osmRadars) ? parsed.osmRadars : [];
    const lufopRadars = Array.isArray(parsed.lufopRadars)
      ? parsed.lufopRadars
      : [];
    if (
      typeof parsed.cachedAt === "number" &&
      nowMs - parsed.cachedAt < CACHE_TTL_MS &&
      (osmRadars.length > 0 || lufopRadars.length > 0)
    ) {
      return {
        cachedAt: parsed.cachedAt,
        osmRadars,
        lufopRadars,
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

interface RawLufopRadar {
  id?: string | number;
  lat?: string | number;
  latitude?: string | number;
  lng?: string | number;
  lon?: string | number;
  longitude?: string | number;
  vitesse?: string | number;
  speedLimit?: string | number;
  speed?: string | number;
  maxspeed?: string | number;
  nom?: string;
  name?: string;
  label?: string;
  type?: string;
  kind?: string;
  route?: string;
  road?: string;
  axe?: string;
  ville?: string;
  city?: string;
  commune?: string;
  direction?: string | number;
  sens?: string | number;
  azimut?: string | number;
  bearing?: string | number;
}

function toFiniteNumber(val: string | number | undefined): number | null {
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "string") {
    const parsed = Number.parseFloat(val.trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Fetches Morocco speed cameras from Lufop's open API when `LUFOP_API_KEY` is configured.
 * Strictly server-side; returns `null` cleanly if unconfigured or unreachable.
 */
export async function fetchLufopMoroccoRadars(
  apiKey?: string,
  timeoutMs: number = 12_000,
): Promise<FixedRadar[] | null> {
  const key = (apiKey ?? process.env.LUFOP_API_KEY)?.trim();
  if (!key) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `${LUFOP_ENDPOINT}?key=${encodeURIComponent(key)}&pays=maroc&format=json`;
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "TriqRadar/1.0 (+https://triq-radar.vercel.app)",
        Accept: "application/json",
      },
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) return null;

    const payload = (await response.json()) as unknown;
    const rows: unknown[] = Array.isArray(payload)
      ? payload
      : payload && typeof payload === "object"
        ? ((
            payload as {
              radars?: unknown[];
              items?: unknown[];
              results?: unknown[];
              data?: unknown[];
            }
          ).radars ??
          (payload as { items?: unknown[] }).items ??
          (payload as { results?: unknown[] }).results ??
          (payload as { data?: unknown[] }).data ??
          [])
        : [];

    const radars: FixedRadar[] = [];
    for (const item of rows) {
      if (!item || typeof item !== "object") continue;
      const row = item as RawLufopRadar;
      const lat = toFiniteNumber(row.lat ?? row.latitude);
      const lng = toFiniteNumber(row.lng ?? row.lon ?? row.longitude);
      if (
        lat === null ||
        lng === null ||
        lat < 27 ||
        lat > 36.5 ||
        lng < -13.5 ||
        lng > -0.5
      ) {
        continue;
      }

      const rawType = String(row.type ?? row.kind ?? "");
      const name =
        row.nom?.trim() ||
        row.name?.trim() ||
        row.label?.trim() ||
        "Radar Fixe Lufop";
      const road =
        row.route?.trim() ||
        row.road?.trim() ||
        row.axe?.trim() ||
        "Route Nationale / Autoroute";
      const city =
        row.ville?.trim() ||
        row.city?.trim() ||
        row.commune?.trim() ||
        "Maroc";
      const speedRaw =
        row.vitesse ?? row.speedLimit ?? row.speed ?? row.maxspeed;
      const speed =
        speedRaw !== undefined ? parseSpeedLimit(String(speedRaw)) : undefined;
      const rawDir =
        row.direction ?? row.sens ?? row.azimut ?? row.bearing;
      const directionStr =
        rawDir !== undefined && String(rawDir).trim().length > 0
          ? String(rawDir).trim()
          : undefined;
      const dirMeta = parseDirectionMetadata(directionStr);
      const radarKind = inferFixedRadarKind(
        { enforcement: rawType.toLowerCase(), "camera:type": rawType },
        `${name} ${rawType}`,
      );

      radars.push({
        id: `lufop-${row.id ?? `${lat.toFixed(5)}-${lng.toFixed(5)}`}`,
        lat,
        lng,
        name,
        road,
        city,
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
        ...(directionStr ? { direction: directionStr } : {}),
        source: "lufop",
        verificationStatus: "lufop_verified",
      });
    }

    return radars.length > 0 ? radars : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function buildFeedResult(
  osmRadars: FixedRadar[],
  lufopRadars: FixedRadar[],
  cachedAt: number,
  fromCache: boolean,
): FixedRadarsFeedResult {
  const radars = mergeAndTagRadars(osmRadars, lufopRadars);
  const osmCount = radars.filter(
    (r) => r.verificationStatus === "osm_verified",
  ).length;
  const lufopCount = radars.filter(
    (r) => r.verificationStatus === "lufop_verified",
  ).length;
  const communityEstimateCount = radars.filter(
    (r) => r.verificationStatus === "community_estimate",
  ).length;

  let sourceStatus: FixedRadarsFeedResult["sourceStatus"] = "curated_fallback";
  if (fromCache) {
    if (osmCount > 0 && lufopCount > 0) {
      sourceStatus = "cached_osm_lufop_and_curated";
    } else if (osmCount > 0) {
      sourceStatus = "cached_osm_and_curated";
    } else if (lufopCount > 0) {
      sourceStatus = "cached_lufop_and_curated";
    }
  } else {
    if (osmCount > 0 && lufopCount > 0) {
      sourceStatus = "overpass_lufop_and_curated";
    } else if (osmCount > 0) {
      sourceStatus = "overpass_and_curated";
    } else if (lufopCount > 0) {
      sourceStatus = "lufop_and_curated";
    }
  }

  return {
    radars,
    osmCount,
    lufopCount,
    curatedCount: MOROCCO_FIXED_RADARS.length,
    communityEstimateCount,
    totalCount: radars.length,
    cachedAt,
    sourceStatus,
  };
}

export async function getFixedRadarsFeed(
  options?: GetFixedRadarsOptions,
): Promise<FixedRadarsFeedResult> {
  const nowMs = Date.now();
  const cachedLufop = memoryCache?.lufopRadars ?? [];

  if (
    memoryCache &&
    (memoryCache.osmRadars.length > 0 || cachedLufop.length > 0) &&
    nowMs - memoryCache.cachedAt < CACHE_TTL_MS
  ) {
    return buildFeedResult(
      memoryCache.osmRadars,
      cachedLufop,
      memoryCache.cachedAt,
      true,
    );
  }

  const diskCache = await readDiskCache(nowMs);
  if (diskCache) {
    memoryCache = diskCache;
    return buildFeedResult(
      diskCache.osmRadars,
      diskCache.lufopRadars ?? [],
      diskCache.cachedAt,
      true,
    );
  }

  const skipOsmNetwork =
    options?.skipLiveOverpass ?? process.env.VITEST === "true";
  const skipLufopNetwork =
    options?.skipLiveLufop ??
    options?.skipLiveOverpass ??
    process.env.VITEST === "true";

  const [osmRadars, lufopRadars] = await Promise.all([
    skipOsmNetwork
      ? Promise.resolve(null)
      : fetchOsmRadarsFromOverpass(options?.maxOverpassTimeoutMs ?? 36_000),
    skipLufopNetwork
      ? Promise.resolve(null)
      : fetchLufopMoroccoRadars(undefined, 12_000),
  ]);

  const resolvedOsm = osmRadars ?? [];
  const resolvedLufop = lufopRadars ?? [];

  if (resolvedOsm.length > 0 || resolvedLufop.length > 0) {
    const payload: FixedRadarCachePayload = {
      cachedAt: nowMs,
      osmRadars: resolvedOsm,
      lufopRadars: resolvedLufop,
    };
    memoryCache = payload;
    await writeDiskCache(payload);
    return buildFeedResult(resolvedOsm, resolvedLufop, nowMs, false);
  }

  return buildFeedResult([], [], nowMs, false);
}
