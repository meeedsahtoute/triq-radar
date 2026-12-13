"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Crosshair,
  Layers,
  LocateFixed,
  Minus,
  Navigation,
  Plus,
  Radar,
  X,
} from "lucide-react";
import { MOROCCO_AMBUSH_ZONES } from "@/data/moroccoAmbushZones";
import { MOROCCO_FIXED_RADARS } from "@/data/moroccoFixedRadars";
import { ROUTE_PRESETS } from "@/data/moroccoPlaces";
import { useCoPilot } from "@/hooks/useCoPilot";
import { haversineDistanceMeters, scanRouteHazards } from "@/lib/geo";
import { I18N } from "@/lib/i18n";
import { getBrowserSupabaseClient } from "@/lib/supabaseClient";
import type {
  BasemapStyle,
  DataMode,
  DetectedHazard,
  FixedRadar,
  GeocodedPlace,
  Language,
  LatLng,
  LiveReport,
  LiveReportType,
  ParsedDarijaReport,
  RouteOption,
  RoutePreset,
  TimeOfDayFilter,
} from "@/types/triq";
import { CoPilotHud } from "./CoPilotHud";
import { InfoModal } from "./InfoModal";
import { ReportComposerModal } from "./ReportComposerModal";
import { RouteXRayPanel } from "./RouteXRayPanel";
import type { MapFocusCommand, MapViewportCommand } from "./TacticalMap";
import { type DarijaPreviewState, TopCommandBar } from "./TopCommandBar";

const DynamicTacticalMap = dynamic(
  () => import("./TacticalMap").then((mod) => mod.TacticalMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#090B10] text-xs font-mono text-slate-400">
        Initialisation de la carte tactique TriqRadar...
      </div>
    ),
  },
);

