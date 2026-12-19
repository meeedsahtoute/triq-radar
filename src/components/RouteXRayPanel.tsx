"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUpDown,
  BookmarkCheck,
  Camera,
  ChevronDown,
  ChevronUp,
  CloudFog,
  CloudRain,
  Crosshair,
  Download,
  Flame,
  Info,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  RotateCcw,
  Sun,
  ThumbsUp,
  Trash2,
  Wind,
} from "lucide-react";
import {
  DarijaQuickReportBox,
  type DarijaPreviewState,
} from "@/components/DarijaQuickReportBox";
import { LiveAlertsList } from "@/components/LiveAlertsList";
import { ReportTypeIcon } from "@/components/ReportTypeIcon";
import { findLocalMoroccoPlaces, ROUTE_PRESETS } from "@/data/moroccoPlaces";
import { formatCountdown, formatDurationMinutes } from "@/lib/format";
import type { Translations } from "@/lib/i18n";
import { adjustSpeedLimitForVehicle } from "@/lib/moroccoFines";
import type { RouteTollEstimate } from "@/lib/moroccoTolls";
import type { OfflineSavedRoute } from "@/lib/offlineCache";
import { isRadarEnforcementType } from "@/lib/reportTypes";
import type {
  DataMode,
  DetectedHazard,
  GeocodedPlace,
  Language,
  LiveReport,
  RouteOption,
  RoutePreset,
  RouteWeatherSummary,
  RouteXRayResult,
  VehicleClass,
} from "@/types/triq";

export type PanelTab = "xray" | "live" | "report";

interface PlaceInputProps {
  value: string;
  placeholder: string;
  selectedPlace: GeocodedPlace | null;
  onChangeText: (val: string) => void;
  onSelectPlace: (place: GeocodedPlace) => void;
  dotClassName: string;
}

