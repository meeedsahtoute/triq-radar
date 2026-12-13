"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  Camera,
  CarFront,
  ChevronDown,
  ChevronUp,
  Compass,
  Flame,
  Loader2,
  MapPin,
  Navigation,
  Radar,
  Route as RouteIcon,
  Shield,
  ThumbsUp,
} from "lucide-react";
import { findLocalMoroccoPlaces, ROUTE_PRESETS } from "@/data/moroccoPlaces";
import { formatCountdown, formatDurationMinutes } from "@/lib/format";
import type { Translations } from "@/lib/i18n";
import type {
  DetectedHazard,
  GeocodedPlace,
  Language,
  RouteOption,
  RoutePreset,
  RouteXRayResult,
} from "@/types/triq";

interface PlaceInputProps {
  value: string;
  placeholder: string;
  selectedPlace: GeocodedPlace | null;
  onChangeText: (val: string) => void;
  onSelectPlace: (place: GeocodedPlace) => void;
  dotColor: string;
}

function PlaceAutocompleteInput({
  value,
  placeholder,
  selectedPlace,
  onChangeText,
  onSelectPlace,
  dotColor,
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
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/45 px-3 py-2 focus-within:border-cyan-400/50 transition">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotColor}`} />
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
          className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
        />
        {loading ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-cyan-400" />
        ) : selectedPlace ? (
          <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
        ) : null}
      </div>

      {open && displaySuggestions.length > 0 && (
        <ul className="tactical-scroll absolute left-0 right-0 top-full z-[950] mt-1.5 max-h-52 overflow-y-auto rounded-xl border border-white/15 bg-[#0C111D]/98 p-1 shadow-2xl backdrop-blur-xl">
          {displaySuggestions.map((place) => (
            <li key={place.id}>
              <button
                type="button"
                onClick={() => {
                  onSelectPlace(place);
                  setOpen(false);
                }}
                className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-white/10 transition"
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-100">
                    {place.shortName}
                  </div>
                  <div className="truncate text-[10px] text-slate-400">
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

interface RouteXRayPanelProps {
  t: Translations;
  language: Language;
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
  mobileExpanded: boolean;
  onToggleMobileExpanded: () => void;
}

function getHazardStyle(hazard: DetectedHazard) {
  if (hazard.kind === "fixed_radar") {
    return {
      icon: Camera,
      ring: "border-indigo-400/50 bg-indigo-500/20 text-indigo-300",
      badge: "bg-indigo-500/20 text-indigo-200 border-indigo-400/30",
    };
  }
  if (hazard.kind === "ambush_zone") {
    return {
      icon: Flame,
      ring: "border-amber-400/50 bg-amber-500/20 text-amber-300",
      badge: "bg-amber-500/20 text-amber-200 border-amber-400/30",
    };
  }
  switch (hazard.reportType) {
    case "mobile_radar":
      return {
        icon: Radar,
        ring: "border-red-400/60 bg-red-500/20 text-red-300",
        badge: "bg-red-500/20 text-red-200 border-red-400/40",
      };
    case "checkpoint":
      return {
        icon: Shield,
        ring: "border-amber-400/60 bg-amber-500/20 text-amber-300",
        badge: "bg-amber-500/20 text-amber-200 border-amber-400/40",
      };
    case "traffic":
      return {
        icon: CarFront,
        ring: "border-orange-400/60 bg-orange-500/20 text-orange-300",
        badge: "bg-orange-500/20 text-orange-200 border-orange-400/40",
      };
    default:
      return {
        icon: AlertTriangle,
        ring: "border-yellow-400/60 bg-yellow-500/20 text-yellow-300",
        badge: "bg-yellow-500/20 text-yellow-200 border-yellow-400/40",
      };
  }
}

function RiskGauge({
  score,
  riskLevel,
}: {
  score: number;
  riskLevel: RouteXRayResult["riskLevel"];
}) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (score / 100) * circumference;

  const strokeColor =
    riskLevel === "clear"
      ? "#10b981"
      : riskLevel === "caution"
        ? "#f59e0b"
        : "#ef4444";

  return (
    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
      <svg className="h-16 w-16 -rotate-90" viewBox="0 0 64 64">
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="5"
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-sm font-bold text-white">{score}</span>
        <span className="font-mono text-[9px] text-slate-400">/100</span>
      </div>
    </div>
  );
}

export function RouteXRayPanel({
  t,
  language,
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
  mobileExpanded,
  onToggleMobileExpanded,
}: RouteXRayPanelProps) {
  const activeRoute = routes[selectedRouteIndex];

  const riskBadgeClass =
    xrayResult?.riskLevel === "clear"
      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
      : xrayResult?.riskLevel === "caution"
        ? "border-amber-400/40 bg-amber-500/15 text-amber-300"
        : "border-red-500/55 bg-red-500/20 text-red-200 animate-pulse";

  return (
    <aside
      className={`pointer-events-auto fixed z-[850] flex flex-col border border-white/10 bg-[#0B0F19]/88 backdrop-blur-xl shadow-2xl transition-all duration-300
        bottom-0 left-0 right-0 rounded-t-3xl lg:bottom-4 lg:left-3.5 lg:right-auto lg:top-[76px] lg:w-[395px] lg:rounded-2xl
        ${mobileExpanded ? "h-[78vh] lg:h-auto" : "h-[124px] lg:h-auto"}`}
    >
      {/* Mobile Bottom Sheet Handle */}
      <button
        type="button"
        onClick={onToggleMobileExpanded}
        className="flex lg:hidden w-full items-center justify-between px-5 pt-2.5 pb-1.5"
      >
        <div className="flex items-center gap-2">
          <RouteIcon className="h-4 w-4 text-cyan-400" />
          <span className="text-xs font-semibold text-white">
            Route X-Ray
            {xrayResult
              ? ` • ${xrayResult.totalDistanceKm} km • ${xrayResult.riskScore}/100`
              : ""}
          </span>
        </div>
        <div className="flex items-center gap-1 text-[11px] text-cyan-300">
          <span>{mobileExpanded ? t.sheetCollapse : t.sheetExpand}</span>
          {mobileExpanded ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronUp className="h-4 w-4" />
          )}
        </div>
      </button>

      {/* Route Search & Presets */}
      <div className="shrink-0 space-y-2.5 border-b border-white/10 p-3.5">
        <div className="hidden lg:flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-cyan-400" />
            <h1 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Route X-Ray • 200m Buffer
            </h1>
          </div>
          {xrayResult && (
            <span className="font-mono text-[11px] text-cyan-300">
              {xrayResult.totalDistanceKm} km •{" "}
              {formatDurationMinutes(xrayResult.durationMinutes)}
            </span>
          )}
        </div>

        {/* Mobile compact preset strip when collapsed */}
        {!mobileExpanded && (
          <div className="flex lg:hidden gap-1.5 overflow-x-auto pb-1">
            {ROUTE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className="shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-cyan-400/40"
              >
                {language === "dar" ? preset.labelDar : preset.labelFr}
              </button>
            ))}
          </div>
        )}

        <div className={`${mobileExpanded ? "block" : "hidden lg:block"} space-y-2`}>
          <div className="relative flex flex-col gap-1.5">
            <PlaceAutocompleteInput
              value={originInput}
              placeholder={t.originPlaceholder}
              selectedPlace={originPlace}
              onChangeText={onOriginInputChange}
              onSelectPlace={onSelectOrigin}
              dotColor="bg-emerald-400 shadow-[0_0_8px_#10b981]"
            />
            <PlaceAutocompleteInput
              value={destinationInput}
              placeholder={t.destinationPlaceholder}
              selectedPlace={destinationPlace}
              onChangeText={onDestinationInputChange}
              onSelectPlace={onSelectDestination}
              dotColor="bg-cyan-400 shadow-[0_0_8px_#22d3ee]"
            />
            <button
              type="button"
              onClick={onSwapPlaces}
              title={t.swapRoute}
              aria-label={t.swapRoute}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg border border-white/15 bg-[#121827] p-1.5 text-slate-300 hover:border-cyan-400/40 hover:text-white shadow-md transition"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            disabled={!originPlace || !destinationPlace || loadingRoute}
            onClick={onScanRoute}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 hover:brightness-110 disabled:opacity-40 transition"
          >
            {loadingRoute ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{t.scanning}</span>
              </>
            ) : (
              <>
                <Navigation className="h-3.5 w-3.5" />
                <span>{t.scanRoute}</span>
              </>
            )}
          </button>

          {/* One-Click Presets */}
          <div>
            <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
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
                    className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                      isActive
                        ? "border-cyan-400/55 bg-cyan-500/20 text-cyan-200"
                        : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:bg-white/[0.07]"
                    }`}
                  >
                    {language === "dar" ? preset.labelDar : preset.labelFr}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Alternative Routes */}
          {routes.length > 1 && (
            <div className="flex items-center gap-1.5 pt-0.5">
              {routes.map((route, idx) => (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => onSelectRouteIndex(idx)}
                  className={`flex-1 rounded-lg border px-2 py-1.5 text-left text-[11px] transition ${
                    idx === selectedRouteIndex
                      ? "border-cyan-400/55 bg-cyan-500/15 text-white"
                      : "border-white/10 bg-white/[0.02] text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <div className="font-semibold">
                    {idx === 0 ? t.primaryRoute : `${t.altRoute} ${idx}`}
                  </div>
                  <div className="font-mono text-[10px] text-slate-400">
                    {(route.distanceMeters / 1000).toFixed(1)} km •{" "}
                    {formatDurationMinutes(
                      Math.round(route.durationSeconds / 60),
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}

          {activeRoute?.isFallback && (
            <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
              {t.routeFallbackNotice}
            </div>
          )}
        </div>
      </div>

      {/* Verdict & Kilometer Timeline */}
      <div
        className={`${
          mobileExpanded ? "flex" : "hidden lg:flex"
        } min-h-0 flex-1 flex-col overflow-hidden`}
      >
        {!xrayResult ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-400/25 bg-cyan-500/10 text-cyan-300">
              <Radar className="h-6 w-6" />
            </div>
            <h2 className="text-sm font-semibold text-white">
              {t.noRouteSelectedTitle}
            </h2>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-400">
              {t.noRouteSelectedHint}
            </p>
          </div>
        ) : (
          <>
            {/* Risk Score Verdict Card */}
            <div className="shrink-0 border-b border-white/10 bg-white/[0.02] p-3.5">
              <div className="flex items-center gap-3">
                <RiskGauge
                  score={xrayResult.riskScore}
                  riskLevel={xrayResult.riskLevel}
                />
                <div className="min-w-0 flex-1">
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wide ${riskBadgeClass}`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                    <span>{t.riskBadges[xrayResult.riskLevel]}</span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-slate-300">
                    {t.riskDescriptions[xrayResult.riskLevel]}
                  </p>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded-lg border border-white/10 bg-black/30 px-2 py-1.5">
                  <div className="font-mono text-sm font-bold text-indigo-300">
                    {xrayResult.counts.fixedRadars}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {t.fixedCountLabel}
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/30 px-2 py-1.5">
                  <div className="font-mono text-sm font-bold text-red-400">
                    {xrayResult.counts.liveReports}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {t.liveCountLabel}
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/30 px-2 py-1.5">
                  <div className="font-mono text-sm font-bold text-amber-300">
                    {xrayResult.counts.ambushZones}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {t.ambushCountLabel}
                  </div>
                </div>
              </div>
            </div>

            {/* Scrollable Kilometer Timeline */}
            <div className="tactical-scroll flex-1 overflow-y-auto p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t.timelineTitle}
                </span>
                <span className="font-mono text-[10px] text-slate-500">
                  {xrayResult.hazards.length} pts
                </span>
              </div>

              {xrayResult.hazards.length === 0 ? (
                <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-4 text-center">
                  <p className="text-xs font-semibold text-emerald-300">
                    {t.timelineEmptyTitle}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-300">
                    {t.timelineEmptyHint}
                  </p>
                </div>
              ) : (
                <div className="relative space-y-2.5 pl-4 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-white/10">
                  {xrayResult.hazards.map((hazard) => {
                    const style = getHazardStyle(hazard);
                    const Icon = style.icon;
                    const isSelected = selectedHazardId === hazard.id;
                    return (
                      <button
                        key={hazard.id}
                        type="button"
                        onClick={() => onFocusHazard(hazard)}
                        className={`group relative flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                          isSelected
                            ? "border-cyan-400/60 bg-cyan-500/15 shadow-lg shadow-cyan-500/10"
                            : "border-white/10 bg-white/[0.02] hover:border-white/25 hover:bg-white/[0.06]"
                        }`}
                      >
                        <span
                          className={`absolute -left-[16px] top-4 h-2.5 w-2.5 rounded-full border-2 border-[#0B0F19] ${
                            hazard.kind === "live_report"
                              ? "bg-red-500"
                              : hazard.kind === "ambush_zone"
                                ? "bg-amber-400"
                                : "bg-indigo-400"
                          }`}
                        />

                        <div
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${style.ring}`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-mono text-[11px] font-bold text-cyan-300">
                              {t.kmPrefix} {hazard.kmMarker.toFixed(1)}
                            </span>
                            <div className="flex items-center gap-1">
                              {hazard.speedLimit && (
                                <span className="rounded border border-red-400/35 bg-red-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-200">
                                  {hazard.speedLimit}
                                </span>
                              )}
                              {hazard.kind === "live_report" &&
                                hazard.expiresAt && (
                                  <span className="rounded border border-white/10 bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                                    {formatCountdown(hazard.expiresAt, nowMs)}
                                  </span>
                                )}
                              {hazard.kind === "ambush_zone" &&
                                typeof hazard.ambushProbability ===
                                  "number" && (
                                  <span
                                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${style.badge}`}
                                  >
                                    {hazard.ambushProbability}%
                                  </span>
                                )}
                            </div>
                          </div>

                          <div className="mt-0.5 flex items-center gap-1.5">
                            <span className="truncate text-xs font-semibold text-white">
                              {hazard.title}
                            </span>
                            {hazard.source === "telegram" && (
                              <span className="shrink-0 rounded-full border border-sky-400/35 bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-sky-200">
                                via Telegram
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">
                            {hazard.subtitle}
                          </div>

                          <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                            <span className="font-mono">
                              ±{hazard.distanceFromRouteMeters}m ({t.bufferTag})
                            </span>
                            {hazard.kind === "live_report" && (
                              <span className="flex items-center gap-1 text-emerald-300/90 font-mono">
                                <ThumbsUp className="h-2.5 w-2.5" />
                                {hazard.confirmations ?? 1}
                              </span>
                            )}
                            {hazard.kind === "ambush_zone" &&
                              hazard.peakWindow && (
                                <span className="font-mono text-amber-300/90">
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
    </aside>
  );
}