export function TriqRadarApp() {
  const [language, setLanguage] = useState<Language>("fr");
  const [basemap, setBasemap] = useState<BasemapStyle>("dark");
  const [showFixed, setShowFixed] = useState(true);
  const [showLive, setShowLive] = useState(true);
  const [showAmbush, setShowAmbush] = useState(true);
  const [timeFilter, setTimeFilter] = useState<TimeOfDayFilter>("all");
  const [dataMode, setDataMode] = useState<DataMode>("demo");

  const [fixedRadars, setFixedRadars] =
    useState<FixedRadar[]>(MOROCCO_FIXED_RADARS);
  const [fixedRadarStatus, setFixedRadarStatus] = useState<string>("curated");
  const [liveReports, setLiveReports] = useState<LiveReport[]>([]);

  // Initial preset: Nador -> Oujda
  const initialPreset = ROUTE_PRESETS[0];
  const [originPlace, setOriginPlace] = useState<GeocodedPlace | null>(
    initialPreset.from,
  );
  const [destinationPlace, setDestinationPlace] =
    useState<GeocodedPlace | null>(initialPreset.to);
  const [originInput, setOriginInput] = useState<string>(
    initialPreset.from.shortName,
  );
  const [destinationInput, setDestinationInput] = useState<string>(
    initialPreset.to.shortName,
  );

  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [loadingRoute, setLoadingRoute] = useState(false);

  const [selectedHazardId, setSelectedHazardId] = useState<string | null>(null);
  const [focusCommand, setFocusCommand] = useState<MapFocusCommand | null>(
    null,
  );
  const [viewportCommand, setViewportCommand] =
    useState<MapViewportCommand | null>(null);

  const [isPickingLocation, setIsPickingLocation] = useState(false);
  const [composerCoords, setComposerCoords] = useState<LatLng | null>(null);
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);

  const [parsingDarija, setParsingDarija] = useState(false);
  const [darijaPreview, setDarijaPreview] = useState<DarijaPreviewState | null>(
    null,
  );

  const [infoOpen, setInfoOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);

  const [deepLinkCoords] = useState<LatLng | null>(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    const rawLat = params.get("lat");
    const rawLng = params.get("lng");
    if (!rawLat || !rawLng) return null;
    const lat = Number(rawLat);
    const lng = Number(rawLng);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      return null;
    }
    return { lat, lng };
  });
  const handledDeepLinkRef = useRef(false);

  const t = I18N[language];

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  // 1-second live clock after mount for hydration safety & TTL countdowns
  useEffect(() => {
    const initId = setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      clearTimeout(initId);
      clearInterval(id);
    };
  }, []);

  // Load fixed speed cameras (Overpass + 24h cache + curated fallback)
  useEffect(() => {
    let active = true;
    async function loadFixed() {
      try {
        const res = await fetch("/api/radars/fixed");
        if (!res.ok) return;
        const data = (await res.json()) as {
          radars?: FixedRadar[];
          sourceStatus?: string;
        };
        if (active && Array.isArray(data.radars) && data.radars.length > 0) {
          setFixedRadars(data.radars);
          if (data.sourceStatus) setFixedRadarStatus(data.sourceStatus);
        }
      } catch {
        // Curated dataset already loaded
      }
    }
    void loadFixed();
    return () => {
      active = false;
    };
  }, []);

  // Fetch active community reports + 20s visibility-aware polling + optional Supabase Realtime
  useEffect(() => {
    let active = true;
    async function loadReports() {
      try {
        const res = await fetch(`/api/reports?mode=${dataMode}`);
        if (!res.ok) return;
        const data = (await res.json()) as { reports?: LiveReport[] };
        if (active && Array.isArray(data.reports)) {
          setLiveReports(data.reports);
        }
      } catch {
        // Keep current list on transient error
      }
    }
    void loadReports();

    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadReports();
      }
    }, 20_000);

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        void loadReports();
      }
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);

    const supabase = getBrowserSupabaseClient();
    const channel = supabase
      ? supabase
          .channel("reports-realtime")
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "reports" },
            () => {
              void loadReports();
            },
          )
          .subscribe()
      : null;

    return () => {
      active = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [dataMode]);

  // Handle shared /?lat=...&lng=... Telegram alert deep-links
  useEffect(() => {
    if (!deepLinkCoords || handledDeepLinkRef.current) return;

    const timer = setTimeout(() => {
      if (handledDeepLinkRef.current) return;
      const nearby = liveReports.find(
        (r) =>
          haversineDistanceMeters(deepLinkCoords, { lat: r.lat, lng: r.lng }) <=
          350,
      );
      if (nearby) {
        handledDeepLinkRef.current = true;
        setFocusCommand({
          target: {
            kind: "live",
            id: nearby.id,
            lat: nearby.lat,
            lng: nearby.lng,
          },
          nonce: Date.now(),
        });
      } else {
        setViewportCommand({
          type: "fly_to",
          lat: deepLinkCoords.lat,
          lng: deepLinkCoords.lng,
          zoom: 14,
          nonce: Date.now(),
        });
        if (liveReports.length > 0) {
          handledDeepLinkRef.current = true;
        }
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [deepLinkCoords, liveReports]);

  // Filter out naturally expired reports client-side between polls
  const activeLiveReports = useMemo(() => {
    if (nowMs === 0) return liveReports;
    return liveReports.filter(
      (r) => !r.dismissedByCommunity && r.goneVotes < 3 && r.expiresAt > nowMs,
    );
  }, [liveReports, nowMs]);

  // Fetch route from OSRM proxy
  const fetchRouteForPlaces = useCallback(
    async (from: GeocodedPlace, to: GeocodedPlace) => {
      setLoadingRoute(true);
      setSelectedHazardId(null);
      try {
        const url = `/api/route?fromLat=${from.lat}&fromLng=${from.lng}&toLat=${to.lat}&toLng=${to.lng}`;
        const res = await fetch(url);
        if (!res.ok) return;
        const data = (await res.json()) as { routes?: RouteOption[] };
        if (Array.isArray(data.routes) && data.routes.length > 0) {
          setRoutes(data.routes);
          setSelectedRouteIndex(0);
        }
      } finally {
        setLoadingRoute(false);
      }
    },
    [],
  );

  // Scan initial default corridor on mount
  useEffect(() => {
    let active = true;
    async function loadInitialRoute() {
      try {
        const url = `/api/route?fromLat=${initialPreset.from.lat}&fromLng=${initialPreset.from.lng}&toLat=${initialPreset.to.lat}&toLng=${initialPreset.to.lng}`;
        const res = await fetch(url);
        if (!res.ok) return;
        const data = (await res.json()) as { routes?: RouteOption[] };
        if (active && Array.isArray(data.routes) && data.routes.length > 0) {
          setRoutes(data.routes);
          setSelectedRouteIndex(0);
        }
      } catch {
        // Ignore transient initial route fetch error
      }
    }
    void loadInitialRoute();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Spatial Buffer Engine (200m X-Ray)
  const activeRoute = routes[selectedRouteIndex] ?? null;

  // Co-Pilot Audio Alert Mode (Live GPS + Drive Simulator + Wake Lock)
  const coPilot = useCoPilot({
    fixedRadars,
    liveReports: activeLiveReports,
    ambushZones: MOROCCO_AMBUSH_ZONES,
    activeRoute,
    timeFilter,
    language,
    nowMs,
  });

  function handleToggleCoPilot() {
    if (coPilot.isActive) {
      coPilot.stopCoPilot();
    } else {
      coPilot.startCoPilot(activeRoute ? "gps" : "gps");
      if (window.innerWidth < 1024) {
        setMobileExpanded(false);
      }
    }
  }

  const xrayResult = useMemo(() => {
    if (!activeRoute || activeRoute.coordinates.length < 2) return null;
    return scanRouteHazards({
      polyline: activeRoute.coordinates,
      fixedRadars: showFixed ? fixedRadars : [],
      liveReports: showLive ? activeLiveReports : [],
      ambushZones: showAmbush ? MOROCCO_AMBUSH_ZONES : [],
      bufferMeters: 200,
      timeFilter,
      language,
      durationSeconds: activeRoute.durationSeconds,
      nowMs,
    });
  }, [
    activeRoute,
    fixedRadars,
    activeLiveReports,
    showFixed,
    showLive,
    showAmbush,
    timeFilter,
    language,
    nowMs,
  ]);

  function handleSelectPreset(preset: RoutePreset) {
    setOriginPlace(preset.from);
    setDestinationPlace(preset.to);
    setOriginInput(preset.from.shortName);
    setDestinationInput(preset.to.shortName);
    void fetchRouteForPlaces(preset.from, preset.to);
    setMobileExpanded(true);
  }

  function handleSwapPlaces() {
    const nextOrigin = destinationPlace;
    const nextDest = originPlace;
    const nextOriginInput = destinationInput;
    const nextDestInput = originInput;
    setOriginPlace(nextOrigin);
    setDestinationPlace(nextDest);
    setOriginInput(nextOriginInput);
    setDestinationInput(nextDestInput);
    if (nextOrigin && nextDest) {
      void fetchRouteForPlaces(nextOrigin, nextDest);
    }
  }

  function handleFocusHazard(hazard: DetectedHazard) {
    setSelectedHazardId(hazard.id);
    const targetKind =
      hazard.kind === "fixed_radar" && hazard.fixedRadar
        ? ({
            kind: "fixed",
            id: hazard.fixedRadar.id,
            lat: hazard.lat,
            lng: hazard.lng,
          } as const)
        : hazard.kind === "live_report" && hazard.liveReport
          ? ({
              kind: "live",
              id: hazard.liveReport.id,
              lat: hazard.lat,
              lng: hazard.lng,
            } as const)
          : hazard.ambushZone
            ? ({
                kind: "ambush",
                id: hazard.ambushZone.id,
                lat: hazard.lat,
                lng: hazard.lng,
              } as const)
            : null;

    if (targetKind) {
      setFocusCommand({ target: targetKind, nonce: Date.now() });
    }
    if (window.innerWidth < 1024) {
      setMobileExpanded(false);
    }
  }

  async function handleSubmitReport(payload: {
    type: LiveReportType;
    lat: number;
    lng: number;
    locationLabel: string;
    speedLimit?: number;
    note: string;
  }) {
    const res = await fetch("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = (await res.json()) as { report: LiveReport };
      setLiveReports((prev) => [data.report, ...prev]);
      setComposerCoords(null);
      setIsPickingLocation(false);
      setShowLive(true);
      setFocusCommand({
        target: {
          kind: "live",
          id: data.report.id,
          lat: data.report.lat,
          lng: data.report.lng,
        },
        nonce: Date.now(),
      });
      showToast(
        language === "dar"
          ? "تم نشر البلاغ بنجاح (45 دقيقة)"
          : "Signalement publié en direct (45 min)",
      );
    }
  }

  async function handleVoteReport(id: string, action: "confirm" | "gone") {
    const res = await fetch(`/api/reports/${encodeURIComponent(id)}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { report: LiveReport };
    setLiveReports((prev) =>
      prev
        .map((r) => (r.id === id ? data.report : r))
        .filter((r) => !r.dismissedByCommunity && r.goneVotes < 3),
    );
  }

  async function handleParseDarija(text: string) {
    setParsingDarija(true);
    try {
      const res = await fetch("/api/parse-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        parsed: ParsedDarijaReport;
        geocodedResults: GeocodedPlace[];
        usedAi: boolean;
      };
      setDarijaPreview({
        parsed: data.parsed,
        place: data.geocodedResults[0] ?? null,
        usedAi: data.usedAi,
      });
      if (!data.geocodedResults[0]) {
        showToast(
          language === "dar"
            ? "فهمنا البلاغ ولكن مالقيناش البلاصة، حددها ف الخريطة"
            : "Alerte comprise, lieu non trouvé automatiquement.",
        );
      }
    } finally {
      setParsingDarija(false);
    }
  }

  async function handleConfirmDarijaPreview() {
    if (!darijaPreview || !darijaPreview.place) return;
    const { parsed, place } = darijaPreview;
    await handleSubmitReport({
      type: parsed.type,
      lat: place.lat,
      lng: place.lng,
      locationLabel: place.shortName || parsed.locationQuery,
      speedLimit: parsed.speedLimit,
      note: parsed.note,
    });
    setDarijaPreview(null);
  }

  async function handleResetDemo() {
    const res = await fetch("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset_demo" }),
    });
    if (res.ok) {
      const data = (await res.json()) as { reports?: LiveReport[] };
      if (Array.isArray(data.reports)) {
        setLiveReports(data.reports);
      }
      showToast(
        language === "dar"
          ? "تمت إعادة أمثلة الوضع التجريبي"
          : "Données démo réinitialisées",
      );
    }
  }

  function handleLocateGps(openComposer: boolean) {
    if (!navigator.geolocation) {
      showToast(
        language === "dar"
          ? "GPS غير مدعوم ف هاد المتصفح"
          : "Géolocalisation indisponible sur ce navigateur",
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: LatLng = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setUserLocation(coords);
        setViewportCommand({
          type: "fly_to",
          lat: coords.lat,
          lng: coords.lng,
          zoom: 14,
          nonce: Date.now(),
        });
        if (openComposer) {
          setIsPickingLocation(false);
          setComposerCoords(coords);
        }
      },
      () => {
        showToast(
          language === "dar"
            ? "تعذر تحديد موقعك GPS — برك على الخريطة"
            : "Position GPS refusée — touchez directement la carte",
        );
      },
      { enableHighAccuracy: true, timeout: 7000 },
    );
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#090B10]">
      {/* Full-bleed Tactical Map */}
      <DynamicTacticalMap
        basemap={basemap}
        routes={routes}
        selectedRouteIndex={selectedRouteIndex}
        onSelectRouteIndex={setSelectedRouteIndex}
        riskLevel={xrayResult?.riskLevel ?? "clear"}
        originPlace={originPlace}
        destinationPlace={destinationPlace}
        fixedRadars={fixedRadars}
        liveReports={activeLiveReports}
        ambushZones={MOROCCO_AMBUSH_ZONES}
        showFixed={showFixed}
        showLive={showLive}
        showAmbush={showAmbush}
        timeFilter={timeFilter}
        isPickingLocation={isPickingLocation}
        onPickMapLocation={(coords) => {
          setIsPickingLocation(false);
          setComposerCoords(coords);
        }}
        darijaPreviewPlace={darijaPreview?.place ?? null}
        userLocation={userLocation}
        focusCommand={focusCommand}
        viewportCommand={viewportCommand}
        coPilotActive={coPilot.isActive}
        coPilotPosition={coPilot.driverPosition}
        coPilotHeading={coPilot.driverHeading}
        coPilotAutoFollow={coPilot.autoFollow}
        skipInitialRouteFit={deepLinkCoords !== null}
        onVoteReport={handleVoteReport}
        nowMs={nowMs}
        t={t}
        language={language}
      />

      {/* Top Command Bar */}
      <TopCommandBar
        t={t}
        language={language}
        onToggleLanguage={() =>
          setLanguage((prev) => (prev === "fr" ? "dar" : "fr"))
        }
        showFixed={showFixed}
        onToggleFixed={() => setShowFixed((v) => !v)}
        showLive={showLive}
        onToggleLive={() => setShowLive((v) => !v)}
        showAmbush={showAmbush}
        onToggleAmbush={() => setShowAmbush((v) => !v)}
        timeFilter={timeFilter}
        onChangeTimeFilter={setTimeFilter}
        dataMode={dataMode}
        onToggleDataMode={() =>
          setDataMode((prev) => (prev === "demo" ? "live" : "demo"))
        }
        onResetDemo={handleResetDemo}
        onOpenInfo={() => setInfoOpen(true)}
        onParseDarija={handleParseDarija}
        parsingDarija={parsingDarija}
        darijaPreview={darijaPreview}
        onConfirmDarijaPreview={handleConfirmDarijaPreview}
        onDismissDarijaPreview={() => setDarijaPreview(null)}
        coPilotActive={coPilot.isActive}
        onToggleCoPilot={handleToggleCoPilot}
      />

      {/* Co-Pilot Driving HUD */}
      <CoPilotHud
        isActive={coPilot.isActive}
        mode={coPilot.mode}
        audioMode={coPilot.audioMode}
        simSpeedMultiplier={coPilot.simSpeedMultiplier}
        simPaused={coPilot.simPaused}
        autoFollow={coPilot.autoFollow}
        includeAmbush={coPilot.includeAmbush}
        driverSpeedKmh={coPilot.driverSpeedKmh}
        closestHazard={coPilot.closestHazard}
        activeBannerAlert={coPilot.activeBannerAlert}
        wakeLockActive={coPilot.wakeLockActive}
        gpsError={coPilot.gpsError}
        simProgressPct={coPilot.simProgressPct}
        hasActiveRoute={coPilot.hasActiveRoute}
        onStop={coPilot.stopCoPilot}
        onSwitchMode={coPilot.switchDriveMode}
        onChangeAudioMode={coPilot.setAudioMode}
        onChangeSimSpeed={coPilot.setSimSpeedMultiplier}
        onToggleSimPaused={coPilot.toggleSimPaused}
        onToggleAutoFollow={() => coPilot.setAutoFollow((v) => !v)}
        onToggleIncludeAmbush={() => coPilot.setIncludeAmbush((v) => !v)}
        onTestAudio={coPilot.testAudio}
        t={t}
        language={language}
      />

      {/* Left Floating Route X-Ray Sidebar (Desktop) / Collapsible Sheet (Mobile) */}
      <RouteXRayPanel
        t={t}
        language={language}
        originInput={originInput}
        destinationInput={destinationInput}
        originPlace={originPlace}
        destinationPlace={destinationPlace}
        onOriginInputChange={(val) => {
          setOriginInput(val);
          if (originPlace && val !== originPlace.shortName) {
            setOriginPlace(null);
          }
        }}
        onDestinationInputChange={(val) => {
          setDestinationInput(val);
          if (destinationPlace && val !== destinationPlace.shortName) {
            setDestinationPlace(null);
          }
        }}
        onSelectOrigin={(place) => {
          setOriginPlace(place);
          setOriginInput(place.shortName);
          if (destinationPlace) {
            void fetchRouteForPlaces(place, destinationPlace);
          }
        }}
        onSelectDestination={(place) => {
          setDestinationPlace(place);
          setDestinationInput(place.shortName);
          if (originPlace) {
            void fetchRouteForPlaces(originPlace, place);
          }
        }}
        onSwapPlaces={handleSwapPlaces}
        onSelectPreset={handleSelectPreset}
        onScanRoute={() => {
          if (originPlace && destinationPlace) {
            void fetchRouteForPlaces(originPlace, destinationPlace);
          }
        }}
        loadingRoute={loadingRoute}
        routes={routes}
        selectedRouteIndex={selectedRouteIndex}
        onSelectRouteIndex={setSelectedRouteIndex}
        xrayResult={xrayResult}
        selectedHazardId={selectedHazardId}
        onFocusHazard={handleFocusHazard}
        nowMs={nowMs}
        mobileExpanded={mobileExpanded}
        onToggleMobileExpanded={() => setMobileExpanded((v) => !v)}
      />

      {/* Tap-to-Report Banner */}
      {isPickingLocation && (
        <div className="fixed left-1/2 top-24 lg:top-20 z-[920] -translate-x-1/2 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-red-400/50 bg-[#180E14]/95 px-4 py-2.5 text-xs text-white shadow-2xl backdrop-blur-xl">
          <Crosshair className="h-4 w-4 text-red-400 animate-pulse" />
          <span>{t.tapMapBanner}</span>
          <button
            type="button"
            onClick={() => handleLocateGps(true)}
            className="rounded-lg bg-cyan-500/25 border border-cyan-400/40 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/35"
          >
            {t.useMyGpsBtn}
          </button>
          <button
            type="button"
            onClick={() => setIsPickingLocation(false)}
            className="rounded-lg border border-white/15 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-36 lg:bottom-6 left-1/2 z-[950] -translate-x-1/2 rounded-xl border border-cyan-400/35 bg-[#0D1320]/95 px-4 py-2 text-xs font-medium text-cyan-100 shadow-2xl backdrop-blur-xl">
          {toastMessage}
        </div>
      )}

      {/* Bottom-Right Map Controls & Floating Report Alert CTA */}
      <div className="pointer-events-auto fixed bottom-[136px] right-3 z-[860] lg:bottom-5 lg:right-5 flex flex-col items-end gap-2.5">
        {/* Basemap Switcher */}
        <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0B0E16]/85 p-1 backdrop-blur-xl shadow-xl">
          <Layers className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-slate-400" />
          {(["dark", "satellite", "light"] as BasemapStyle[]).map((style) => (
            <button
              key={style}
              type="button"
              onClick={() => setBasemap(style)}
              className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                basemap === style
                  ? "bg-cyan-500/25 text-cyan-200 border border-cyan-400/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {style === "dark"
                ? t.basemapDark
                : style === "satellite"
                  ? t.basemapSatellite
                  : t.basemapLight}
            </button>
          ))}
        </div>

        {/* Zoom + Locate Controls */}
        <div className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0B0E16]/85 backdrop-blur-xl shadow-xl">
          <button
            type="button"
            onClick={() =>
              setViewportCommand({ type: "zoom_in", nonce: Date.now() })
            }
            aria-label="Zoom in"
            className="border-b border-white/10 p-2 text-slate-300 hover:bg-white/10 hover:text-white transition"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              setViewportCommand({ type: "zoom_out", nonce: Date.now() })
            }
            aria-label="Zoom out"
            className="border-b border-white/10 p-2 text-slate-300 hover:bg-white/10 hover:text-white transition"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => handleLocateGps(false)}
            title={t.locateMe}
            aria-label={t.locateMe}
            className="p-2 text-cyan-300 hover:bg-white/10 hover:text-cyan-200 transition"
          >
            <LocateFixed className="h-4 w-4" />
          </button>
        </div>

        {/* Floating Co-Pilot Quick Toggle */}
        <button
          type="button"
          onClick={handleToggleCoPilot}
          className={`flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-bold shadow-xl backdrop-blur-xl transition ${
            coPilot.isActive
              ? "border-cyan-400 bg-cyan-500/25 text-white shadow-cyan-500/25"
              : "border-cyan-400/40 bg-[#0B0E16]/90 text-cyan-200 hover:bg-cyan-500/15"
          }`}
        >
          <Navigation className="h-3.5 w-3.5 text-cyan-300" />
          <span>{t.copilotButton}</span>
        </button>

        {/* Floating Report Alert CTA */}
        <button
          type="button"
          onClick={() => setIsPickingLocation((prev) => !prev)}
          className={`flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold shadow-2xl transition ${
            isPickingLocation
              ? "border-white/30 bg-slate-800 text-white"
              : "border-red-400/60 bg-gradient-to-r from-red-600 to-rose-500 text-white shadow-red-600/35 hover:brightness-110"
          }`}
        >
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
            <Radar className="relative h-2.5 w-2.5 text-white" />
          </span>
          <span>
            {isPickingLocation ? t.cancelBtn : t.reportAlertBtn}
          </span>
        </button>
      </div>

      {/* Report Composer Modal */}
      <ReportComposerModal
        open={composerCoords !== null}
        coords={composerCoords}
        onClose={() => setComposerCoords(null)}
        onSubmit={handleSubmitReport}
        t={t}
      />

      {/* Info & Legal Disclaimer Modal */}
      <InfoModal
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        t={t}
        language={language}
        fixedRadarStatus={fixedRadarStatus}
        fixedRadarCount={fixedRadars.length}
      />
    </main>
  );
}
