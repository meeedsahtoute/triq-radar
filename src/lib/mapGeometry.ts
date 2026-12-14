import { haversineDistanceMeters } from "@/lib/geo";
import type { LatLng } from "@/types/triq";

const EARTH_RADIUS_METERS = 6_371_000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/** Computes initial clockwise bearing in degrees `[0, 360)` between two points. */
export function computeSegmentBearingDeg(from: LatLng, to: LatLng): number {
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const brng = toDeg(Math.atan2(y, x));
  return (brng + 360) % 360;
}

/** Computes an ergonomic north-up-leaning 3D perspective bearing `[-22, 22]` for overview framing. */
export function computePolylineBearing(coords: LatLng[]): number {
  if (coords.length < 2) return -12;
  const start = coords[0];
  const target = coords[coords.length - 1];
  const dLng = target.lng - start.lng;
  const clamped = Math.max(-22, Math.min(22, Math.round(dLng * 14)));
  return clamped === 0 ? -10 : clamped;
}

/** Projects a point `(lat, lng)` by `distanceMeters` along clockwise `bearingDeg`. */
export function projectPointAtBearing(
  lat: number,
  lng: number,
  distanceMeters: number,
  bearingDeg: number,
): [number, number] {
  const angDist = distanceMeters / EARTH_RADIUS_METERS;
  const brng = toRad(bearingDeg);
  const lat1 = toRad(lat);
  const lng1 = toRad(lng);

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angDist) +
      Math.cos(lat1) * Math.sin(angDist) * Math.cos(brng),
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(angDist) * Math.cos(lat1),
      Math.cos(angDist) - Math.sin(lat1) * Math.sin(lat2),
    );

  return [toDeg(lng2), toDeg(lat2)];
}

/** Builds a closed GeoJSON `[lng, lat]` polygon ring draped onto 3D terrain. */
export function makeGeoJsonCirclePolygon(
  centerLat: number,
  centerLng: number,
  radiusMeters: number,
  steps: number = 36,
): [number, number][][] {
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * 360;
    ring.push(projectPointAtBearing(centerLat, centerLng, radiusMeters, angle));
  }
  return [ring];
}

/** Builds a forward Co-Pilot radar scan cone polygon in `[lng, lat]`. */
export function makeRadarRangeConePolygon(
  lat: number,
  lng: number,
  headingDeg: number,
  rangeMeters: number = 520,
  halfConeDeg: number = 32,
  arcSteps: number = 14,
): [number, number][][] {
  const origin: [number, number] = [lng, lat];
  const ring: [number, number][] = [origin];
  const startAngle = headingDeg - halfConeDeg;
  const sweep = halfConeDeg * 2;
  for (let i = 0; i <= arcSteps; i += 1) {
    const angle = startAngle + (i / arcSteps) * sweep;
    ring.push(projectPointAtBearing(lat, lng, rangeMeters, angle));
  }
  ring.push(origin);
  return [ring];
}

export interface RouteChevronFeature {
  type: "Feature";
  geometry: {
    type: "Point";
    coordinates: [number, number];
  };
  properties: {
    bearing: number;
  };
}

/** Samples directional chevron markers spaced cleanly along a polyline. */
export function buildRouteChevronFeatures(
  coords: LatLng[],
  spacingMeters: number = 3200,
  maxChevrons: number = 38,
): RouteChevronFeature[] {
  if (coords.length < 2) return [];

  let totalMeters = 0;
  for (let i = 1; i < coords.length; i += 1) {
    totalMeters += haversineDistanceMeters(coords[i - 1], coords[i]);
  }
  if (totalMeters < 400) return [];

  const effectiveSpacing = Math.max(spacingMeters, totalMeters / maxChevrons);
  const features: RouteChevronFeature[] = [];
  let distanceAccumulator = effectiveSpacing * 0.55;

  for (let i = 1; i < coords.length; i += 1) {
    const a = coords[i - 1];
    const b = coords[i];
    const segLen = haversineDistanceMeters(a, b);
    if (segLen < 1) continue;

    let offset = distanceAccumulator;
    while (offset <= segLen && features.length < maxChevrons) {
      const ratio = offset / segLen;
      const lat = a.lat + (b.lat - a.lat) * ratio;
      const lng = a.lng + (b.lng - a.lng) * ratio;
      features.push({
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: [lng, lat],
        },
        properties: {
          bearing: Math.round(computeSegmentBearingDeg(a, b)),
        },
      });
      offset += effectiveSpacing;
    }

    distanceAccumulator = offset - segLen;
  }

  return features;
}

/** Returns a smooth progressive prefix `[0..progress]` of a polyline for route animation. */
export function slicePolylineByProgress(
  coords: LatLng[],
  progress: number,
): LatLng[] {
  if (coords.length < 2) return coords;
  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped >= 1) return coords;
  if (clamped <= 0) return [coords[0], coords[0]];

  const segLengths: number[] = [];
  let total = 0;
  for (let i = 1; i < coords.length; i += 1) {
    const len = haversineDistanceMeters(coords[i - 1], coords[i]);
    segLengths.push(len);
    total += len;
  }

  if (total <= 0) return coords;

  const targetDist = total * clamped;
  const result: LatLng[] = [coords[0]];
  let covered = 0;

  for (let i = 0; i < segLengths.length; i += 1) {
    const len = segLengths[i];
    const nextPt = coords[i + 1];
    if (covered + len <= targetDist) {
      result.push(nextPt);
      covered += len;
    } else {
      const prevPt = coords[i];
      const rem = len > 0 ? (targetDist - covered) / len : 0;
      result.push({
        lat: prevPt.lat + (nextPt.lat - prevPt.lat) * rem,
        lng: prevPt.lng + (nextPt.lng - prevPt.lng) * rem,
      });
      break;
    }
  }

  return result;
}
