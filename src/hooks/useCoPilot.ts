"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildCoPilotHazards,
  type CoPilotCooldownMap,
  computeBearingDegrees,
  evaluateCoPilotStep,
} from "@/lib/copilot";
import {
  playCoPilotTestAudio,
  triggerCoPilotAlertAudio,
  unlockCoPilotAudio,
} from "@/lib/copilotAudio";
import {
  buildCumulativeDistancesMeters,
  haversineDistanceMeters,
} from "@/lib/geo";
import { adjustSpeedLimitForVehicle } from "@/lib/moroccoFines";
import type {
  ActiveAverageSpeedZone,
  AmbushZone,
  CoPilotAudioMode,
  CoPilotClosestTelemetry,
  CoPilotDriveMode,
  CoPilotHazardAlert,
  FixedRadar,
  Language,
  LatLng,
  LiveReport,
  RouteOption,
  TimeOfDayFilter,
  VehicleClass,
} from "@/types/triq";

export type SimSpeedMultiplier = 1 | 5 | 15;

export interface UseCoPilotOptions {
  fixedRadars: FixedRadar[];
  liveReports: LiveReport[];
  ambushZones: AmbushZone[];
  activeRoute: RouteOption | null;
  timeFilter: TimeOfDayFilter;
  language: Language;
  vehicleClass: VehicleClass;
  nowMs: number;
}

function samplePolylineAtDistance(
  polyline: LatLng[],
  cumulative: number[],
  distanceMeters: number,
): { position: LatLng; headingDeg: number } {
  if (polyline.length === 0) {
    return { position: { lat: 35.1681, lng: -2.9335 }, headingDeg: 0 };
  }
  if (polyline.length === 1) {
    return { position: polyline[0], headingDeg: 0 };
  }

  const total = cumulative[cumulative.length - 1];
  const clamped = Math.max(0, Math.min(total, distanceMeters));

  for (let i = 0; i < cumulative.length - 1; i += 1) {
    const startDist = cumulative[i];
    const endDist = cumulative[i + 1];
    if (clamped <= endDist || i === cumulative.length - 2) {
      const segLen = endDist - startDist;
      const t = segLen > 0 ? Math.min(1, Math.max(0, (clamped - startDist) / segLen)) : 0;
      const a = polyline[i];
      const b = polyline[i + 1];
      return {
        position: {
          lat: a.lat + t * (b.lat - a.lat),
          lng: a.lng + t * (b.lng - a.lng),
        },
        headingDeg: computeBearingDegrees(a, b),
      };
    }
  }

  const last = polyline.length - 1;
  return {
    position: polyline[last],
    headingDeg: computeBearingDegrees(polyline[last - 1], polyline[last]),
  };
}

