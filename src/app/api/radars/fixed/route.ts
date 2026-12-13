import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { MOROCCO_FIXED_RADARS } from "@/data/moroccoFixedRadars";
import { resolveWritableDataDir } from "@/lib/dataDir";
import { haversineDistanceMeters } from "@/lib/geo";
import type { FixedRadar } from "@/types/triq";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
const OVERPASS_QUERY =
  '[out:json][timeout:18];node["highway"="speed_camera"](27.6,-13.2,35.95,-0.99);out body;';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

interface FixedRadarCachePayload {
  cachedAt: number;
  osmRadars: FixedRadar[];
}

let memoryCache: FixedRadarCachePayload | null = null;

function getCacheFilePath(): string {
  return path.join(resolveWritableDataDir(), "fixed-radars-cache.json");
}

function parseSpeedLimit(raw?: string): number | undefined {
  if (!raw) return undefined;
  const num = Number.parseInt(raw, 10);
  if (!Number.isFinite(num) || num < 20 || num > 140) return undefined;
  return num;
}

function mergeRadars(osmRadars: FixedRadar[]): FixedRadar[] {
  const merged: FixedRadar[] = [...MOROCCO_FIXED_RADARS];
  for (const osm of osmRadars) {
    const isNearCurated = merged.some(
      (existing) =>
        haversineDistanceMeters(
          { lat: existing.lat, lng: existing.lng },
          { lat: osm.lat, lng: osm.lng },
        ) < 180,
    );
    if (!isNearCurated) {
      merged.push(osm);
    }
  }
  return merged;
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
      Array.isArray(parsed.osmRadars)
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

async function fetchFromOverpass(): Promise<FixedRadar[] | null> {
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "TriqRadar/1.0 (https://triqradar.local)",
        },
        body: `data=${encodeURIComponent(OVERPASS_QUERY)}`,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!response.ok) continue;
      const text = await response.text();
      if (!text.trim().startsWith("{")) continue;

      const parsed = JSON.parse(text) as OverpassResponse;
      if (!Array.isArray(parsed.elements)) continue;

      const osmRadars: FixedRadar[] = parsed.elements
        .filter(
          (el) =>
            el.type === "node" &&
            typeof el.lat === "number" &&
            typeof el.lon === "number",
        )
        .map((el) => {
          const tags = el.tags ?? {};
          const speed = parseSpeedLimit(tags.maxspeed);
          return {
            id: `osm-${el.id}`,
            lat: el.lat as number,
            lng: el.lon as number,
            name: tags.name || tags.ref || "Radar Fixe OSM",
            road: tags.ref || tags["addr:street"] || "Route Nationale / Autoroute",
            city: tags["addr:city"] || "Maroc",
            ...(typeof speed === "number" ? { speedLimit: speed } : {}),
            ...(tags.direction ? { direction: tags.direction } : {}),
            source: "osm",
          };
        });

      return osmRadars;
    } catch {
      // Try next Overpass mirror
    }
  }
  return null;
}

export async function GET(): Promise<NextResponse> {
  const nowMs = Date.now();

  if (memoryCache && nowMs - memoryCache.cachedAt < CACHE_TTL_MS) {
    const radars = mergeRadars(memoryCache.osmRadars);
    return NextResponse.json({
      radars,
      osmCount: memoryCache.osmRadars.length,
      curatedCount: MOROCCO_FIXED_RADARS.length,
      totalCount: radars.length,
      cachedAt: memoryCache.cachedAt,
      sourceStatus:
        memoryCache.osmRadars.length > 0 ? "cached_osm_and_curated" : "curated_fallback",
    });
  }

  const diskCache = await readDiskCache(nowMs);
  if (diskCache) {
    memoryCache = diskCache;
    const radars = mergeRadars(diskCache.osmRadars);
    return NextResponse.json({
      radars,
      osmCount: diskCache.osmRadars.length,
      curatedCount: MOROCCO_FIXED_RADARS.length,
      totalCount: radars.length,
      cachedAt: diskCache.cachedAt,
      sourceStatus:
        diskCache.osmRadars.length > 0 ? "cached_osm_and_curated" : "curated_fallback",
    });
  }

  const osmRadars = await fetchFromOverpass();
  if (osmRadars !== null) {
    const payload: FixedRadarCachePayload = { cachedAt: nowMs, osmRadars };
    memoryCache = payload;
    await writeDiskCache(payload);
    const radars = mergeRadars(osmRadars);
    return NextResponse.json({
      radars,
      osmCount: osmRadars.length,
      curatedCount: MOROCCO_FIXED_RADARS.length,
      totalCount: radars.length,
      cachedAt: nowMs,
      sourceStatus:
        osmRadars.length > 0 ? "overpass_and_curated" : "curated_fallback",
    });
  }

  // Overpass unavailable -> serve curated dataset immediately without poisoning 24h cache
  return NextResponse.json({
    radars: MOROCCO_FIXED_RADARS,
    osmCount: 0,
    curatedCount: MOROCCO_FIXED_RADARS.length,
    totalCount: MOROCCO_FIXED_RADARS.length,
    cachedAt: nowMs,
    sourceStatus: "curated_fallback",
  });
}
