import type {
  AmbushZone,
  DetectedHazard,
  FixedRadar,
  Language,
  LatLng,
  LiveReport,
  RiskLevel,
  RouteXRayResult,
  TimeOfDayFilter,
} from "@/types/triq";

const EARTH_RADIUS_METERS = 6_371_000;
const DEG_TO_RAD = Math.PI / 180;

export function haversineDistanceMeters(a: LatLng, b: LatLng): number {
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;

  const clampedH = Math.min(1, Math.max(0, h));
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(clampedH));
}

export interface SegmentProjection {
  distanceMeters: number;
  t: number;
  closestPoint: LatLng;
}

/**
 * Projects `point` onto segment `[segStart, segEnd]` using a local tangent-plane
 * approximation centered at the segment midpoint, then computes exact Haversine
 * distance from `point` to the projected point on the segment.
 */
export function pointToSegmentDistanceAndProjection(
  point: LatLng,
  segStart: LatLng,
  segEnd: LatLng,
): SegmentProjection {
  const refLatRad = ((segStart.lat + segEnd.lat) / 2) * DEG_TO_RAD;
  const cosLat = Math.cos(refLatRad);

  const ax = segStart.lng * cosLat;
  const ay = segStart.lat;
  const bx = segEnd.lng * cosLat;
  const by = segEnd.lat;
  const px = point.lng * cosLat;
  const py = point.lat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    return {
      distanceMeters: haversineDistanceMeters(point, segStart),
      t: 0,
      closestPoint: segStart,
    };
  }

  const rawT = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  const t = Math.min(1, Math.max(0, rawT));

  const closestPoint: LatLng = {
    lat: segStart.lat + t * (segEnd.lat - segStart.lat),
    lng: segStart.lng + t * (segEnd.lng - segStart.lng),
  };

  return {
    distanceMeters: haversineDistanceMeters(point, closestPoint),
    t,
    closestPoint,
  };
}

export function buildCumulativeDistancesMeters(polyline: LatLng[]): number[] {
  if (polyline.length === 0) return [];
  const cumulative = new Array<number>(polyline.length);
  cumulative[0] = 0;
  for (let i = 1; i < polyline.length; i += 1) {
    cumulative[i] =
      cumulative[i - 1] + haversineDistanceMeters(polyline[i - 1], polyline[i]);
  }
  return cumulative;
}

export interface PolylineMatch {
  distanceMeters: number;
  kmMarker: number;
  closestPoint: LatLng;
}

export function pointToPolylineStats(
  point: LatLng,
  polyline: LatLng[],
  cumulativeDistances?: number[],
): PolylineMatch | null {
  if (polyline.length === 0) return null;
  if (polyline.length === 1) {
    return {
      distanceMeters: haversineDistanceMeters(point, polyline[0]),
      kmMarker: 0,
      closestPoint: polyline[0],
    };
  }

  const cum = cumulativeDistances ?? buildCumulativeDistancesMeters(polyline);
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestKmMarker = 0;
  let bestPoint = polyline[0];

  for (let i = 0; i < polyline.length - 1; i += 1) {
    const start = polyline[i];
    const end = polyline[i + 1];
    const proj = pointToSegmentDistanceAndProjection(point, start, end);

    if (proj.distanceMeters < bestDistance) {
      bestDistance = proj.distanceMeters;
      const segLength = cum[i + 1] - cum[i];
      bestKmMarker = (cum[i] + proj.t * segLength) / 1000;
      bestPoint = proj.closestPoint;
    }
  }

  return {
    distanceMeters: bestDistance,
    kmMarker: Math.round(bestKmMarker * 10) / 10,
    closestPoint: bestPoint,
  };
}

export interface ScanRouteOptions {
  polyline: LatLng[];
  fixedRadars: FixedRadar[];
  liveReports: LiveReport[];
  ambushZones: AmbushZone[];
  bufferMeters?: number;
  timeFilter?: TimeOfDayFilter;
  language?: Language;
  durationSeconds?: number;
  nowMs?: number;
}

export function computeRouteRiskLevel(score: number): RiskLevel {
  if (score <= 30) return "clear";
  if (score <= 65) return "caution";
  return "high_alert";
}