export function useCoPilot({
  fixedRadars,
  liveReports,
  ambushZones,
  activeRoute,
  timeFilter,
  language,
  vehicleClass,
  nowMs,
}: UseCoPilotOptions) {
  const [isActive, setIsActive] = useState(false);
  const [mode, setMode] = useState<CoPilotDriveMode>("gps");
  const [audioMode, setAudioMode] =
    useState<CoPilotAudioMode>("voice_and_chime");
  const [simSpeedMultiplier, setSimSpeedMultiplier] =
    useState<SimSpeedMultiplier>(5);
  const [simPaused, setSimPaused] = useState(false);
  const [autoFollow, setAutoFollow] = useState(true);
  const [includeAmbush, setIncludeAmbush] = useState(false);
  const [visualFlashEnabled, setVisualFlashEnabled] = useState(true);

  const [driverPosition, setDriverPosition] = useState<LatLng | null>(null);
  const [driverHeading, setDriverHeading] = useState<number | null>(null);
  const [driverSpeedKmh, setDriverSpeedKmh] = useState<number>(0);
  const [closestHazard, setClosestHazard] =
    useState<CoPilotClosestTelemetry | null>(null);
  const [activeBannerAlert, setActiveBannerAlert] =
    useState<CoPilotHazardAlert | null>(null);
  const [activeAverageSpeedZone, setActiveAverageSpeedZone] =
    useState<ActiveAverageSpeedZone | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [simProgressPct, setSimProgressPct] = useState<number>(0);

  const hazards = useMemo(
    () =>
      buildCoPilotHazards({
        fixedRadars,
        liveReports,
        ambushZones,
        includeAmbushZones: includeAmbush,
        timeFilter,
        language,
        nowMs,
      }),
    [
      fixedRadars,
      liveReports,
      ambushZones,
      includeAmbush,
      timeFilter,
      language,
      nowMs,
    ],
  );

  const routeCumulative = useMemo(
    () =>
      activeRoute
        ? buildCumulativeDistancesMeters(activeRoute.coordinates)
        : [],
    [activeRoute],
  );

  const cooldownsRef = useRef<CoPilotCooldownMap>({});
  const prevDistancesRef = useRef<Record<string, number>>({});
  const prevGpsSampleRef = useRef<{ pos: LatLng; timeMs: number } | null>(null);
  const simDistanceRef = useRef<number>(0);
  const bannerExpiresAtRef = useRef<number>(0);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const tronconRef = useRef<{
    hazardId: string;
    label: string;
    startedAtMs: number;
    lastPos: LatLng;
    distanceCoveredMeters: number;
    segmentLengthMeters: number;
    baseLimitKmh?: number;
  } | null>(null);

  const liveParamsRef = useRef({
    hazards,
    routePolyline: activeRoute?.coordinates,
    language,
    vehicleClass,
    audioMode,
    simSpeedMultiplier,
  });

  useEffect(() => {
    liveParamsRef.current = {
      hazards,
      routePolyline: activeRoute?.coordinates,
      language,
      vehicleClass,
      audioMode,
      simSpeedMultiplier,
    };
  }, [
    hazards,
    activeRoute,
    language,
    vehicleClass,
    audioMode,
    simSpeedMultiplier,
  ]);

  const processTelemetrySample = useCallback(
    (
      position: LatLng,
      headingDeg: number | null,
      speedKmh: number,
      sampleTimeMs: number,
    ) => {
      const {
        hazards: currentHazards,
        routePolyline,
        language: currentLang,
        vehicleClass: currentVehicle,
        audioMode: currentAudioMode,
      } = liveParamsRef.current;

      const evalResult = evaluateCoPilotStep({
        position,
        headingDeg,
        speedKmh,
        vehicleClass: currentVehicle,
        hazards: currentHazards,
        routePolyline,
        prevDistancesMeters: prevDistancesRef.current,
        cooldowns: cooldownsRef.current,
        nowMs: sampleTimeMs,
      });

      cooldownsRef.current = evalResult.nextCooldowns;
      prevDistancesRef.current = evalResult.nextDistancesMeters;

      setDriverPosition(position);
      setDriverHeading(headingDeg);
      setDriverSpeedKmh(Math.round(speedKmh));
      setClosestHazard(evalResult.closestHazard);

      if (evalResult.triggeredAlert) {
        setActiveBannerAlert(evalResult.triggeredAlert);
        bannerExpiresAtRef.current = sampleTimeMs + 9000;
        triggerCoPilotAlertAudio(
          evalResult.triggeredAlert,
          currentLang,
          currentAudioMode,
        );
      } else if (
        evalResult.closestHazard &&
        (evalResult.closestHazard.stage === "early_500m" ||
          evalResult.closestHazard.stage === "imminent_150m")
      ) {
        // Keep active alert banner live-updated with distance countdown
        setActiveBannerAlert({
          hazard: evalResult.closestHazard.hazard,
          distanceMeters: evalResult.closestHazard.distanceMeters,
          stage: evalResult.closestHazard.stage,
          isOverspeed: evalResult.closestHazard.isOverspeed,
        });
        bannerExpiresAtRef.current = sampleTimeMs + 4000;
      } else if (sampleTimeMs > bannerExpiresAtRef.current) {
        setActiveBannerAlert(null);
      }

      // Average Speed Zone (Radar Troncon) live rolling tracker
      const activeTroncon = tronconRef.current;
      if (activeTroncon) {
        const stepMeters = haversineDistanceMeters(activeTroncon.lastPos, position);
        activeTroncon.distanceCoveredMeters += stepMeters;
        activeTroncon.lastPos = position;

        if (activeTroncon.distanceCoveredMeters >= activeTroncon.segmentLengthMeters) {
          tronconRef.current = null;
          setActiveAverageSpeedZone(null);
        } else {
          const elapsedSec = Math.max(
            1,
            (sampleTimeMs - activeTroncon.startedAtMs) / 1000,
          );
          const avgSpeedKmh = Math.round(
            (activeTroncon.distanceCoveredMeters / elapsedSec) * 3.6,
          );
          const effectiveLimit = adjustSpeedLimitForVehicle(
            activeTroncon.baseLimitKmh,
            currentVehicle,
          );
          setActiveAverageSpeedZone({
            hazardId: activeTroncon.hazardId,
            label: activeTroncon.label,
            averageSpeedKmh: avgSpeedKmh,
            effectiveLimitKmh: effectiveLimit,
            distanceCoveredMeters: Math.round(activeTroncon.distanceCoveredMeters),
            distanceRemainingMeters: Math.max(
              0,
              Math.round(
                activeTroncon.segmentLengthMeters -
                  activeTroncon.distanceCoveredMeters,
              ),
            ),
            isOverspeed:
              typeof effectiveLimit === "number" && avgSpeedKmh > effectiveLimit,
          });
        }
      } else {
        const entering = evalResult.closestHazard;
        if (
          entering &&
          entering.distanceMeters <= 200 &&
          (entering.hazard.reportType === "average_speed" ||
            entering.hazard.radarKind === "average_speed")
        ) {
          const segLen = entering.hazard.segmentLengthMeters ?? 5000;
          tronconRef.current = {
            hazardId: entering.hazard.id,
            label: entering.hazard.label,
            startedAtMs: sampleTimeMs,
            lastPos: position,
            distanceCoveredMeters: 0,
            segmentLengthMeters: segLen,
            baseLimitKmh: entering.hazard.speedLimit,
          };
          setActiveAverageSpeedZone({
            hazardId: entering.hazard.id,
            label: entering.hazard.label,
            averageSpeedKmh: Math.round(speedKmh),
            effectiveLimitKmh: entering.hazard.speedLimit,
            distanceCoveredMeters: 0,
            distanceRemainingMeters: segLen,
            isOverspeed: entering.isOverspeed,
          });
        }
      }
    },
    [],
  );

  // Screen Wake Lock lifecycle
  useEffect(() => {
    if (!isActive) {
      if (wakeLockRef.current && !wakeLockRef.current.released) {
        void wakeLockRef.current.release().catch(() => undefined);
      }
      wakeLockRef.current = null;
      return;
    }

    let cancelled = false;
    async function acquireWakeLock() {
      if (!("wakeLock" in navigator) || !navigator.wakeLock) return;
      try {
        const sentinel = await navigator.wakeLock.request("screen");
        if (cancelled) {
          void sentinel.release().catch(() => undefined);
          return;
        }
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
      } catch {
        if (!cancelled) setWakeLockActive(false);
      }
    }

    void acquireWakeLock();

    function handleVisibilityChange() {
      if (document.visibilityState === "visible" && isActive) {
        void acquireWakeLock();
      }
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (wakeLockRef.current && !wakeLockRef.current.released) {
        void wakeLockRef.current.release().catch(() => undefined);
      }
      wakeLockRef.current = null;
      setWakeLockActive(false);
    };
  }, [isActive]);

  // Real GPS watchPosition effect
  useEffect(() => {
    if (!isActive || mode !== "gps") return;

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      const errTimer = setTimeout(() => {
        setGpsError("unsupported");
      }, 0);
      return () => clearTimeout(errTimer);
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        const currPos: LatLng = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        const prev = prevGpsSampleRef.current;

        let speedKmh =
          typeof pos.coords.speed === "number" && pos.coords.speed >= 0
            ? pos.coords.speed * 3.6
            : 0;

        if (
          (pos.coords.speed === null || pos.coords.speed < 0) &&
          prev &&
          now > prev.timeMs
        ) {
          const dist = haversineDistanceMeters(prev.pos, currPos);
          const dtSec = (now - prev.timeMs) / 1000;
          if (dtSec > 0.2) {
            speedKmh = (dist / dtSec) * 3.6;
          }
        }

        let headingDeg: number | null =
          typeof pos.coords.heading === "number" &&
          !Number.isNaN(pos.coords.heading)
            ? pos.coords.heading
            : null;

        if (headingDeg === null && prev) {
          const moved = haversineDistanceMeters(prev.pos, currPos);
          if (moved >= 4) {
            headingDeg = computeBearingDegrees(prev.pos, currPos);
          }
        }

        prevGpsSampleRef.current = { pos: currPos, timeMs: now };
        setGpsError(null);
        processTelemetrySample(currPos, headingDeg, speedKmh, now);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError("denied");
        } else {
          setGpsError("unavailable");
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 1500,
        timeout: 10000,
      },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isActive, mode, processTelemetrySample]);

  // Simulate Drive animation loop along active Route X-Ray polyline
  useEffect(() => {
    if (!isActive || mode !== "simulate" || simPaused) return;
    if (!activeRoute || activeRoute.coordinates.length < 2) return;

    const totalMeters =
      routeCumulative[routeCumulative.length - 1] ?? 0;
    if (totalMeters <= 0) return;

    const TICK_MS = 200;
    let tickCounter = 0;

    const intervalId = setInterval(() => {
      tickCounter += 1;
      const mult = liveParamsRef.current.simSpeedMultiplier;
      // Realistic driving speed oscillating 84..94 km/h so 60/80 zones trigger overspeed warnings
      const simSpeedKmh = 89 + 5 * Math.sin(tickCounter * 0.22);
      const stepMeters = (simSpeedKmh / 3.6) * (TICK_MS / 1000) * mult;

      let nextDist = simDistanceRef.current + stepMeters;
      if (nextDist >= totalMeters) {
        nextDist = totalMeters;
        simDistanceRef.current = totalMeters;
        setSimProgressPct(100);
        setSimPaused(true);
      } else {
        simDistanceRef.current = nextDist;
        setSimProgressPct(Math.round((nextDist / totalMeters) * 100));
      }

      const sampled = samplePolylineAtDistance(
        activeRoute.coordinates,
        routeCumulative,
        nextDist,
      );

      processTelemetrySample(
        sampled.position,
        sampled.headingDeg,
        simSpeedKmh,
        Date.now(),
      );
    }, TICK_MS);

    return () => {
      clearInterval(intervalId);
    };
  }, [
    isActive,
    mode,
    simPaused,
    activeRoute,
    routeCumulative,
    processTelemetrySample,
  ]);

  const resetTrackingState = useCallback(() => {
    cooldownsRef.current = {};
    prevDistancesRef.current = {};
    prevGpsSampleRef.current = null;
    tronconRef.current = null;
    simDistanceRef.current = 0;
    bannerExpiresAtRef.current = 0;
    setClosestHazard(null);
    setActiveBannerAlert(null);
    setActiveAverageSpeedZone(null);
    setSimProgressPct(0);
    setGpsError(null);
  }, []);

  const startCoPilot = useCallback(
    (initialMode: CoPilotDriveMode = "gps") => {
      unlockCoPilotAudio();
      resetTrackingState();
      setMode(initialMode);
      setSimPaused(false);
      setIsActive(true);

      if (
        initialMode === "simulate" &&
        activeRoute &&
        activeRoute.coordinates.length >= 2
      ) {
        const startSample = samplePolylineAtDistance(
          activeRoute.coordinates,
          routeCumulative,
          0,
        );
        setDriverPosition(startSample.position);
        setDriverHeading(startSample.headingDeg);
        setDriverSpeedKmh(88);
      } else {
        setDriverPosition(null);
        setDriverHeading(null);
        setDriverSpeedKmh(0);
      }
    },
    [activeRoute, resetTrackingState, routeCumulative],
  );

  const stopCoPilot = useCallback(() => {
    setIsActive(false);
    setSimPaused(false);
    setWakeLockActive(false);
    setDriverPosition(null);
    setDriverHeading(null);
    setDriverSpeedKmh(0);
    resetTrackingState();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, [resetTrackingState]);

  const switchDriveMode = useCallback(
    (nextMode: CoPilotDriveMode) => {
      unlockCoPilotAudio();
      resetTrackingState();
      setMode(nextMode);
      setSimPaused(false);

      if (
        nextMode === "simulate" &&
        activeRoute &&
        activeRoute.coordinates.length >= 2
      ) {
        const startSample = samplePolylineAtDistance(
          activeRoute.coordinates,
          routeCumulative,
          0,
        );
        setDriverPosition(startSample.position);
        setDriverHeading(startSample.headingDeg);
        setDriverSpeedKmh(88);
      } else {
        setDriverPosition(null);
        setDriverHeading(null);
        setDriverSpeedKmh(0);
      }
    },
    [activeRoute, resetTrackingState, routeCumulative],
  );

  const toggleSimPaused = useCallback(() => {
    unlockCoPilotAudio();
    setSimPaused((prev) => {
      // If finished (100%), restart cleanly from KM 0
      if (prev && simProgressPct >= 100) {
        simDistanceRef.current = 0;
        cooldownsRef.current = {};
        prevDistancesRef.current = {};
        setSimProgressPct(0);
      }
      return !prev;
    });
  }, [simProgressPct]);

  const testAudio = useCallback(() => {
    playCoPilotTestAudio(language, audioMode);
  }, [language, audioMode]);

  return {
    isActive,
    mode,
    audioMode,
    setAudioMode,
    simSpeedMultiplier,
    setSimSpeedMultiplier,
    simPaused,
    toggleSimPaused,
    autoFollow,
    setAutoFollow,
    includeAmbush,
    setIncludeAmbush,
    visualFlashEnabled,
    setVisualFlashEnabled,
    driverPosition,
    driverHeading,
    driverSpeedKmh,
    closestHazard,
    activeBannerAlert,
    activeAverageSpeedZone,
    wakeLockActive,
    gpsError,
    simProgressPct,
    hasActiveRoute: Boolean(activeRoute && activeRoute.coordinates.length >= 2),
    startCoPilot,
    stopCoPilot,
    switchDriveMode,
    testAudio,
  };
}
