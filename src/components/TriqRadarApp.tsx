"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MOROCCO_AMBUSH_ZONES } from "@/data/moroccoAmbushZones";
import { MOROCCO_FIXED_RADARS } from "@/data/moroccoFixedRadars";
import { ROUTE_PRESETS } from "@/data/moroccoPlaces";
import { useCoPilot } from "@/hooks/useCoPilot";
import { haversineDistanceMeters, scanRouteHazards } from "@/lib/geo";
import { I18N } from "@/lib/i18n";
import { estimateRouteAdmTolls } from "@/lib/moroccoTolls";
import {
  deleteOfflineRoute,
  listOfflineRoutes,
  type OfflineSavedRoute,
  saveRouteOffline,
} from "@/lib/offlineCache";
import { getBrowserSupabaseClient } from "@/lib/supabaseClient";
import { sampleRouteCoordinates } from "@/lib/weatherService";
import type {
  AmbushZone,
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
  RouteWeatherSummary,
  TimeOfDayFilter,
  VehicleClass,
} from "@/types/triq";
import { CoPilotHud } from "./CoPilotHud";
import { type DarijaPreviewState } from "./DarijaQuickReportBox";
import { FloatingMapControls } from "./FloatingMapControls";
import { InfoModal } from "./InfoModal";
import { ReportComposerModal } from "./ReportComposerModal";
import { type PanelTab, RouteXRayPanel } from "./RouteXRayPanel";
import type { MapFocusCommand, MapViewportCommand } from "./TacticalMap";

const DynamicTacticalMap = dynamic(
  () => import("./TacticalMap").then((mod) => mod.TacticalMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-canvas text-xs font-medium tracking-wide text-ink-muted">
        TriqRadar · Initialisation
      </div>
    ),
  },
);

