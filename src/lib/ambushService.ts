import { MOROCCO_AMBUSH_ZONES } from "@/data/moroccoAmbushZones";
import { haversineDistanceMeters } from "@/lib/geo";
import { isRadarEnforcementType } from "@/lib/reportTypes";
import { getReportsRepository } from "@/lib/repositories/reportsRepository";
import type { AmbushZone, LiveReport } from "@/types/triq";

const CACHE_TTL_MS = 5 * 60 * 1000;
const BASELINE_MATCH_METERS = 1200;

interface AmbushCacheEntry {
  expiresAt: number;
  payload: AmbushFeedResult;
}

export interface AmbushFeedResult {
  zones: AmbushZone[];
  historicalSamplesCount: number;
  telemetryZonesCount: number;
  estimateZonesCount: number;
}

let ambushCache: AmbushCacheEntry | null = null;

function getMoroccoLocalHour(timestampMs: number): number {
  // Morocco operates on UTC+1 (Africa/Casablanca) year-round
  const date = new Date(timestampMs);
  return (date.getUTCHours() + 1) % 24;
}

function scoreToProb(count: number, totalAtSpot: number, allBaseline: number): number {
  if (totalAtSpot <= 0) return allBaseline;
  const ratio = count / totalAtSpot;
  return Math.min(95, Math.max(25, Math.round(35 + ratio * 55 + Math.min(10, count * 2))));
}

function determinePeakWindow(morning: number, afternoon: number, night: number): string {
  if (morning >= afternoon && morning >= night) return "07:00–12:00";
  if (afternoon >= morning && afternoon >= night) return "12:00–18:00";
  return "18:00–02:00";
}

interface SpatialCluster {
  lat: number;
  lng: number;
  total: number;
  morning: number;
  afternoon: number;
  night: number;
  typicalType: "mobile_radar" | "checkpoint";
  latestLabel: string;
}

