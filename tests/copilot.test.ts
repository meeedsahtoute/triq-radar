import { describe, expect, it } from "vitest";
import {
  COOLDOWN_DURATION_MS,
  computeBearingDegrees,
  evaluateCoPilotStep,
  smallestAngleDiffDegrees,
} from "@/lib/copilot";
import type { CoPilotHazard, LatLng } from "@/types/triq";

const SAMPLE_RADAR: CoPilotHazard = {
  id: "fixed-r1",
  kind: "fixed_radar",
  label: "Radar Fixe Selouane",
  lat: 35.01,
  lng: -2.93,
  speedLimit: 80,
};

describe("Co-Pilot spatial proximity and alerting engine", () => {
  it("computes bearings and angular differences accurately", () => {
    const origin: LatLng = { lat: 35.0, lng: -2.93 };
    const north: LatLng = { lat: 35.01, lng: -2.93 };
    const south: LatLng = { lat: 34.99, lng: -2.93 };
    const east: LatLng = { lat: 35.0, lng: -2.92 };

    expect(computeBearingDegrees(origin, north)).toBeCloseTo(0, 0);
    expect(computeBearingDegrees(origin, south)).toBeCloseTo(180, 0);
    expect(computeBearingDegrees(origin, east)).toBeCloseTo(90, 0);

    expect(smallestAngleDiffDegrees(350, 10)).toBeCloseTo(20, 5);
    expect(smallestAngleDiffDegrees(0, 180)).toBeCloseTo(180, 5);
  });

  it("triggers 500m early warning and 150m imminent alert with overspeed flag", () => {
    const now = 1_700_000_000_000;

    // 1 deg lat ≈ 111,195m -> 0.004 deg ≈ 445m South of radar (heading North 0 deg)
    const pos445m: LatLng = { lat: 35.006, lng: -2.93 };
    const step1 = evaluateCoPilotStep({
      position: pos445m,
      headingDeg: 0,
      speedKmh: 95,
      hazards: [SAMPLE_RADAR],
      prevDistancesMeters: {},
      cooldowns: {},
      nowMs: now,
    });

    expect(step1.triggeredAlert).not.toBeNull();
    expect(step1.triggeredAlert?.stage).toBe("early_500m");
    expect(step1.triggeredAlert?.isOverspeed).toBe(true);
    expect(step1.triggeredAlert?.distanceMeters).toBeLessThanOrEqual(500);
    expect(step1.closestHazard?.hazard.id).toBe("fixed-r1");

    // Step closer to ~111m South of radar at safe speed (72 km/h)
    const pos111m: LatLng = { lat: 35.009, lng: -2.93 };
    const step2 = evaluateCoPilotStep({
      position: pos111m,
      headingDeg: 0,
      speedKmh: 72,
      hazards: [SAMPLE_RADAR],
      prevDistancesMeters: step1.nextDistancesMeters,
      cooldowns: step1.nextCooldowns,
      nowMs: now + 10_000,
    });

    expect(step2.triggeredAlert).not.toBeNull();
    expect(step2.triggeredAlert?.stage).toBe("imminent_150m");
    expect(step2.triggeredAlert?.isOverspeed).toBe(false);
    expect(step2.triggeredAlert?.distanceMeters).toBeLessThanOrEqual(150);
  });

  it("ignores radars already passed behind the driver or outside ±65° forward cone", () => {
    const now = 1_700_000_000_000;

    // Driver is North of radar (35.012 vs radar 35.010), heading North (0 deg) -> radar is behind (180 deg)
    const passedPos: LatLng = { lat: 35.012, lng: -2.93 };
    const passedStep = evaluateCoPilotStep({
      position: passedPos,
      headingDeg: 0,
      speedKmh: 85,
      hazards: [SAMPLE_RADAR],
      prevDistancesMeters: {},
      cooldowns: {},
      nowMs: now,
    });
    expect(passedStep.triggeredAlert).toBeNull();
    expect(passedStep.closestHazard).toBeNull();

    // Radar 270m to the East (90 deg > 65 deg cone) while heading North (0 deg)
    const sidePos: LatLng = { lat: 35.01, lng: -2.933 };
    const sideStep = evaluateCoPilotStep({
      position: sidePos,
      headingDeg: 0,
      speedKmh: 85,
      hazards: [SAMPLE_RADAR],
      prevDistancesMeters: {},
      cooldowns: {},
      nowMs: now,
    });
    expect(sideStep.triggeredAlert).toBeNull();

    // Route polyline check: radar behind along route KM marker is excluded
    const route: LatLng[] = [
      { lat: 35.0, lng: -2.93 },
      { lat: 35.02, lng: -2.93 },
    ];
    const onRoutePastRadar = evaluateCoPilotStep({
      position: { lat: 35.011, lng: -2.93 },
      headingDeg: 0,
      speedKmh: 85,
      hazards: [SAMPLE_RADAR],
      routePolyline: route,
      prevDistancesMeters: {},
      cooldowns: {},
      nowMs: now,
    });
    expect(onRoutePastRadar.triggeredAlert).toBeNull();
  });

  it("prevents duplicate alerts via cooldown and resets after >800m or 5 minutes", () => {
    const now = 1_700_000_000_000;

    const tick1 = evaluateCoPilotStep({
      position: { lat: 35.006, lng: -2.93 }, // ~445m
      headingDeg: 0,
      speedKmh: 80,
      hazards: [SAMPLE_RADAR],
      prevDistancesMeters: {},
      cooldowns: {},
      nowMs: now,
    });
    expect(tick1.triggeredAlert?.stage).toBe("early_500m");

    // Closer (~334m), still in early_500m zone -> must NOT re-fire
    const tick2 = evaluateCoPilotStep({
      position: { lat: 35.007, lng: -2.93 },
      headingDeg: 0,
      speedKmh: 80,
      hazards: [SAMPLE_RADAR],
      prevDistancesMeters: tick1.nextDistancesMeters,
      cooldowns: tick1.nextCooldowns,
      nowMs: now + 5_000,
    });
    expect(tick2.triggeredAlert).toBeNull();

    // Move > 800m away (~1.1 km South) -> resets cooldown
    const farTick = evaluateCoPilotStep({
      position: { lat: 35.0, lng: -2.93 },
      headingDeg: 0,
      speedKmh: 80,
      hazards: [SAMPLE_RADAR],
      prevDistancesMeters: {},
      cooldowns: tick2.nextCooldowns,
      nowMs: now + 30_000,
    });
    expect(farTick.nextCooldowns["fixed-r1"]).toBeUndefined();

    // Approach again -> fires cleanly
    const reapproach = evaluateCoPilotStep({
      position: { lat: 35.006, lng: -2.93 },
      headingDeg: 0,
      speedKmh: 80,
      hazards: [SAMPLE_RADAR],
      prevDistancesMeters: farTick.nextDistancesMeters,
      cooldowns: farTick.nextCooldowns,
      nowMs: now + 60_000,
    });
    expect(reapproach.triggeredAlert?.stage).toBe("early_500m");

    // Time-based reset after 5 minutes
    const after5Min = evaluateCoPilotStep({
      position: { lat: 35.0065, lng: -2.93 },
      headingDeg: 0,
      speedKmh: 80,
      hazards: [SAMPLE_RADAR],
      prevDistancesMeters: {},
      cooldowns: reapproach.nextCooldowns,
      nowMs: now + 60_000 + COOLDOWN_DURATION_MS + 1000,
    });
    expect(after5Min.triggeredAlert?.stage).toBe("early_500m");
  });
});
