import { findLocalMoroccoPlaces } from "@/data/moroccoPlaces";
import { haversineDistanceMeters } from "@/lib/geo";
import type { GeocodedPlace } from "@/types/triq";

interface NominatimItem {
  place_id: number;
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    state?: string;
    region?: string;
    road?: string;
    suburb?: string;
  };
}

interface CacheEntry {
  expiresAt: number;
  results: GeocodedPlace[];
}

const GEOCODE_CACHE = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 10 * 60 * 1000;

function extractShortName(item: NominatimItem): string {
  if (item.name && item.name.trim()) return item.name.trim();
  const addr = item.address;
  if (addr) {
    const candidate =
      addr.city ||
      addr.town ||
      addr.village ||
      addr.suburb ||
      addr.road ||
      addr.municipality;
    if (candidate) return candidate;
  }
  return item.display_name.split(",")[0]?.trim() || item.display_name;
}

export async function searchMoroccoPlaces(
  rawQuery: string,
): Promise<GeocodedPlace[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  const cacheKey = query.toLowerCase();
  const now = Date.now();
  const cached = GEOCODE_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.results;
  }

  const localMatches = findLocalMoroccoPlaces(query);
  let nominatimMatches: GeocodedPlace[] = [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);

    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("countrycodes", "ma");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("limit", "6");
    url.searchParams.set("q", query);

    const response = await fetch(url.toString(), {
      headers: {
        "User-Agent": "TriqRadar/1.0 (https://triqradar.local; contact@triqradar.local)",
        "Accept-Language": "fr,ar,en",
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (response.ok) {
      const items = (await response.json()) as NominatimItem[];
      nominatimMatches = items
        .map((item): GeocodedPlace | null => {
          const lat = Number(item.lat);
          const lng = Number(item.lon);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          return {
            id: `nom-${item.place_id}`,
            displayName: item.display_name,
            shortName: extractShortName(item),
            city:
              item.address?.city ||
              item.address?.town ||
              item.address?.village ||
              item.address?.municipality,
            region: item.address?.state || item.address?.region,
            lat,
            lng,
            source: "nominatim",
          };
        })
        .filter((x): x is GeocodedPlace => x !== null);
    }
  } catch {
    // Graceful fallback to curated Moroccan places dictionary
  }

  const normalized = query.toLowerCase();
  const isExactLocal = (place: GeocodedPlace): boolean =>
    place.shortName.toLowerCase() === normalized ||
    Boolean(place.city && place.city.toLowerCase() === normalized);

  const isExactNominatim = (place: GeocodedPlace): boolean => {
    const firstPart = place.displayName.split(",")[0]?.trim().toLowerCase();
    return (
      place.shortName.toLowerCase() === normalized ||
      firstPart === normalized
    );
  };

  const exactLocal = localMatches.filter(isExactLocal);
  const partialLocal = localMatches.filter((p) => !isExactLocal(p));
  const exactNominatim = nominatimMatches.filter(isExactNominatim);
  const partialNominatim = nominatimMatches.filter((p) => !isExactNominatim(p));

  // Prioritize exact local & exact Nominatim matches over partial matches
  const ordered = [
    ...exactLocal,
    ...exactNominatim,
    ...partialNominatim,
    ...partialLocal,
  ];

  const merged: GeocodedPlace[] = [];
  for (const candidate of ordered) {
    const duplicate = merged.some(
      (existing) =>
        haversineDistanceMeters(
          { lat: existing.lat, lng: existing.lng },
          { lat: candidate.lat, lng: candidate.lng },
        ) < 1500 &&
        existing.shortName.toLowerCase() === candidate.shortName.toLowerCase(),
    );
    if (!duplicate) {
      merged.push(candidate);
    }
  }

  const finalResults = merged.slice(0, 7);
  GEOCODE_CACHE.set(cacheKey, {
    expiresAt: now + CACHE_TTL_MS,
    results: finalResults,
  });

  return finalResults;
}
