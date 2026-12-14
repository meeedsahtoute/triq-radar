import {
  buildCumulativeDistancesMeters,
  haversineDistanceMeters,
  pointToPolylineStats,
} from "@/lib/geo";
import { adjustSpeedLimitForVehicle } from "@/lib/moroccoFines";
import { isRadarEnforcementType } from "@/lib/reportTypes";
import type {
  AmbushZone,
  CoPilotAlertStage,
  CoPilotClosestTelemetry,
  CoPilotHazard,
  CoPilotHazardAlert,
  FixedRadar,
  Language,
  LatLng,
  LiveReport,
  TimeOfDayFilter,
  VehicleClass,
} from "@/types/triq";

export const EARLY_WARNING_METERS = 500;
export const IMMINENT_ALERT_METERS = 150;
export const COOLDOWN_RESET_DISTANCE_METERS = 800;
export const COOLDOWN_DURATION_MS = 5 * 60 * 1000;
export const FORWARD_CONE_HALF_ANGLE_DEG = 65;
export const MOVING_HEADING_THRESHOLD_KMH = 10;
export const TELEMETRY_MAX_DISTANCE_METERS = 2500;

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export interface CoPilotCooldownEntry {
  alerted500At?: number;
  alerted150At?: number;
}

export type CoPilotCooldownMap = Record<string, CoPilotCooldownEntry>;

export function computeBearingDegrees(from: LatLng, to: LatLng): number {
  const lat1 = from.lat * DEG_TO_RAD;
  const lat2 = to.lat * DEG_TO_RAD;
  const dLng = (to.lng - from.lng) * DEG_TO_RAD;

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);

  const rawDeg = Math.atan2(y, x) * RAD_TO_DEG;
  return (rawDeg + 360) % 360;
}

export function smallestAngleDiffDegrees(a: number, b: number): number {
  const diff = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  return diff;
}

export interface BuildCoPilotHazardsOptions {
  fixedRadars: FixedRadar[];
  liveReports: LiveReport[];
  ambushZones?: AmbushZone[];
  includeAmbushZones?: boolean;
  timeFilter?: TimeOfDayFilter;
  language?: Language;
  nowMs?: number;
}

export function buildCoPilotHazards({
  fixedRadars,
  liveReports,
  ambushZones = [],
  includeAmbushZones = false,
  timeFilter = "all",
  language = "fr",
  nowMs = Date.now(),
}: BuildCoPilotHazardsOptions): CoPilotHazard[] {
  const hazards: CoPilotHazard[] = [];

  for (const radar of fixedRadars) {
    hazards.push({
      id: `fixed-${radar.id}`,
      kind: "fixed_radar",
      radarKind: radar.radarKind,
      bidirectional:
        radar.bidirectional ??
        (radar.radarKind === "tourelle" || radar.radarKind === "autonomous"),
      bearingDeg: radar.bearingDeg,
      segmentLengthMeters: radar.segmentLengthMeters,
      label: radar.name,
      lat: radar.lat,
      lng: radar.lng,
      speedLimit: radar.speedLimit,
    });
  }

  for (const report of liveReports) {
    if (report.dismissedByCommunity) continue;
    if (report.goneVotes >= 3) continue;
    if (nowMs > 0 && report.expiresAt <= nowMs) continue;
    if (
      !isRadarEnforcementType(report.type) &&
      report.type !== "checkpoint" &&
      report.type !== "hazard"
    ) {
      continue;
    }
    hazards.push({
      id: `live-${report.id}`,
      kind: "live_report",
      reportType: report.type,
      bidirectional: true,
      label: report.locationLabel,
      lat: report.lat,
      lng: report.lng,
      speedLimit: report.speedLimit,
    });
  }

  if (includeAmbushZones) {
    for (const zone of ambushZones) {
      hazards.push({
        id: `ambush-${zone.id}`,
        kind: "ambush_zone",
        label: language === "dar" ? zone.nameDar : zone.nameFr,
        lat: zone.lat,
        lng: zone.lng,
        ambushProbability: zone.probabilities[timeFilter],
      });
    }
  }

  return hazards;
}