export function TriqRadarApp() {
  const [language, setLanguage] = useState<Language>("fr");
  const [basemap, setBasemap] = useState<BasemapStyle>("dark");
  const [is3D, setIs3D] = useState<boolean>(true);
  const [mapBearing, setMapBearing] = useState<number>(-12);
  const [showFixed, setShowFixed] = useState(true);
  const [showLive, setShowLive] = useState(true);
  const [showAmbush, setShowAmbush] = useState(true);
  const [showWaze, setShowWaze] = useState(false);
  const [timeFilter, setTimeFilter] = useState<TimeOfDayFilter>("all");
  const [dataMode, setDataMode] = useState<DataMode>("demo");

  const [fixedRadars, setFixedRadars] =
    useState<FixedRadar[]>(MOROCCO_FIXED_RADARS);
  const [fixedRadarStatus, setFixedRadarStatus] = useState<string>("curated");
  const [ambushZones, setAmbushZones] =
    useState<AmbushZone[]>(MOROCCO_AMBUSH_ZONES);
  const [liveReports, setLiveReports] = useState<LiveReport[]>([]);
  const [wazeReports, setWazeReports] = useState<LiveReport[]>([]);
  const [weatherState, setWeatherState] = useState<{
    routeKey: string;
    summary: RouteWeatherSummary | null;
  }>({ routeKey: "", summary: null });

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
  const [parsingVoice, setParsingVoice] = useState(false);
  const [darijaPreview, setDarijaPreview] = useState<DarijaPreviewState | null>(
    null,
  );

  const [vehicleClass, setVehicleClass] = useState<VehicleClass>("car");
  const [offlineRoutes, setOfflineRoutes] = useState<OfflineSavedRoute[]>([]);
  const [infoOpen, setInfoOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<PanelTab>("xray");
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

  useEffect(() => {
    document.documentElement.lang = language === "dar" ? "ar" : "fr";
    document.documentElement.dir = language === "dar" ? "rtl" : "ltr";
  }, [language]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    let active = true;
    void listOfflineRoutes().then((saved) => {
      if (active) setOfflineRoutes(saved);
    });
    return () => {
      active = false;
    };
  }, []);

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

  // Load empirical ambush heatmap zones (repository telemetry blended with baseline zones)
  useEffect(() => {
    let active = true;
    async function loadAmbushZones() {
      try {
        const res = await fetch("/api/ambush");
        if (!res.ok) return;
        const data = (await res.json()) as { zones?: AmbushZone[] };
        if (active && Array.isArray(data.zones) && data.zones.length > 0) {
          setAmbushZones(data.zones);
        }
      } catch {
        // Keep baseline curated ambush zones
      }
    }
    void loadAmbushZones();
    return () => {
      active = false;
    };
  }, []);

  // Optional experimental Waze Live Map feed
  useEffect(() => {
    if (!showWaze) return;
    let active = true;
    async function loadWaze(notifyUnavailable: boolean) {
      try {
        const res = await fetch("/api/feeds/waze");
        if (!res.ok) return;
        const data = (await res.json()) as {
          reports?: LiveReport[];
          status?: "ok" | "unavailable";
        };
        if (!active) return;
        if (Array.isArray(data.reports)) {
          setWazeReports(data.reports);
          if (
            notifyUnavailable &&
            data.status === "unavailable" &&
            data.reports.length === 0
          ) {
            showToast(
              language === "dar"
                ? "معطيات Waze ما متوفراش مؤقتا"
                : "Flux Waze temporairement indisponible",
            );
          }
        }
      } catch {
        // Non-blocking external feed
      }
    }
    void loadWaze(true);

    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadWaze(false);
      }
    }, 30_000);

    return () => {
      active = false;
      clearInterval(id);
    };
  }, [showWaze, language, showToast]);

  // Fetch active community reports + 20s visibility-aware polling + optional Supabase Realtime
  useEffect(() => {
    let active = true;
    async function loadReports() {
      try {
        const res = await fetch(`/api/reports?mode=${dataMode}`, {
          cache: "no-store",
        });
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

  const mergedLiveReports = useMemo(
    () => (showWaze ? [...activeLiveReports, ...wazeReports] : activeLiveReports),
    [activeLiveReports, showWaze, wazeReports],
  );

  const visibleMapReports = useMemo(
    () =>
      mergedLiveReports.filter((r) =>
        r.source === "waze_live" ? showWaze : showLive,
      ),
    [mergedLiveReports, showLive, showWaze],
  );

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
        const saved = await listOfflineRoutes();
        const first = saved[0];
        if (active && first) {
          setOriginPlace(first.origin);
          setDestinationPlace(first.destination);
          setOriginInput(first.origin.shortName);
          setDestinationInput(first.destination.shortName);
          setRoutes([first.route]);
          setSelectedRouteIndex(0);
          if (first.fixedRadars.length > 0) {
            setFixedRadars(first.fixedRadars);
          }
        }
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

  const activeRouteKey = useMemo(() => {
    if (!activeRoute || activeRoute.coordinates.length < 2) return "";
    const first = activeRoute.coordinates[0];
    const last = activeRoute.coordinates[activeRoute.coordinates.length - 1];
    return `${Math.round(activeRoute.distanceMeters)}_${first?.lat.toFixed(4)}_${first?.lng.toFixed(4)}_${last?.lat.toFixed(4)}_${last?.lng.toFixed(4)}`;
  }, [activeRoute]);

  useEffect(() => {
    if (!activeRoute || !activeRouteKey || activeRoute.coordinates.length < 2) {
      return;
    }
    let active = true;
    const sampled = sampleRouteCoordinates(activeRoute.coordinates, 5);
    const pointsParam = sampled
      .map((pt) => `${pt.lat.toFixed(4)},${pt.lng.toFixed(4)}`)
      .join(";");

    async function loadRouteWeather() {
      try {
        const res = await fetch(
          `/api/weather?points=${encodeURIComponent(pointsParam)}`,
        );
        if (!res.ok) return;
        const summary = (await res.json()) as RouteWeatherSummary;
        if (active) {
          setWeatherState({ routeKey: activeRouteKey, summary });
        }
      } catch {
        if (active) {
          setWeatherState({
            routeKey: activeRouteKey,
            summary: {
              status: "unavailable",
              overallHazard: "clear",
              hazards: [],
              samples: [],
              maxWindKmh: 0,
              minTempC: 0,
              maxTempC: 0,
              fetchedAt: Date.now(),
            },
          });
        }
      }
    }

    void loadRouteWeather();
    return () => {
      active = false;
    };
  }, [activeRoute, activeRouteKey]);

  const loadingWeather = Boolean(
    activeRouteKey && weatherState.routeKey !== activeRouteKey,
  );
  const weatherSummary =
    activeRouteKey && weatherState.routeKey === activeRouteKey
      ? weatherState.summary
      : null;

  // Co-Pilot Audio Alert Mode (Live GPS + Drive Simulator + Wake Lock + Troncon)
  const coPilot = useCoPilot({
    fixedRadars,
    liveReports: mergedLiveReports,
    ambushZones,
    activeRoute,
    timeFilter,
    language,
    vehicleClass,
    nowMs,
  });

  const tollEstimate = useMemo(() => {
    if (!activeRoute || activeRoute.coordinates.length < 2) return null;
    return estimateRouteAdmTolls(activeRoute.coordinates, vehicleClass);
  }, [activeRoute, vehicleClass]);

  const isCurrentRouteSavedOffline = useMemo(() => {
    if (!originPlace || !destinationPlace) return false;
    const targetId = `${originPlace.id}__${destinationPlace.id}`;
    return offlineRoutes.some((r) => r.id === targetId);
  }, [offlineRoutes, originPlace, destinationPlace]);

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
      liveReports: visibleMapReports,
      ambushZones: showAmbush ? ambushZones : [],
      bufferMeters: 200,
      timeFilter,
      language,
      durationSeconds: activeRoute.durationSeconds,
      nowMs,
    });
  }, [
    activeRoute,
    fixedRadars,
    visibleMapReports,
    ambushZones,
    showFixed,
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
    if (window.innerWidth < 768) {
      setMobileExpanded(false);
    }
  }

  function handleSelectLiveReport(report: LiveReport) {
    setShowLive(true);
    setFocusCommand({
      target: {
        kind: "live",
        id: report.id,
        lat: report.lat,
        lng: report.lng,
      },
      nonce: Date.now(),
    });
    if (window.innerWidth < 768) {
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
    if (id.startsWith("waze-")) return;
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

  async function handleParseVoice(audioBlob: Blob) {
    setParsingVoice(true);
    try {
      const formData = new FormData();
      formData.append("audio", audioBlob, "voice.webm");
      formData.append("mimeType", audioBlob.type || "audio/webm");

      const res = await fetch("/api/parse-voice", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        showToast(t.voiceUnsupported);
        return;
      }
      const data = (await res.json()) as {
        parsed: ParsedDarijaReport;
        transcript: string;
        geocodedResults: GeocodedPlace[];
        usedAi: boolean;
      };
      setDarijaPreview({
        parsed: {
          ...data.parsed,
          transcript: data.transcript || data.parsed.transcript,
        },
        place: data.geocodedResults[0] ?? null,
        usedAi: data.usedAi,
      });
      if (!data.geocodedResults[0]) {
        showToast(
          language === "dar"
            ? "فهمنا الصوت ولكن مالقيناش البلاصة، حددها ف الخريطة"
            : "Audio transcrit, lieu non trouvé automatiquement.",
        );
      }
    } finally {
      setParsingVoice(false);
    }
  }

  async function handleSaveOfflineRoute() {
    if (!originPlace || !destinationPlace || !activeRoute) return;
    const entry: OfflineSavedRoute = {
      id: `${originPlace.id}__${destinationPlace.id}`,
      labelFr: `${originPlace.shortName} → ${destinationPlace.shortName}`,
      labelDar: `${originPlace.shortName} ← ${destinationPlace.shortName}`,
      origin: originPlace,
      destination: destinationPlace,
      route: activeRoute,
      fixedRadars,
      ambushZones,
      savedAt: Date.now(),
    };
    const nextList = await saveRouteOffline(entry);
    setOfflineRoutes(nextList);
    showToast(t.savedOfflineBtn);
  }

  function handleLoadOfflineRoute(saved: OfflineSavedRoute) {
    setOriginPlace(saved.origin);
    setDestinationPlace(saved.destination);
    setOriginInput(saved.origin.shortName);
    setDestinationInput(saved.destination.shortName);
    setRoutes([saved.route]);
    setSelectedRouteIndex(0);
    if (saved.fixedRadars.length > 0) {
      setFixedRadars(saved.fixedRadars);
    }
    showToast(t.offlineLoadedToast);
  }

  async function handleDeleteOfflineRoute(id: string) {
    const nextList = await deleteOfflineRoute(id);
    setOfflineRoutes(nextList);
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

  const showVisualEdgeFlash =
    coPilot.isActive &&
    coPilot.visualFlashEnabled &&
    (coPilot.activeBannerAlert?.isOverspeed ||
      coPilot.activeAverageSpeedZone?.isOverspeed ||
      (coPilot.closestHazard !== null &&
        coPilot.closestHazard.distanceMeters <= 300 &&
        coPilot.closestHazard.stage !== "none"));

  return (
    <main
      dir={language === "dar" ? "rtl" : "ltr"}
      className="relative h-[100dvh] w-screen overflow-hidden bg-canvas"
    >
      {showVisualEdgeFlash && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[990] border-[3px] border-red-500/90 motion-safe:animate-pulse"
        />
      )}
      {/* Full-bleed Map Canvas */}
      <DynamicTacticalMap
        basemap={basemap}
        is3D={is3D}
        onBearingChange={setMapBearing}
        routes={routes}
        selectedRouteIndex={selectedRouteIndex}
        onSelectRouteIndex={setSelectedRouteIndex}
        originPlace={originPlace}
        destinationPlace={destinationPlace}
        fixedRadars={fixedRadars}
        liveReports={visibleMapReports}
        ambushZones={ambushZones}
        showFixed={showFixed}
        showLive={showLive || showWaze}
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
        vehicleClass={vehicleClass}
        onVoteReport={handleVoteReport}
        nowMs={nowMs}
        t={t}
        language={language}
      />

      {/* Minimal Floating Utility Pills & Map-Edge Controls */}
      <FloatingMapControls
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
        showWaze={showWaze}
        onToggleWaze={() => setShowWaze((v) => !v)}
        wazeCount={wazeReports.length}
        timeFilter={timeFilter}
        onChangeTimeFilter={setTimeFilter}
        coPilotActive={coPilot.isActive}
        onToggleCoPilot={handleToggleCoPilot}
        basemap={basemap}
        onChangeBasemap={setBasemap}
        is3D={is3D}
        onToggle3D={() => setIs3D((v) => !v)}
        mapBearing={mapBearing}
        onResetNorth={() =>
          setViewportCommand({ type: "reset_north", nonce: Date.now() })
        }
        onZoomIn={() =>
          setViewportCommand({ type: "zoom_in", nonce: Date.now() })
        }
        onZoomOut={() =>
          setViewportCommand({ type: "zoom_out", nonce: Date.now() })
        }
        onLocateMe={() => handleLocateGps(false)}
        originPlace={originPlace}
        destinationPlace={destinationPlace}
        mobileExpanded={mobileExpanded}
        onOpenMobileRouteSearch={() => {
          setActiveTab("xray");
          setMobileExpanded(true);
        }}
        isPickingLocation={isPickingLocation}
        onCancelPickLocation={() => setIsPickingLocation(false)}
        onUseGpsForReport={() => handleLocateGps(true)}
      />

      {/* Co-Pilot Driving HUD */}
      <CoPilotHud
        isActive={coPilot.isActive}
        mode={coPilot.mode}
        audioMode={coPilot.audioMode}
        onChangeAudioMode={coPilot.setAudioMode}
        vehicleClass={vehicleClass}
        onChangeVehicleClass={setVehicleClass}
        simSpeedMultiplier={coPilot.simSpeedMultiplier}
        onChangeSimSpeedMultiplier={coPilot.setSimSpeedMultiplier}
        simPaused={coPilot.simPaused}
        onToggleSimPaused={coPilot.toggleSimPaused}
        autoFollow={coPilot.autoFollow}
        onToggleAutoFollow={() => coPilot.setAutoFollow((v) => !v)}
        includeAmbush={coPilot.includeAmbush}
        onToggleIncludeAmbush={() => coPilot.setIncludeAmbush((v) => !v)}
        visualFlashEnabled={coPilot.visualFlashEnabled}
        onToggleVisualFlash={() => coPilot.setVisualFlashEnabled((v) => !v)}
        driverSpeedKmh={coPilot.driverSpeedKmh}
        closestHazard={coPilot.closestHazard}
        activeBannerAlert={coPilot.activeBannerAlert}
        activeAverageSpeedZone={coPilot.activeAverageSpeedZone}
        wakeLockActive={coPilot.wakeLockActive}
        gpsError={coPilot.gpsError}
        simProgressPct={coPilot.simProgressPct}
        hasActiveRoute={coPilot.hasActiveRoute}
        onStop={coPilot.stopCoPilot}
        onSwitchDriveMode={coPilot.switchDriveMode}
        onTestAudio={coPilot.testAudio}
        t={t}
        language={language}
      />

      {/* Unified Floating Left Panel (Desktop) & Draggable Bottom Sheet (Mobile) */}
      <RouteXRayPanel
        t={t}
        language={language}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        desktopCollapsed={desktopCollapsed}
        onToggleDesktopCollapsed={() => setDesktopCollapsed((v) => !v)}
        mobileExpanded={mobileExpanded}
        onSetMobileExpanded={setMobileExpanded}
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
        liveReports={mergedLiveReports}
        onSelectLiveReport={handleSelectLiveReport}
        onVoteReport={handleVoteReport}
        onParseDarija={handleParseDarija}
        onParseVoice={handleParseVoice}
        parsingDarija={parsingDarija}
        parsingVoice={parsingVoice}
        darijaPreview={darijaPreview}
        onConfirmDarijaPreview={handleConfirmDarijaPreview}
        onDismissDarijaPreview={() => setDarijaPreview(null)}
        isPickingLocation={isPickingLocation}
        onStartPickLocation={() => {
          setIsPickingLocation(true);
          if (window.innerWidth < 768) {
            setMobileExpanded(false);
          }
        }}
        onCancelPickLocation={() => setIsPickingLocation(false)}
        onUseGpsForReport={() => handleLocateGps(true)}
        vehicleClass={vehicleClass}
        onChangeVehicleClass={setVehicleClass}
        tollEstimate={tollEstimate}
        weatherSummary={weatherSummary}
        loadingWeather={loadingWeather}
        offlineRoutes={offlineRoutes}
        isCurrentRouteSavedOffline={isCurrentRouteSavedOffline}
        onSaveOfflineRoute={handleSaveOfflineRoute}
        onLoadOfflineRoute={handleLoadOfflineRoute}
        onDeleteOfflineRoute={handleDeleteOfflineRoute}
        dataMode={dataMode}
        onToggleDataMode={() =>
          setDataMode((prev) => (prev === "demo" ? "live" : "demo"))
        }
        onResetDemo={handleResetDemo}
        onOpenInfo={() => setInfoOpen(true)}
      />

      {/* Toast Feedback */}
      {toastMessage && (
        <div className="triq-glass pointer-events-none fixed bottom-[270px] left-1/2 z-[950] max-w-[calc(100vw-24px)] -translate-x-1/2 rounded-xl px-3.5 py-2 text-[12px] font-medium text-ink md:bottom-5">
          {toastMessage}
        </div>
      )}

      {/* Report Composer Modal */}
      <ReportComposerModal
        open={composerCoords !== null}
        coords={composerCoords}
        onClose={() => setComposerCoords(null)}
        onSubmit={handleSubmitReport}
        t={t}
        language={language}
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