function PlaceAutocompleteInput({
  value,
  placeholder,
  selectedPlace,
  onChangeText,
  onSelectPlace,
  dotClassName,
}: PlaceInputProps) {
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<GeocodedPlace[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = value.trim();
    if (!open || trimmed.length < 2) {
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/geocode?q=${encodeURIComponent(trimmed)}`,
        );
        if (res.ok) {
          const data = (await res.json()) as { results?: GeocodedPlace[] };
          if (Array.isArray(data.results)) {
            setSuggestions(data.results);
          }
        }
      } catch {
        // Keep local suggestions
      } finally {
        setLoading(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [value, open]);

  const trimmedQuery = value.trim();
  const displaySuggestions =
    trimmedQuery.length < 2
      ? []
      : suggestions.length > 0
        ? suggestions
        : findLocalMoroccoPlaces(trimmedQuery);

  return (
    <div ref={containerRef} className="relative">
      <div className="triq-field flex items-center gap-2.5 rounded-xl px-3 py-2.5 pe-11">
        <span
          className={`h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/10 ${dotClassName}`}
        />
        <input
          type="text"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            const nextVal = e.target.value;
            onChangeText(nextVal);
            setSuggestions(
              nextVal.trim().length >= 2
                ? findLocalMoroccoPlaces(nextVal.trim())
                : [],
            );
            setOpen(true);
          }}
          placeholder={placeholder}
          className="w-full bg-transparent text-[13px] font-medium text-ink placeholder:font-normal placeholder:text-ink-muted focus:outline-none"
        />
        {loading ? (
          <Loader2
            className="h-3.5 w-3.5 shrink-0 animate-spin text-ink-secondary"
            strokeWidth={1.75}
          />
        ) : selectedPlace ? (
          <MapPin
            className="h-3.5 w-3.5 shrink-0 text-accent-ink"
            strokeWidth={1.75}
          />
        ) : null}
      </div>

      {open && displaySuggestions.length > 0 && (
        <ul className="triq-scroll absolute inset-x-0 top-full z-[950] mt-2 max-h-56 overflow-y-auto rounded-xl border border-white/12 bg-elevated p-1.5 shadow-[0_16px_36px_rgba(0,0,0,0.45)]">
          {displaySuggestions.map((place) => (
            <li key={place.id}>
              <button
                type="button"
                onClick={() => {
                  onSelectPlace(place);
                  setOpen(false);
                }}
                className="triq-focus flex min-h-11 w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-start text-[12px] transition hover:bg-white/[0.06]"
              >
                <MapPin
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-secondary"
                  strokeWidth={1.75}
                />
                <div className="min-w-0">
                  <div className="truncate font-medium text-ink">
                    {place.shortName}
                  </div>
                  <div className="truncate text-[11px] text-ink-muted">
                    {place.displayName}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TimelineHazardIcon({ hazard }: { hazard: DetectedHazard }) {
  if (hazard.kind === "fixed_radar") {
    return <Camera className="h-3.5 w-3.5" strokeWidth={1.75} />;
  }
  if (hazard.kind === "ambush_zone") {
    return <Flame className="h-3.5 w-3.5" strokeWidth={1.75} />;
  }
  return <ReportTypeIcon type={hazard.reportType ?? "hazard"} />;
}

function getHazardClasses(hazard: DetectedHazard) {
  if (hazard.kind === "fixed_radar") {
    return {
      iconBox: "border-white/10 bg-elevated text-ink-secondary",
      railDot: "bg-ink-secondary",
      badge: "border-white/10 bg-elevated text-ink-secondary",
    };
  }
  if (hazard.kind === "ambush_zone") {
    return {
      iconBox: "border-amber-500/25 bg-amber-500/10 text-amber-400",
      railDot: "bg-amber-500",
      badge: "border-amber-500/25 bg-amber-500/10 text-amber-300",
    };
  }
  if (hazard.reportType && isRadarEnforcementType(hazard.reportType)) {
    return {
      iconBox: "border-red-500/30 bg-red-500/15 text-red-400",
      railDot: "bg-red-500",
      badge: "border-red-500/30 bg-red-500/15 text-red-300",
    };
  }
  return {
    iconBox: "border-amber-500/30 bg-amber-500/10 text-amber-400",
    railDot: "bg-amber-500",
    badge: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  };
}

function RiskRing({
  score,
  riskLevel,
}: {
  score: number;
  riskLevel: RouteXRayResult["riskLevel"];
}) {
  const radius = 23;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (score / 100) * circumference;

  const strokeColor =
    riskLevel === "clear"
      ? "#34d399"
      : riskLevel === "caution"
        ? "#fbbf24"
        : "#f87171";

  return (
    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
      <svg className="h-16 w-16 -rotate-90" viewBox="0 0 56 56">
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="4"
        />
        <circle
          cx="28"
          cy="28"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          className="transition-all duration-500 ease-out"
        />
      </svg>
      <div
        dir="ltr"
        className="absolute inset-0 flex flex-col items-center justify-center tabular-nums"
      >
        <span className="text-[15px] font-semibold leading-none text-ink">
          {score}
        </span>
        <span className="mt-0.5 text-[10px] leading-none text-ink-muted">
          /100
        </span>
      </div>
    </div>
  );
}

function RouteScanSkeleton() {
  return (
    <div className="animate-pulse space-y-3 p-4">
      <div className="triq-card p-3.5">
        <div className="flex items-center gap-3">
          <div className="h-16 w-16 rounded-full bg-white/[0.06]" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-28 rounded bg-white/[0.07]" />
            <div className="h-3 w-full rounded bg-white/[0.05]" />
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="h-12 rounded-xl bg-white/[0.05]" />
          <div className="h-12 rounded-xl bg-white/[0.05]" />
          <div className="h-12 rounded-xl bg-white/[0.05]" />
        </div>
      </div>
      <div className="space-y-2">
        <div className="h-16 rounded-2xl bg-white/[0.04]" />
        <div className="h-16 rounded-2xl bg-white/[0.04]" />
        <div className="h-16 rounded-2xl bg-white/[0.04]" />
      </div>
    </div>
  );
}

interface RouteXRayPanelProps {
  t: Translations;
  language: Language;
  activeTab: PanelTab;
  onChangeTab: (tab: PanelTab) => void;
  desktopCollapsed: boolean;
  onToggleDesktopCollapsed: () => void;
  mobileExpanded: boolean;
  onSetMobileExpanded: (expanded: boolean) => void;
  originInput: string;
  destinationInput: string;
  originPlace: GeocodedPlace | null;
  destinationPlace: GeocodedPlace | null;
  onOriginInputChange: (val: string) => void;
  onDestinationInputChange: (val: string) => void;
  onSelectOrigin: (place: GeocodedPlace) => void;
  onSelectDestination: (place: GeocodedPlace) => void;
  onSwapPlaces: () => void;
  onSelectPreset: (preset: RoutePreset) => void;
  onScanRoute: () => void;
  loadingRoute: boolean;
  routes: RouteOption[];
  selectedRouteIndex: number;
  onSelectRouteIndex: (idx: number) => void;
  xrayResult: RouteXRayResult | null;
  selectedHazardId: string | null;
  onFocusHazard: (hazard: DetectedHazard) => void;
  nowMs: number;
  liveReports: LiveReport[];
  onSelectLiveReport: (report: LiveReport) => void;
  onVoteReport: (id: string, action: "confirm" | "gone") => Promise<void>;
  onParseDarija: (text: string) => Promise<void>;
  onParseVoice: (audioBlob: Blob) => Promise<void>;
  parsingDarija: boolean;
  parsingVoice: boolean;
  darijaPreview: DarijaPreviewState | null;
  onConfirmDarijaPreview: () => Promise<void>;
  onDismissDarijaPreview: () => void;
  isPickingLocation: boolean;
  onStartPickLocation: () => void;
  onCancelPickLocation: () => void;
  onUseGpsForReport: () => void;
  vehicleClass: VehicleClass;
  onChangeVehicleClass: (vehicleClass: VehicleClass) => void;
  tollEstimate: RouteTollEstimate | null;
  weatherSummary?: RouteWeatherSummary | null;
  loadingWeather?: boolean;
  offlineRoutes: OfflineSavedRoute[];
  isCurrentRouteSavedOffline: boolean;
  onSaveOfflineRoute: () => void;
  onLoadOfflineRoute: (saved: OfflineSavedRoute) => void;
  onDeleteOfflineRoute: (id: string) => void;
  dataMode: DataMode;
  onToggleDataMode: () => void;
  onResetDemo: () => void;
  onOpenInfo: () => void;
}

export function RouteXRayPanel({
  t,
  language,
  activeTab,
  onChangeTab,
  desktopCollapsed,
  onToggleDesktopCollapsed,
  mobileExpanded,
  onSetMobileExpanded,
  originInput,
  destinationInput,
  originPlace,
  destinationPlace,
  onOriginInputChange,
  onDestinationInputChange,
  onSelectOrigin,
  onSelectDestination,
  onSwapPlaces,
  onSelectPreset,
  onScanRoute,
  loadingRoute,
  routes,
  selectedRouteIndex,
  onSelectRouteIndex,
  xrayResult,
  selectedHazardId,
  onFocusHazard,
  nowMs,
  liveReports,
  onSelectLiveReport,
  onVoteReport,
  onParseDarija,
  onParseVoice,
  parsingDarija,
  parsingVoice,
  darijaPreview,
  onConfirmDarijaPreview,
  onDismissDarijaPreview,
  isPickingLocation,
  onStartPickLocation,
  onCancelPickLocation,
  onUseGpsForReport,
  vehicleClass,
  onChangeVehicleClass,
  tollEstimate,
  weatherSummary = null,
  loadingWeather = false,
  offlineRoutes,
  isCurrentRouteSavedOffline,
  onSaveOfflineRoute,
  onLoadOfflineRoute,
  onDeleteOfflineRoute,
  dataMode,
  onToggleDataMode,
  onResetDemo,
  onOpenInfo,
}: RouteXRayPanelProps) {
  const touchStartYRef = useRef<number | null>(null);
  const [dragDeltaY, setDragDeltaY] = useState(0);

  function handleHandleTouchStart(e: React.TouchEvent) {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
    setDragDeltaY(0);
  }

  function handleHandleTouchMove(e: React.TouchEvent) {
    if (touchStartYRef.current === null) return;
    const currentY = e.touches[0]?.clientY ?? touchStartYRef.current;
    const delta = currentY - touchStartYRef.current;
    setDragDeltaY(Math.max(-90, Math.min(90, delta)));
  }

  function handleHandleTouchEnd() {
    if (touchStartYRef.current !== null) {
      if (dragDeltaY < -40) {
        onSetMobileExpanded(true);
      } else if (dragDeltaY > 40) {
        onSetMobileExpanded(false);
      }
    }
    touchStartYRef.current = null;
    setDragDeltaY(0);
  }

  const riskBadgeClass =
    xrayResult?.riskLevel === "clear"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
      : xrayResult?.riskLevel === "caution"
        ? "border-amber-500/30 bg-amber-500/10 text-amber-400"
        : "border-red-500/35 bg-red-500/15 text-red-400";

  // Desktop collapsed pill
  if (desktopCollapsed) {
    return (
      <>
        <div className="triq-glass pointer-events-auto fixed start-4 top-4 z-[850] hidden items-center gap-2 rounded-2xl px-3.5 py-2.5 md:flex">
          <button
            type="button"
            onClick={onToggleDesktopCollapsed}
            title={t.panelExpand}
            className="triq-focus flex items-center gap-2.5 rounded-lg text-start"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-elevated text-accent-ink">
              <Radar className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <span className="text-[13px] font-semibold tracking-tight text-ink">
              {t.appName}
            </span>
            {xrayResult && (
              <span className="tabular-nums rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
                {xrayResult.totalDistanceKm} km
              </span>
            )}
            <PanelLeftOpen
              className="h-4 w-4 text-ink-muted"
              strokeWidth={1.75}
            />
          </button>
        </div>
      </>
    );
  }

  return (
    <aside
      style={
        dragDeltaY !== 0
          ? { transform: `translateY(${dragDeltaY * 0.35}px)` }
          : undefined
      }
      className={`triq-glass pointer-events-auto fixed z-[850] flex flex-col transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]
        bottom-0 inset-x-0 rounded-t-[22px] md:bottom-auto md:inset-x-auto md:start-4 md:top-4 md:w-[372px] md:max-h-[calc(100dvh-32px)] md:rounded-2xl
        ${mobileExpanded ? "h-[82dvh] md:h-[calc(100dvh-32px)]" : "h-[144px] md:h-[calc(100dvh-32px)]"}`}
    >
      {/* Mobile Bottom Sheet Grabber + Summary Bar */}
      <div
        onTouchStart={handleHandleTouchStart}
        onTouchMove={handleHandleTouchMove}
        onTouchEnd={handleHandleTouchEnd}
        className="flex shrink-0 flex-col border-b border-white/[0.06] md:hidden"
      >
        <button
          type="button"
          onClick={() => onSetMobileExpanded(!mobileExpanded)}
          className="triq-focus flex min-h-11 w-full flex-col items-center gap-1.5 px-4 pb-2.5 pt-2"
        >
          <span className="h-1 w-10 rounded-full bg-white/20" />
          <div className="flex w-full items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Radar
                className="h-4 w-4 shrink-0 text-accent-ink"
                strokeWidth={1.75}
              />
              <span className="truncate text-[13px] font-semibold text-ink">
                {originPlace && destinationPlace
                  ? `${originPlace.shortName} - ${destinationPlace.shortName}`
                  : t.appName}
              </span>
              {xrayResult && (
                <span
                  dir="ltr"
                  className="tabular-nums shrink-0 rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11px] font-medium text-ink-secondary"
                >
                  {xrayResult.totalDistanceKm} km
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-ink-muted">
              <span>{mobileExpanded ? t.sheetCollapse : t.sheetExpand}</span>
              {mobileExpanded ? (
                <ChevronDown className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <ChevronUp className="h-4 w-4" strokeWidth={1.75} />
              )}
            </div>
          </div>
        </button>

        {/* Compact mobile quick-presets when collapsed */}
        {!mobileExpanded && (
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-3 pb-3">
            {ROUTE_PRESETS.slice(0, 4).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onSelectPreset(preset);
                  onChangeTab("xray");
                }}
                className="triq-focus shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-ink-secondary transition hover:border-white/20 hover:bg-white/[0.07] hover:text-ink"
              >
                {language === "dar" ? preset.labelDar : preset.labelFr}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Desktop Panel Header */}
      <div className="hidden shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3.5 md:flex">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-elevated text-accent-ink">
            <Radar className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-semibold leading-tight tracking-tight text-ink">
              {t.appName}
            </div>
            <div className="mt-0.5 truncate text-[11px] leading-tight text-ink-muted">
              {t.tagline}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenInfo}
            title={t.infoTitle}
            aria-label={t.infoTitle}
            className="triq-focus rounded-lg p-2 text-ink-muted transition hover:bg-white/[0.06] hover:text-ink"
          >
            <Info className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={onToggleDesktopCollapsed}
            title={t.panelCollapse}
            aria-label={t.panelCollapse}
            className="triq-focus rounded-lg p-2 text-ink-muted transition hover:bg-white/[0.06] hover:text-ink"
          >
            <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Unified Segmented Tabs */}
      <div
        className={`${
          mobileExpanded ? "block" : "hidden md:block"
        } shrink-0 border-b border-white/[0.06] px-4 py-3`}
      >
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-[#0b0d10]/70 p-1">
          {(
            [
              { id: "xray" as const, label: t.tabXray },
              {
                id: "live" as const,
                label: t.tabLive,
                count: liveReports.length,
              },
              { id: "report" as const, label: t.tabReport },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`triq-focus flex min-h-8 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium transition ${
                  active
                    ? "bg-elevated text-ink shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
                    : "text-ink-muted hover:text-ink-secondary"
                }`}
              >
                <span className="truncate">{tab.label}</span>
                {"count" in tab && (
                  <span
                    className={`tabular-nums rounded-md px-1.5 py-px text-[10px] font-semibold ${
                      active
                        ? "bg-white/10 text-ink"
                        : "bg-white/[0.04] text-ink-muted"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Body */}
      <div
        className={`${
          mobileExpanded ? "flex" : "hidden md:flex"
        } min-h-0 flex-1 flex-col overflow-hidden`}
      >
        {/* TAB 1: ROUTE X-RAY */}
        {activeTab === "xray" && (
          <div className="triq-scroll flex-1 overflow-y-auto">
            <div className="space-y-3 border-b border-white/[0.06] p-4">
              <div className="relative flex flex-col gap-2">
                <PlaceAutocompleteInput
                  value={originInput}
                  placeholder={t.originPlaceholder}
                  selectedPlace={originPlace}
                  onChangeText={onOriginInputChange}
                  onSelectPlace={onSelectOrigin}
                  dotClassName="bg-ink-secondary"
                />
                <PlaceAutocompleteInput
                  value={destinationInput}
                  placeholder={t.destinationPlaceholder}
                  selectedPlace={destinationPlace}
                  onChangeText={onDestinationInputChange}
                  onSelectPlace={onSelectDestination}
                  dotClassName="bg-accent"
                />
                <button
                  type="button"
                  onClick={onSwapPlaces}
                  title={t.swapRoute}
                  aria-label={t.swapRoute}
                  className="triq-control triq-focus absolute end-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-ink-secondary"
                >
                  <ArrowUpDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>

              <button
                type="button"
                disabled={!originPlace || !destinationPlace || loadingRoute}
                onClick={onScanRoute}
                className="triq-btn-primary triq-focus flex h-10 w-full items-center justify-center gap-2 rounded-xl px-3 text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-45"
              >
                {loadingRoute ? (
                  <>
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      strokeWidth={1.75}
                    />
                    <span>{t.scanning}</span>
                  </>
                ) : (
                  <>
                    <Navigation className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{t.scanRoute}</span>
                  </>
                )}
              </button>

              <div>
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                  {t.presetsLabel}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ROUTE_PRESETS.map((preset) => {
                    const isActive =
                      originPlace?.id === preset.from.id &&
                      destinationPlace?.id === preset.to.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectPreset(preset)}
                        className={`triq-focus rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                          isActive
                            ? "border-accent/40 bg-accent-soft text-accent-ink"
                            : "border-white/[0.08] bg-white/[0.03] text-ink-secondary hover:border-white/20 hover:bg-white/[0.06] hover:text-ink"
                        }`}
                      >
                        {language === "dar" ? preset.labelDar : preset.labelFr}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-[#0b0d10]/70 p-1 text-[11px] font-medium">
                {(["car", "moto", "truck"] as const).map((vc) => (
                  <button
                    key={vc}
                    type="button"
                    onClick={() => onChangeVehicleClass(vc)}
                    className={`triq-focus rounded-lg px-2 py-1.5 transition ${
                      vehicleClass === vc
                        ? "bg-elevated text-ink shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
                        : "text-ink-muted hover:text-ink-secondary"
                    }`}
                  >
                    {t.vehicleClasses[vc]}
                  </button>
                ))}
              </div>

              {offlineRoutes.length > 0 && (
                <div>
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                    {t.offlineSavedSection}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {offlineRoutes.map((saved) => (
                      <div
                        key={saved.id}
                        className="inline-flex items-center overflow-hidden rounded-lg border border-white/10 bg-white/[0.04] text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() => onLoadOfflineRoute(saved)}
                          className="triq-focus inline-flex items-center gap-1.5 px-2.5 py-1.5 text-ink-secondary transition hover:bg-white/[0.06] hover:text-ink"
                        >
                          <BookmarkCheck
                            className="h-3.5 w-3.5 text-accent-ink"
                            strokeWidth={1.75}
                          />
                          <span>
                            {language === "dar"
                              ? saved.labelDar
                              : saved.labelFr}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={t.cancelBtn}
                          onClick={() => onDeleteOfflineRoute(saved.id)}
                          className="triq-focus self-stretch border-s border-white/[0.08] px-2 text-ink-muted transition hover:bg-red-500/15 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {routes.length > 1 && (
                <div className="flex items-center gap-1.5 pt-0.5">
                  {routes.map((route, idx) => (
                    <button
                      key={route.id}
                      type="button"
                      onClick={() => onSelectRouteIndex(idx)}
                      className={`triq-focus flex-1 rounded-xl border px-3 py-2 text-start transition ${
                        idx === selectedRouteIndex
                          ? "border-accent/40 bg-accent-soft text-ink"
                          : "triq-card text-ink-secondary hover:border-white/15 hover:text-ink"
                      }`}
                    >
                      <div className="text-[11px] font-semibold">
                        {idx === 0 ? t.primaryRoute : `${t.altRoute} ${idx}`}
                      </div>
                      <div
                        dir="ltr"
                        className="tabular-nums text-[10px] text-ink-muted"
                      >
                        {(route.distanceMeters / 1000).toFixed(1)} km ·{" "}
                        {formatDurationMinutes(
                          Math.round(route.durationSeconds / 60),
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {loadingRoute ? (
              <RouteScanSkeleton />
            ) : !xrayResult ? (
              <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-elevated text-ink-muted">
                  <Radar className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <h2 className="text-[14px] font-semibold text-ink">
                  {t.noRouteSelectedTitle}
                </h2>
                <p className="mt-1.5 max-w-[260px] text-[12px] leading-relaxed text-ink-secondary">
                  {t.noRouteSelectedHint}
                </p>
              </div>
            ) : (
              <>
                <div className="border-b border-white/[0.06] bg-white/[0.015] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <RiskRing
                      score={xrayResult.riskScore}
                      riskLevel={xrayResult.riskLevel}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-semibold tracking-wide ${riskBadgeClass}`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          <span>{t.riskBadges[xrayResult.riskLevel]}</span>
                        </span>
                        <span
                          dir="ltr"
                          className="tabular-nums text-[11px] font-medium text-ink-secondary"
                        >
                          {xrayResult.totalDistanceKm} km ·{" "}
                          {formatDurationMinutes(xrayResult.durationMinutes)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-ink-secondary">
                        {t.riskDescriptions[xrayResult.riskLevel]}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl border border-white/[0.07] bg-[#0b0d10]/55 px-2 py-2">
                      <div className="tabular-nums text-[15px] font-semibold text-ink">
                        {xrayResult.counts.fixedRadars}
                      </div>
                      <div className="mt-0.5 text-[10px] text-ink-muted">
                        {t.fixedCountLabel}
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/[0.07] bg-[#0b0d10]/55 px-2 py-2">
                      <div
                        className={`tabular-nums text-[15px] font-semibold ${
                          xrayResult.counts.liveReports > 0
                            ? "text-red-300"
                            : "text-ink"
                        }`}
                      >
                        {xrayResult.counts.liveReports}
                      </div>
                      <div className="mt-0.5 text-[10px] text-ink-muted">
                        {t.liveCountLabel}
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/[0.07] bg-[#0b0d10]/55 px-2 py-2">
                      <div
                        className={`tabular-nums text-[15px] font-semibold ${
                          xrayResult.counts.ambushZones > 0
                            ? "text-amber-300"
                            : "text-ink"
                        }`}
                      >
                        {xrayResult.counts.ambushZones}
                      </div>
                      <div className="mt-0.5 text-[10px] text-ink-muted">
                        {t.ambushCountLabel}
                      </div>
                    </div>
                  </div>

                  {/* Route Weather & Hazard Pills (Open-Meteo) */}
                  {(loadingWeather ||
                    (weatherSummary && weatherSummary.status === "ok")) && (
                    <div className="mt-2.5 space-y-1.5">
                      {loadingWeather && !weatherSummary ? (
                        <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-[#0b0d10]/55 px-3 py-2 text-[11px] text-ink-secondary">
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin text-ink-muted"
                            strokeWidth={1.75}
                          />
                          <span>{t.weatherSectionLabel}...</span>
                        </div>
                      ) : (
                        weatherSummary &&
                        weatherSummary.status === "ok" &&
                        weatherSummary.samples.length > 0 &&
                        (() => {
                          const hasFog =
                            weatherSummary.hazards.includes("fog") ||
                            weatherSummary.overallHazard === "fog";
                          const hasRain =
                            weatherSummary.hazards.includes("heavy_rain") ||
                            weatherSummary.overallHazard === "heavy_rain";
                          const hasWind =
                            weatherSummary.hazards.includes("crosswind") ||
                            weatherSummary.overallHazard === "crosswind";
                          const hasAnyHazard = hasFog || hasRain || hasWind;
                          const tempText =
                            weatherSummary.minTempC === weatherSummary.maxTempC
                              ? `${weatherSummary.minTempC}°C`
                              : `${weatherSummary.minTempC}–${weatherSummary.maxTempC}°C`;
                          const primaryLabel = hasFog
                            ? t.weatherFog
                            : hasRain
                              ? t.weatherRain
                              : hasWind
                                ? t.weatherWind
                                : t.weatherClear;

                          return (
                            <>
                              <div
                                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                                  hasAnyHazard
                                    ? "border-amber-500/30 bg-amber-500/[0.07] text-amber-200"
                                    : "border-white/[0.07] bg-[#0b0d10]/55 text-ink-secondary"
                                }`}
                              >
                                <span className="flex items-center gap-1.5 font-medium">
                                  {hasFog ? (
                                    <CloudFog
                                      className="h-3.5 w-3.5 shrink-0 text-amber-400"
                                      strokeWidth={1.75}
                                    />
                                  ) : hasRain ? (
                                    <CloudRain
                                      className="h-3.5 w-3.5 shrink-0 text-amber-400"
                                      strokeWidth={1.75}
                                    />
                                  ) : hasWind ? (
                                    <Wind
                                      className="h-3.5 w-3.5 shrink-0 text-amber-400"
                                      strokeWidth={1.75}
                                    />
                                  ) : (
                                    <Sun
                                      className="h-3.5 w-3.5 shrink-0 text-ink-secondary"
                                      strokeWidth={1.75}
                                    />
                                  )}
                                  <span>{primaryLabel}</span>
                                </span>
                                <span
                                  dir="ltr"
                                  className="tabular-nums text-[10px] text-ink-muted"
                                >
                                  {tempText} · {weatherSummary.maxWindKmh} km/h
                                </span>
                              </div>

                              {hasAnyHazard && (
                                <div className="flex flex-wrap gap-1.5">
                                  {weatherSummary.samples.map((sample, idx) => {
                                    if (sample.hazard === "clear") {
                                      return null;
                                    }
                                    const pct =
                                      weatherSummary.samples.length <= 1
                                        ? 0
                                        : Math.round(
                                            (idx /
                                              (weatherSummary.samples.length -
                                                1)) *
                                              100,
                                          );
                                    const segmentLabel =
                                      sample.hazard === "fog"
                                        ? t.weatherFog
                                        : sample.hazard === "heavy_rain"
                                          ? t.weatherRain
                                          : t.weatherWind;
                                    return (
                                      <span
                                        key={`${idx}-${sample.lat}-${sample.lng}`}
                                        className="inline-flex items-center gap-1 rounded-md border border-amber-500/25 bg-amber-500/[0.06] px-2 py-0.5 text-[10px] text-amber-300"
                                      >
                                        {sample.hazard === "fog" ? (
                                          <CloudFog
                                            className="h-2.5 w-2.5 shrink-0"
                                            strokeWidth={1.75}
                                          />
                                        ) : sample.hazard === "heavy_rain" ? (
                                          <CloudRain
                                            className="h-2.5 w-2.5 shrink-0"
                                            strokeWidth={1.75}
                                          />
                                        ) : (
                                          <Wind
                                            className="h-2.5 w-2.5 shrink-0"
                                            strokeWidth={1.75}
                                          />
                                        )}
                                        <span className="tabular-nums font-medium">
                                          {pct}%
                                        </span>
                                        <span>· {segmentLabel}</span>
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                            </>
                          );
                        })()
                      )}
                    </div>
                  )}

                  {/* ADM Toll Estimate & Save Route Offline Row */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    {tollEstimate ? (
                      <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0b0d10]/55 px-2.5 py-1.5 text-[11px]">
                        <span className="text-ink-muted">
                          {t.tollEstimateLabel}:
                        </span>
                        <span
                          dir="ltr"
                          className="tabular-nums font-semibold text-ink"
                        >
                          {tollEstimate.selectedClassDh} DH (
                          {tollEstimate.selectedClassLabel})
                        </span>
                        <span
                          dir="ltr"
                          className="tabular-nums text-[10px] text-ink-muted"
                        >
                          · Cl.1 {tollEstimate.totalClass1Dh} / Cl.2{" "}
                          {tollEstimate.totalClass2Dh} / Cl.3{" "}
                          {tollEstimate.totalClass3Dh}
                        </span>
                      </div>
                    ) : (
                      <span />
                    )}

                    <button
                      type="button"
                      onClick={onSaveOfflineRoute}
                      className={`triq-focus inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                        isCurrentRouteSavedOffline
                          ? "border-accent/35 bg-accent-soft text-accent-ink"
                          : "border-white/10 bg-white/[0.04] text-ink-secondary hover:border-white/20 hover:bg-white/[0.07] hover:text-ink"
                      }`}
                    >
                      {isCurrentRouteSavedOffline ? (
                        <BookmarkCheck className="h-3 w-3" strokeWidth={1.75} />
                      ) : (
                        <Download className="h-3 w-3" strokeWidth={1.75} />
                      )}
                      <span>
                        {isCurrentRouteSavedOffline
                          ? t.savedOfflineBtn
                          : t.saveOfflineBtn}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                      {t.timelineTitle}
                    </span>
                    <span className="tabular-nums text-[11px] text-ink-muted">
                      {xrayResult.hazards.length} pts
                    </span>
                  </div>

                  {xrayResult.hazards.length === 0 ? (
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-4 text-center">
                      <p className="text-[12px] font-medium text-emerald-400">
                        {t.timelineEmptyTitle}
                      </p>
                      <p className="mt-1 text-[11px] text-ink-secondary">
                        {t.timelineEmptyHint}
                      </p>
                    </div>
                  ) : (
                    <div className="relative space-y-2 ps-4 before:absolute before:bottom-2 before:start-[7px] before:top-2 before:w-px before:bg-white/[0.08]">
                      {xrayResult.hazards.map((hazard) => {
                        const classes = getHazardClasses(hazard);
                        const isSelected = selectedHazardId === hazard.id;
                        return (
                          <button
                            key={hazard.id}
                            type="button"
                            onClick={() => onFocusHazard(hazard)}
                            className={`relative flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-start transition ${
                              isSelected
                                ? "border-accent/45 bg-accent-soft"
                                : "border-white/[0.07] bg-white/[0.03] hover:border-white/15 hover:bg-white/[0.06]"
                            }`}
                          >
                            <span
                              className={`absolute -start-[14px] top-4 h-2 w-2 rounded-full ${classes.railDot}`}
                            />

                            <div
                              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${classes.iconBox}`}
                            >
                              <TimelineHazardIcon hazard={hazard} />
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span className="font-mono tabular-nums text-[11px] font-medium text-accent-ink">
                                  {t.kmPrefix} {hazard.kmMarker.toFixed(1)}
                                </span>
                                <div className="flex items-center gap-1">
                                  {(() => {
                                    const adjustedLimit =
                                      adjustSpeedLimitForVehicle(
                                        hazard.speedLimit,
                                        vehicleClass,
                                      );
                                    return (
                                      typeof adjustedLimit === "number" && (
                                        <span
                                          dir="ltr"
                                          className="tabular-nums rounded border border-white/10 bg-elevated px-1.5 py-0.5 text-[10px] font-semibold text-ink-secondary"
                                        >
                                          {adjustedLimit} km/h
                                        </span>
                                      )
                                    );
                                  })()}
                                  {hazard.kind === "live_report" &&
                                    hazard.expiresAt && (
                                      <span className="tabular-nums rounded border border-white/10 bg-canvas px-1.5 py-0.5 text-[10px] text-ink-secondary">
                                        {formatCountdown(
                                          hazard.expiresAt,
                                          nowMs,
                                        )}
                                      </span>
                                    )}
                                  {hazard.kind === "ambush_zone" &&
                                    typeof hazard.ambushProbability ===
                                      "number" && (
                                      <span
                                        className={`tabular-nums rounded border px-1.5 py-0.5 text-[10px] font-medium ${classes.badge}`}
                                      >
                                        {hazard.ambushProbability}%
                                      </span>
                                    )}
                                </div>
                              </div>

                              <div className="mt-0.5 flex items-center gap-1.5">
                                <span className="truncate text-[12px] font-medium text-ink">
                                  {hazard.title}
                                </span>
                                {hazard.source === "telegram" && (
                                  <span className="shrink-0 rounded border border-white/10 bg-elevated px-1.5 py-0.5 text-[9px] text-ink-secondary">
                                    {t.viaTelegramTag}
                                  </span>
                                )}
                                {hazard.source === "waze_live" && (
                                  <span className="shrink-0 rounded border border-sky-500/35 bg-sky-500/15 px-1.5 py-0.5 text-[9px] text-sky-300">
                                    {t.viaWazeTag}
                                  </span>
                                )}
                              </div>

                              <div className="mt-0.5 line-clamp-2 text-[11px] text-ink-secondary">
                                {hazard.subtitle}
                              </div>

                              <div className="mt-1.5 flex items-center justify-between text-[10px] text-ink-muted">
                                <span className="tabular-nums">
                                  ±{hazard.distanceFromRouteMeters}m (
                                  {t.bufferTag})
                                </span>
                                {hazard.kind === "fixed_radar" &&
                                  (() => {
                                    const status =
                                      hazard.fixedRadar?.verificationStatus ??
                                      (hazard.fixedRadar?.source === "osm"
                                        ? "osm_verified"
                                        : hazard.fixedRadar?.source === "lufop"
                                          ? "lufop_verified"
                                          : "community_estimate");
                                    const badgeClass =
                                      status === "osm_verified"
                                        ? "border-accent/35 bg-accent-soft text-accent-ink"
                                        : status === "lufop_verified"
                                          ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-300"
                                          : "border-white/10 bg-canvas text-ink-secondary";
                                    return (
                                      <span
                                        className={`font-mono rounded border px-1.5 py-0.5 text-[9px] ${badgeClass}`}
                                      >
                                        {status}
                                      </span>
                                    );
                                  })()}
                                {hazard.kind === "live_report" && (
                                  <span className="inline-flex items-center gap-1 tabular-nums text-ink-secondary">
                                    <ThumbsUp
                                      className="h-2.5 w-2.5 text-emerald-400"
                                      strokeWidth={1.75}
                                    />
                                    {hazard.confirmations ?? 1}
                                  </span>
                                )}
                                {hazard.kind === "ambush_zone" &&
                                  hazard.peakWindow && (
                                    <span className="tabular-nums text-amber-400/90">
                                      {hazard.peakWindow}
                                    </span>
                                  )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: LIVE ALERTS */}
        {activeTab === "live" && (
          <div className="triq-scroll flex-1 overflow-y-auto p-3.5">
            <LiveAlertsList
              reports={liveReports}
              t={t}
              language={language}
              nowMs={nowMs}
              onSelectReport={onSelectLiveReport}
              onVoteReport={onVoteReport}
              onSwitchToReportTab={() => onChangeTab("report")}
            />
          </div>
        )}

        {/* TAB 3: REPORT */}
        {activeTab === "report" && (
          <div className="triq-scroll flex-1 space-y-4 overflow-y-auto p-3.5">
            <DarijaQuickReportBox
              t={t}
              language={language}
              onParseDarija={onParseDarija}
              onParseVoice={onParseVoice}
              parsingDarija={parsingDarija}
              parsingVoice={parsingVoice}
              darijaPreview={darijaPreview}
              onConfirmDarijaPreview={onConfirmDarijaPreview}
              onDismissDarijaPreview={onDismissDarijaPreview}
            />

            <div className="space-y-2.5 border-t border-white/[0.06] pt-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                {t.mapDropSectionTitle}
              </div>
              <div className="grid grid-cols-1 gap-2">
                {isPickingLocation ? (
                  <button
                    type="button"
                    onClick={onCancelPickLocation}
                    className="flex h-9 items-center justify-center gap-2 rounded-xl border border-red-500/40 bg-red-500/15 px-3 text-[12px] font-medium text-red-300 transition hover:bg-red-500/20"
                  >
                    <span>{t.cancelBtn}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onStartPickLocation}
                    className="flex h-9 items-center justify-center gap-2 rounded-xl border border-white/10 bg-elevated px-3 text-[12px] font-medium text-ink transition hover:border-white/20 hover:bg-white/[0.06]"
                  >
                    <Crosshair className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{t.pickOnMapBtn}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onUseGpsForReport}
                  className="flex h-9 items-center justify-center gap-2 rounded-xl border border-white/10 bg-elevated px-3 text-[12px] font-medium text-ink-secondary transition hover:border-white/20 hover:bg-white/[0.06] hover:text-ink"
                >
                  <LocateFixed className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{t.useMyGpsBtn}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Quiet Footer: Demo / Direct Segmented Control & Info */}
      <div
        className={`${
          mobileExpanded ? "flex" : "hidden md:flex"
        } shrink-0 items-center justify-between gap-2 border-t border-white/[0.06] px-3.5 py-2`}
      >
        <div className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#0b0d10]/60 p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => {
              if (dataMode !== "demo") onToggleDataMode();
            }}
            className={`triq-focus rounded-md px-2 py-1 font-medium transition ${
              dataMode === "demo"
                ? "bg-elevated text-ink shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            {t.demoModeLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              if (dataMode !== "live") onToggleDataMode();
            }}
            className={`triq-focus rounded-md px-2 py-1 font-medium transition ${
              dataMode === "live"
                ? "bg-elevated text-ink shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            {t.liveOnlyLabel}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {dataMode === "demo" && (
            <button
              type="button"
              onClick={onResetDemo}
              title={t.resetDemoBtn}
              className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-elevated px-2 py-1 text-[11px] text-ink-secondary transition hover:border-white/15 hover:text-ink"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              <span>{t.resetDemoBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenInfo}
            aria-label={t.infoTitle}
            className="rounded-md p-1.5 text-ink-muted transition hover:bg-white/[0.06] hover:text-ink md:hidden"
          >
            <Info className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </aside>
  );
}