export interface EvaluateCoPilotStepInput {
  position: LatLng;
  headingDeg: number | null;
  speedKmh: number;
  vehicleClass?: VehicleClass;
  hazards: CoPilotHazard[];
  routePolyline?: LatLng[];
  prevDistancesMeters: Record<string, number>;
  cooldowns: CoPilotCooldownMap;
  nowMs: number;
}

export interface EvaluateCoPilotStepResult {
  closestHazard: CoPilotClosestTelemetry | null;
  triggeredAlert: CoPilotHazardAlert | null;
  nextCooldowns: CoPilotCooldownMap;
  nextDistancesMeters: Record<string, number>;
}

function getLatestAlertTimestamp(
  entry: CoPilotCooldownEntry | undefined,
): number | undefined {
  if (!entry) return undefined;
  if (entry.alerted150At && entry.alerted500At) {
    return Math.max(entry.alerted150At, entry.alerted500At);
  }
  return entry.alerted150At ?? entry.alerted500At;
}

export function evaluateCoPilotStep({
  position,
  headingDeg,
  speedKmh,
  vehicleClass = "car",
  hazards,
  routePolyline,
  prevDistancesMeters,
  cooldowns,
  nowMs,
}: EvaluateCoPilotStepInput): EvaluateCoPilotStepResult {
  const nextDistancesMeters: Record<string, number> = {};
  const nextCooldowns: CoPilotCooldownMap = { ...cooldowns };

  const hasRoute = Boolean(routePolyline && routePolyline.length >= 2);
  const cumulative = hasRoute
    ? buildCumulativeDistancesMeters(routePolyline as LatLng[])
    : undefined;
  const driverRouteMatch =
    hasRoute && routePolyline
      ? pointToPolylineStats(position, routePolyline, cumulative)
      : null;
  const driverOnActiveRoute = Boolean(
    driverRouteMatch && driverRouteMatch.distanceMeters <= 150,
  );

  interface ApproachingCandidate {
    hazard: CoPilotHazard;
    distanceMeters: number;
    stage: CoPilotAlertStage;
    isOverspeed: boolean;
  }

  const approaching: ApproachingCandidate[] = [];

  for (const hazard of hazards) {
    const distanceMeters = haversineDistanceMeters(position, {
      lat: hazard.lat,
      lng: hazard.lng,
    });
    nextDistancesMeters[hazard.id] = distanceMeters;

    // Reset cooldown after moving > 800m away or after 5 minutes
    const existingCooldown = nextCooldowns[hazard.id];
    if (existingCooldown) {
      const latestAt = getLatestAlertTimestamp(existingCooldown);
      const expiredByTime =
        typeof latestAt === "number" &&
        nowMs - latestAt >= COOLDOWN_DURATION_MS;
      if (distanceMeters > COOLDOWN_RESET_DISTANCE_METERS || expiredByTime) {
        delete nextCooldowns[hazard.id];
      }
    }

    if (distanceMeters > TELEMETRY_MAX_DISTANCE_METERS) {
      continue;
    }

    // Distance must not be noticeably increasing (allows 15m GPS jitter)
    const prevDist = prevDistancesMeters[hazard.id];
    if (typeof prevDist === "number" && distanceMeters > prevDist + 15) {
      continue;
    }

    const bearingToHazard = computeBearingDegrees(position, {
      lat: hazard.lat,
      lng: hazard.lng,
    });
    const angleDiff =
      headingDeg !== null
        ? smallestAngleDiffDegrees(headingDeg, bearingToHazard)
        : 0;

    let isAhead = true;

    if (driverOnActiveRoute && driverRouteMatch && routePolyline) {
      const hazardRouteMatch = pointToPolylineStats(
        { lat: hazard.lat, lng: hazard.lng },
        routePolyline,
        cumulative,
      );
      if (hazardRouteMatch && hazardRouteMatch.distanceMeters <= 250) {
        const alignedAheadOnRoute =
          hazardRouteMatch.kmMarker >= driverRouteMatch.kmMarker - 0.03;
        if (!alignedAheadOnRoute) {
          isAhead = false;
        } else if (
          headingDeg !== null &&
          speedKmh > MOVING_HEADING_THRESHOLD_KMH &&
          angleDiff > 105
        ) {
          // Reject if driver is actively moving opposite to the hazard
          isAhead = false;
        }
      } else if (
        headingDeg !== null &&
        speedKmh > MOVING_HEADING_THRESHOLD_KMH &&
        angleDiff > FORWARD_CONE_HALF_ANGLE_DEG
      ) {
        isAhead = false;
      }
    } else if (
      headingDeg !== null &&
      speedKmh > MOVING_HEADING_THRESHOLD_KMH &&
      angleDiff > FORWARD_CONE_HALF_ANGLE_DEG
    ) {
      isAhead = false;
    }

    if (!isAhead) continue;

    // Skip one-way fixed cameras explicitly oriented in the opposite direction (> 105° delta)
    // while preserving bidirectional tourelle / autonomous cameras and all live reports.
    const isOneWayFixedCamera =
      hazard.kind === "fixed_radar" &&
      !hazard.bidirectional &&
      hazard.radarKind !== "tourelle" &&
      hazard.radarKind !== "autonomous" &&
      typeof hazard.bearingDeg === "number";

    if (
      isOneWayFixedCamera &&
      headingDeg !== null &&
      speedKmh > MOVING_HEADING_THRESHOLD_KMH
    ) {
      const camOrientationDelta = smallestAngleDiffDegrees(
        headingDeg,
        hazard.bearingDeg as number,
      );
      if (camOrientationDelta > 105) {
        continue;
      }
    }

    const effectiveSpeedLimit = adjustSpeedLimitForVehicle(
      hazard.speedLimit,
      vehicleClass,
    );
    const hazardWithAdjustedLimit: CoPilotHazard =
      typeof effectiveSpeedLimit === "number" &&
      effectiveSpeedLimit !== hazard.speedLimit
        ? { ...hazard, speedLimit: effectiveSpeedLimit }
        : hazard;

    const stage: CoPilotAlertStage =
      distanceMeters <= IMMINENT_ALERT_METERS
        ? "imminent_150m"
        : distanceMeters <= EARLY_WARNING_METERS
          ? "early_500m"
          : "none";

    const isOverspeed =
      typeof effectiveSpeedLimit === "number" &&
      speedKmh > effectiveSpeedLimit;

    approaching.push({
      hazard: hazardWithAdjustedLimit,
      distanceMeters: Math.round(distanceMeters),
      stage,
      isOverspeed,
    });
  }

  approaching.sort((a, b) => a.distanceMeters - b.distanceMeters);

  const closest = approaching[0] ?? null;
  const closestHazard: CoPilotClosestTelemetry | null = closest
    ? {
        hazard: closest.hazard,
        distanceMeters: closest.distanceMeters,
        stage: closest.stage,
        isOverspeed: closest.isOverspeed,
      }
    : null;

  // Determine highest-urgency un-cooled alert within 500m
  const alertCandidates = approaching.filter(
    (c): c is ApproachingCandidate & { stage: "early_500m" | "imminent_150m" } =>
      c.stage === "early_500m" || c.stage === "imminent_150m",
  );

  // Sort imminent alerts first, then closest distance
  alertCandidates.sort((a, b) => {
    if (a.stage !== b.stage) {
      return a.stage === "imminent_150m" ? -1 : 1;
    }
    return a.distanceMeters - b.distanceMeters;
  });

  let triggeredAlert: CoPilotHazardAlert | null = null;

  for (const candidate of alertCandidates) {
    const entry = nextCooldowns[candidate.hazard.id];
    if (candidate.stage === "imminent_150m") {
      if (!entry?.alerted150At) {
        nextCooldowns[candidate.hazard.id] = {
          ...entry,
          alerted500At: entry?.alerted500At ?? nowMs,
          alerted150At: nowMs,
        };
        triggeredAlert = {
          hazard: candidate.hazard,
          distanceMeters: candidate.distanceMeters,
          stage: "imminent_150m",
          isOverspeed: candidate.isOverspeed,
        };
        break;
      }
    } else if (!entry?.alerted500At) {
      nextCooldowns[candidate.hazard.id] = {
        ...entry,
        alerted500At: nowMs,
      };
      triggeredAlert = {
        hazard: candidate.hazard,
        distanceMeters: candidate.distanceMeters,
        stage: "early_500m",
        isOverspeed: candidate.isOverspeed,
      };
      break;
    }
  }

  return {
    closestHazard,
    triggeredAlert,
    nextCooldowns,
    nextDistancesMeters,
  };
}
