import { describe, expect, it } from "vitest";
import {
  haversineDistanceMeters,
  pointToPolylineStats,
  pointToSegmentDistanceAndProjection,
  scanRouteHazards,
} from "@/lib/geo";
import type { AmbushZone, FixedRadar, LatLng, LiveReport } from "@/types/triq";

describe("geo spatial buffer engine", () => {
  it("computes accurate Haversine distances", () => {
    const nador: LatLng = { lat: 35.1681, lng: -2.9335 };
    const selouane: LatLng = { lat: 35.0752, lng: -2.9421 };

    expect(haversineDistanceMeters(nador, nador)).toBe(0);
    const dist = haversineDistanceMeters(nador, selouane);
    expect(dist).toBeGreaterThan(10_000);
    expect(dist).toBeLessThan(11_000);
  });

  it("projects perpendicular points and clamps segment endpoints", () => {
    const start: LatLng = { lat: 35.0, lng: -3.0 };
    const end: LatLng = { lat: 35.0, lng: -2.9 }; // ~9.1 km East

    // Midpoint ~100m North (1 deg lat ~ 111,195m -> 0.0009 deg ~ 100m)
    const midNorth: LatLng = { lat: 35.0009, lng: -2.95 };
    const midProj = pointToSegmentDistanceAndProjection(midNorth, start, end);
    expect(midProj.t).toBeCloseTo(0.5, 2);
    expect(midProj.distanceMeters).toBeGreaterThan(90);
    expect(midProj.distanceMeters).toBeLessThan(110);

    // Beyond segment start -> clamps t to 0
    const beforeStart: LatLng = { lat: 35.0, lng: -3.01 };
    const startProj = pointToSegmentDistanceAndProjection(
      beforeStart,
      start,
      end,
    );
    expect(startProj.t).toBe(0);
  });

  it("filters hazards strictly within a 200m buffer and orders them by KM marker", () => {
    // 20 km east-west corridor: -3.10 -> -3.00 -> -2.90 at lat 35.0
    const polyline: LatLng[] = [
      { lat: 35.0, lng: -3.1 },
      { lat: 35.0, lng: -3.0 },
      { lat: 35.0, lng: -2.9 },
    ];

    const now = 1_700_000_000_000;

    const fixedRadars: FixedRadar[] = [
      {
        id: "r-inside-late",
        lat: 35.001, // ~111m off route
        lng: -2.93, // ~15.5 km from start
        name: "Radar KM 15",
        road: "N2",
        city: "Selouane",
        speedLimit: 80,
        source: "curated",
      },
      {
        id: "r-outside",
        lat: 35.0032, // ~355m off route (> 200m buffer)
        lng: -3.05,
        name: "Radar Far",
        road: "N2",
        city: "Aaroui",
        speedLimit: 60,
        source: "curated",
      },
    ];

    const liveReports: LiveReport[] = [
      {
        id: "rep-inside-early",
        type: "mobile_radar",
        lat: 35.0008, // ~89m off route
        lng: -3.07, // ~2.7 km from start
        locationLabel: "Early Mobile Radar",
        note: "Radar laser",
        createdAt: now - 60_000,
        expiresAt: now + 30 * 60_000,
        confirmations: 3,
        goneVotes: 0,
        isDemo: false,
      },
      {
        id: "rep-expired",
        type: "checkpoint",
        lat: 35.0005,
        lng: -3.02,
        locationLabel: "Expired Barrage",
        note: "Old",
        createdAt: now - 60 * 60_000,
        expiresAt: now - 1000,
        confirmations: 1,
        goneVotes: 0,
        isDemo: false,
      },
      {
        id: "rep-gone",
        type: "checkpoint",
        lat: 35.0005,
        lng: -3.01,
        locationLabel: "Gone Barrage",
        note: "Cleared",
        createdAt: now - 10 * 60_000,
        expiresAt: now + 30 * 60_000,
        confirmations: 1,
        goneVotes: 3,
        isDemo: false,
      },
    ];

    const ambushZones: AmbushZone[] = [
      {
        id: "amb-mid",
        nameFr: "Zone Centrale",
        nameDar: "وسط الطريق",
        roadName: "N2",
        city: "Aaroui",
        lat: 35.0007, // ~78m off route
        lng: -3.0, // ~9.1 km from start
        radiusMeters: 400,
        typicalType: "mobile_radar",
        probabilities: { all: 75, morning: 88, afternoon: 65, night: 30 },
        peakWindow: "08:00–12:00",
        descriptionFr: "Frequent check",
        descriptionDar: "كمين معروف",
      },
    ];

    const result = scanRouteHazards({
      polyline,
      fixedRadars,
      liveReports,
      ambushZones,
      bufferMeters: 200,
      timeFilter: "morning",
      nowMs: now,
    });

    expect(result.counts).toEqual({
      fixedRadars: 1,
      liveReports: 1,
      ambushZones: 1,
    });
    expect(result.hazards).toHaveLength(3);

    // Must be ordered by KM marker in driving order
    expect(result.hazards[0].id).toBe("live-rep-inside-early");
    expect(result.hazards[1].id).toBe("ambush-amb-mid");
    expect(result.hazards[2].id).toBe("fixed-r-inside-late");

    expect(result.hazards[0].kmMarker).toBeLessThan(
      result.hazards[1].kmMarker,
    );
    expect(result.hazards[1].kmMarker).toBeLessThan(
      result.hazards[2].kmMarker,
    );
    expect(result.hazards[1].ambushProbability).toBe(88);
    expect(result.riskScore).toBeGreaterThanOrEqual(66);
    expect(result.riskLevel).toBe("high_alert");
  });

  it("computes accurate along-route KM markers on L-shaped routes", () => {
    const polyline: LatLng[] = [
      { lat: 35.0, lng: -3.0 },
      { lat: 35.1, lng: -3.0 }, // ~11.12 km North
      { lat: 35.1, lng: -2.9 }, // ~9.1 km East
    ];

    const pointNearSecondLeg: LatLng = { lat: 35.1005, lng: -2.95 };
    const stats = pointToPolylineStats(pointNearSecondLeg, polyline);
    expect(stats).not.toBeNull();
    expect(stats!.distanceMeters).toBeLessThan(100);
    // 11.12 km (leg 1) + ~4.55 km (half of leg 2) ≈ 15.6-15.7 km
    expect(stats!.kmMarker).toBeGreaterThan(15.0);
    expect(stats!.kmMarker).toBeLessThan(16.2);
  });
});