export function scanRouteHazards({
  polyline,
  fixedRadars,
  liveReports,
  ambushZones,
  bufferMeters = 200,
  timeFilter = "all",
  language = "fr",
  durationSeconds,
  nowMs = Date.now(),
}: ScanRouteOptions): RouteXRayResult {
  const cumulative = buildCumulativeDistancesMeters(polyline);
  const totalMeters =
    cumulative.length > 0 ? cumulative[cumulative.length - 1] : 0;
  const totalDistanceKm = Math.round((totalMeters / 1000) * 10) / 10;
  const durationMinutes =
    typeof durationSeconds === "number"
      ? Math.max(1, Math.round(durationSeconds / 60))
      : Math.max(1, Math.round((totalDistanceKm / 75) * 60));

  if (polyline.length < 2) {
    return {
      totalDistanceKm,
      durationMinutes,
      riskScore: 0,
      riskLevel: "clear",
      hazards: [],
      counts: { fixedRadars: 0, liveReports: 0, ambushZones: 0 },
    };
  }

  const hazards: DetectedHazard[] = [];
  let fixedCount = 0;
  let liveCount = 0;
  let ambushCount = 0;

  for (const radar of fixedRadars) {
    const match = pointToPolylineStats(
      { lat: radar.lat, lng: radar.lng },
      polyline,
      cumulative,
    );
    if (!match || match.distanceMeters > bufferMeters) continue;

    fixedCount += 1;
    hazards.push({
      id: `fixed-${radar.id}`,
      kind: "fixed_radar",
      lat: radar.lat,
      lng: radar.lng,
      distanceFromRouteMeters: Math.round(match.distanceMeters),
      kmMarker: match.kmMarker,
      title: radar.name,
      subtitle: `${radar.road} • ${radar.city}`,
      speedLimit: radar.speedLimit,
      fixedRadar: radar,
    });
  }

  for (const report of liveReports) {
    if (report.dismissedByCommunity) continue;
    if (report.goneVotes >= 3) continue;
    if (nowMs > 0 && report.expiresAt <= nowMs) continue;

    const match = pointToPolylineStats(
      { lat: report.lat, lng: report.lng },
      polyline,
      cumulative,
    );
    if (!match || match.distanceMeters > bufferMeters) continue;

    liveCount += 1;
    hazards.push({
      id: `live-${report.id}`,
      kind: "live_report",
      lat: report.lat,
      lng: report.lng,
      distanceFromRouteMeters: Math.round(match.distanceMeters),
      kmMarker: match.kmMarker,
      title: report.locationLabel,
      subtitle: report.note,
      speedLimit: report.speedLimit,
      reportType: report.type,
      createdAt: report.createdAt,
      expiresAt: report.expiresAt,
      confirmations: report.confirmations,
      goneVotes: report.goneVotes,
      source: report.source,
      liveReport: report,
    });
  }

  for (const zone of ambushZones) {
    const match = pointToPolylineStats(
      { lat: zone.lat, lng: zone.lng },
      polyline,
      cumulative,
    );
    if (!match || match.distanceMeters > bufferMeters) continue;

    ambushCount += 1;
    const probability = zone.probabilities[timeFilter];
    hazards.push({
      id: `ambush-${zone.id}`,
      kind: "ambush_zone",
      lat: zone.lat,
      lng: zone.lng,
      distanceFromRouteMeters: Math.round(match.distanceMeters),
      kmMarker: match.kmMarker,
      title: language === "dar" ? zone.nameDar : zone.nameFr,
      subtitle:
        language === "dar"
          ? `${zone.roadName} • ${zone.descriptionDar}`
          : `${zone.roadName} • ${zone.descriptionFr}`,
      ambushProbability: probability,
      peakWindow: zone.peakWindow,
      ambushZone: zone,
    });
  }

  hazards.sort((a, b) => {
    if (a.kmMarker !== b.kmMarker) return a.kmMarker - b.kmMarker;
    return a.distanceFromRouteMeters - b.distanceFromRouteMeters;
  });

  // Risk Score (0-100):
  // - Fixed cameras add baseline speed-discipline awareness (capped at 24 pts)
  // - Ambush hotspots push moderate caution depending on time-of-day likelihood (capped at 36 pts)
  // - Live community alerts escalate quickly toward High Alert (capped at 75 pts)
  const fixedScore = Math.min(24, fixedCount * 6);

  let ambushScoreRaw = 0;
  let liveScoreRaw = 0;
  let hasMobileRadarOrCheckpoint = false;

  for (const item of hazards) {
    if (item.kind === "ambush_zone") {
      const prob = item.ambushProbability ?? 50;
      ambushScoreRaw += (prob / 100) * 18;
    } else if (item.kind === "live_report") {
      const confirmBoost = Math.min(8, ((item.confirmations ?? 1) - 1) * 2);
      switch (item.reportType) {
        case "mobile_radar":
          liveScoreRaw += 40 + confirmBoost;
          hasMobileRadarOrCheckpoint = true;
          break;
        case "checkpoint":
          liveScoreRaw += 32 + confirmBoost;
          hasMobileRadarOrCheckpoint = true;
          break;
        case "hazard":
          liveScoreRaw += 26 + confirmBoost;
          break;
        case "traffic":
          liveScoreRaw += 18 + confirmBoost;
          break;
        default:
          liveScoreRaw += 22;
      }
    }
  }

  const ambushScore = Math.min(36, ambushScoreRaw);
  const liveScore = Math.min(76, liveScoreRaw);

  let riskScore = Math.round(
    Math.min(100, fixedScore + ambushScore + liveScore),
  );

  // Ensure any live mobile radar / checkpoint plus corroboration reliably signals alert state
  if (hasMobileRadarOrCheckpoint && liveCount >= 2 && riskScore < 68) {
    riskScore = 68;
  }

  return {
    totalDistanceKm,
    durationMinutes,
    riskScore,
    riskLevel: computeRouteRiskLevel(riskScore),
    hazards,
    counts: {
      fixedRadars: fixedCount,
      liveReports: liveCount,
      ambushZones: ambushCount,
    },
  };
}