export function buildEmpiricalAmbushZones(
  historicalReports: LiveReport[],
  baselineZones: AmbushZone[] = MOROCCO_AMBUSH_ZONES,
): AmbushZone[] {
  const enforcementReports = historicalReports.filter(
    (r) =>
      !r.isDemo &&
      (isRadarEnforcementType(r.type) || r.type === "checkpoint"),
  );

  // Cluster reports into ~1.5 km grid cells
  const cells = new Map<string, LiveReport[]>();
  for (const rep of enforcementReports) {
    const cellLat = Math.round(rep.lat * 65) / 65;
    const cellLng = Math.round(rep.lng * 65) / 65;
    const key = `${cellLat.toFixed(3)}:${cellLng.toFixed(3)}`;
    const bucket = cells.get(key) ?? [];
    bucket.push(rep);
    cells.set(key, bucket);
  }

  const clusters: SpatialCluster[] = [];
  for (const bucket of cells.values()) {
    if (bucket.length < 2) continue;

    let latSum = 0;
    let lngSum = 0;
    let morning = 0;
    let afternoon = 0;
    let night = 0;
    let checkpointCount = 0;

    for (const r of bucket) {
      latSum += r.lat;
      lngSum += r.lng;
      if (r.type === "checkpoint") checkpointCount += 1;
      const hour = getMoroccoLocalHour(r.createdAt);
      if (hour >= 7 && hour < 12) morning += 1;
      else if (hour >= 12 && hour < 18) afternoon += 1;
      else night += 1;
    }

    clusters.push({
      lat: latSum / bucket.length,
      lng: lngSum / bucket.length,
      total: bucket.length,
      morning,
      afternoon,
      night,
      typicalType:
        checkpointCount > bucket.length / 2 ? "checkpoint" : "mobile_radar",
      latestLabel: bucket[0]?.locationLabel || "Zone Historique",
    });
  }

  const matchedClusterIndices = new Set<number>();

  const upgradedBaseline: AmbushZone[] = baselineZones.map((zone) => {
    let bestIdx = -1;
    let bestDist = Number.POSITIVE_INFINITY;
    clusters.forEach((cl, idx) => {
      const dist = haversineDistanceMeters(zone, cl);
      if (dist <= BASELINE_MATCH_METERS && dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });

    if (bestIdx === -1) {
      return {
        ...zone,
        dataOrigin: "community_estimate",
      };
    }

    matchedClusterIndices.add(bestIdx);
    const cl = clusters[bestIdx];
    const telemetryWeight = Math.min(1, cl.total / 5);
    const baseWeight = 1 - telemetryWeight;

    const allProb = Math.min(95, 50 + cl.total * 7);
    const morningProb = scoreToProb(cl.morning, cl.total, zone.probabilities.morning);
    const afternoonProb = scoreToProb(
      cl.afternoon,
      cl.total,
      zone.probabilities.afternoon,
    );
    const nightProb = scoreToProb(cl.night, cl.total, zone.probabilities.night);

    return {
      ...zone,
      probabilities: {
        all: Math.round(
          zone.probabilities.all * baseWeight + allProb * telemetryWeight,
        ),
        morning: Math.round(
          zone.probabilities.morning * baseWeight + morningProb * telemetryWeight,
        ),
        afternoon: Math.round(
          zone.probabilities.afternoon * baseWeight +
            afternoonProb * telemetryWeight,
        ),
        night: Math.round(
          zone.probabilities.night * baseWeight + nightProb * telemetryWeight,
        ),
      },
      peakWindow: determinePeakWindow(cl.morning, cl.afternoon, cl.night),
      dataOrigin: "historical_telemetry",
      sampleCount: cl.total,
    };
  });

  const emergentZones: AmbushZone[] = [];
  clusters.forEach((cl, idx) => {
    if (matchedClusterIndices.has(idx)) return;
    emergentZones.push({
      id: `telemetry-${cl.lat.toFixed(3)}-${cl.lng.toFixed(3)}`,
      nameFr: `Cluster Historique · ${cl.latestLabel}`,
      nameDar: `نقطة متكررة · ${cl.latestLabel}`,
      roadName: `${cl.total} signalements récents`,
      city: cl.latestLabel,
      lat: cl.lat,
      lng: cl.lng,
      radiusMeters: 450,
      typicalType: cl.typicalType,
      probabilities: {
        all: Math.min(95, 52 + cl.total * 7),
        morning: scoreToProb(cl.morning, cl.total, 45),
        afternoon: scoreToProb(cl.afternoon, cl.total, 45),
        night: scoreToProb(cl.night, cl.total, 35),
      },
      peakWindow: determinePeakWindow(cl.morning, cl.afternoon, cl.night),
      descriptionFr: `Basé sur ${cl.total} signalements historiques enregistrés dans cette zone.`,
      descriptionDar: `مبني على ${cl.total} بلاغات مسجلة ف هاد المنطقة.`,
      dataOrigin: "historical_telemetry",
      sampleCount: cl.total,
    });
  });

  return [...emergentZones, ...upgradedBaseline];
}

export async function getAmbushZonesFeed(
  nowMs: number = Date.now(),
): Promise<AmbushFeedResult> {
  if (ambushCache && ambushCache.expiresAt > nowMs) {
    return ambushCache.payload;
  }

  let historical: LiveReport[] = [];
  try {
    const repo = getReportsRepository();
    if (repo.listRecentForHeatmap) {
      historical = await repo.listRecentForHeatmap(30, nowMs);
    } else {
      historical = await repo.listActive("live", nowMs);
    }
  } catch {
    historical = [];
  }

  const zones = buildEmpiricalAmbushZones(historical, MOROCCO_AMBUSH_ZONES);
  const telemetryZonesCount = zones.filter(
    (z) => z.dataOrigin === "historical_telemetry",
  ).length;

  const payload: AmbushFeedResult = {
    zones,
    historicalSamplesCount: historical.filter((r) => !r.isDemo).length,
    telemetryZonesCount,
    estimateZonesCount: zones.length - telemetryZonesCount,
  };

  ambushCache = {
    expiresAt: nowMs + CACHE_TTL_MS,
    payload,
  };

  return payload;
}
