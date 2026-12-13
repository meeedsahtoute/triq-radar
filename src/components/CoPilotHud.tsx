"use client";

import {
  AlertTriangle,
  Bell,
  Camera,
  Flame,
  Gauge,
  LocateFixed,
  Navigation,
  Pause,
  Play,
  Radar,
  Shield,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { SimSpeedMultiplier } from "@/hooks/useCoPilot";
import type { Translations } from "@/lib/i18n";
import type {
  CoPilotAudioMode,
  CoPilotClosestTelemetry,
  CoPilotDriveMode,
  CoPilotHazard,
  CoPilotHazardAlert,
  Language,
} from "@/types/triq";

interface CoPilotHudProps {
  isActive: boolean;
  mode: CoPilotDriveMode;
  audioMode: CoPilotAudioMode;
  simSpeedMultiplier: SimSpeedMultiplier;
  simPaused: boolean;
  autoFollow: boolean;
  includeAmbush: boolean;
  driverSpeedKmh: number;
  closestHazard: CoPilotClosestTelemetry | null;
  activeBannerAlert: CoPilotHazardAlert | null;
  wakeLockActive: boolean;
  gpsError: string | null;
  simProgressPct: number;
  hasActiveRoute: boolean;
  onStop: () => void;
  onSwitchMode: (mode: CoPilotDriveMode) => void;
  onChangeAudioMode: (mode: CoPilotAudioMode) => void;
  onChangeSimSpeed: (mult: SimSpeedMultiplier) => void;
  onToggleSimPaused: () => void;
  onToggleAutoFollow: () => void;
  onToggleIncludeAmbush: () => void;
  onTestAudio: () => void;
  t: Translations;
  language: Language;
}

function CoPilotHazardIcon({
  hazard,
  className,
}: {
  hazard: CoPilotHazard;
  className?: string;
}) {
  if (hazard.kind === "fixed_radar") return <Camera className={className} />;
  if (hazard.kind === "ambush_zone") return <Flame className={className} />;
  switch (hazard.reportType) {
    case "mobile_radar":
      return <Radar className={className} />;
    case "checkpoint":
      return <Shield className={className} />;
    default:
      return <AlertTriangle className={className} />;
  }
}

export function CoPilotHud({
  isActive,
  mode,
  audioMode,
  simSpeedMultiplier,
  simPaused,
  autoFollow,
  includeAmbush,
  driverSpeedKmh,
  closestHazard,
  activeBannerAlert,
  wakeLockActive,
  gpsError,
  simProgressPct,
  hasActiveRoute,
  onStop,
  onSwitchMode,
  onChangeAudioMode,
  onChangeSimSpeed,
  onToggleSimPaused,
  onToggleAutoFollow,
  onToggleIncludeAmbush,
  onTestAudio,
  t,
  language,
}: CoPilotHudProps) {
  if (!isActive) return null;

  const displayedTelemetry = activeBannerAlert ?? closestHazard;
  const speedLimit = displayedTelemetry?.hazard.speedLimit;
  const isOverspeed = Boolean(
    displayedTelemetry?.isOverspeed &&
      (activeBannerAlert ||
        (closestHazard && closestHazard.distanceMeters <= 800)),
  );

  const isImminent = activeBannerAlert?.stage === "imminent_150m";
  const isEarly = activeBannerAlert?.stage === "early_500m";

  const bannerStyle =
    isImminent || isOverspeed
      ? "border-red-500/70 bg-red-950/80 shadow-[0_0_25px_rgba(239,68,68,0.35)]"
      : isEarly
        ? "border-amber-400/60 bg-amber-950/65 shadow-[0_0_20px_rgba(245,158,11,0.22)]"
        : "border-white/10 bg-black/40";

  function cycleAudioMode() {
    const order: CoPilotAudioMode[] = [
      "voice_and_chime",
      "chime_only",
      "muted",
    ];
    const nextIdx = (order.indexOf(audioMode) + 1) % order.length;
    onChangeAudioMode(order[nextIdx]);
  }

  return (
    <section
      aria-label={t.copilotTitle}
      className="pointer-events-auto fixed left-2.5 right-2.5 top-[134px] z-[880] lg:left-[425px] lg:right-4 lg:top-[76px] lg:max-w-[740px]"
    >
      <div className="rounded-2xl border border-cyan-400/30 bg-[#0A0F1B]/90 p-3 backdrop-blur-xl shadow-2xl space-y-2.5">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-cyan-400" />
            </span>
            <span className="text-xs font-bold tracking-wide text-white">
              {t.copilotTitle}
            </span>
            <span
              className={`hidden sm:inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                wakeLockActive
                  ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                  : "border-white/10 bg-white/5 text-slate-400"
              }`}
            >
              <Smartphone className="h-2.5 w-2.5" />
              {wakeLockActive ? t.copilotWakeLockOn : t.copilotWakeLockOff}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Drive Mode Switch */}
            <div className="flex items-center rounded-lg border border-white/10 bg-black/45 p-0.5">
              <button
                type="button"
                onClick={() => onSwitchMode("gps")}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  mode === "gps"
                    ? "bg-cyan-500/25 text-cyan-200 border border-cyan-400/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {t.copilotLiveGps}
              </button>
              <button
                type="button"
                disabled={!hasActiveRoute}
                onClick={() => onSwitchMode("simulate")}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition disabled:opacity-40 ${
                  mode === "simulate"
                    ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {t.copilotSimulateBtn}
              </button>
            </div>

            <button
              type="button"
              onClick={onStop}
              aria-label={t.copilotStopBtn}
              className="flex items-center gap-1 rounded-lg border border-red-400/35 bg-red-500/15 hover:bg-red-500/25 px-2 py-1 text-[11px] font-semibold text-red-200 transition"
            >
              <X className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.copilotStopBtn}</span>
            </button>
          </div>
        </div>

        {/* Speedometer + Next Hazard Alert Banner */}
        <div className="flex items-stretch gap-2.5">
          {/* Speedometer + Limit Sign */}
          <div className="flex shrink-0 items-center gap-2.5 rounded-xl border border-white/10 bg-black/45 px-3 py-2">
            <div className="text-center">
              <div
                className={`font-mono text-2xl font-extrabold leading-none ${
                  isOverspeed ? "text-red-400 animate-pulse" : "text-white"
                }`}
              >
                {driverSpeedKmh}
              </div>
              <div className="mt-0.5 flex items-center justify-center gap-1 font-mono text-[9px] text-slate-400">
                <Gauge className="h-2.5 w-2.5 text-cyan-400" />
                <span>km/h</span>
              </div>
            </div>

            {typeof speedLimit === "number" && (
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-full border-[3px] bg-white font-mono text-xs font-black text-slate-950 shadow-md ${
                  isOverspeed
                    ? "border-red-600 ring-2 ring-red-500 animate-pulse"
                    : "border-red-600"
                }`}
              >
                {speedLimit}
              </div>
            )}
          </div>

          {/* Alert / Telemetry Banner */}
          <div
            className={`flex min-w-0 flex-1 items-center justify-between gap-2.5 rounded-xl border px-3 py-2 transition-all ${bannerStyle}`}
          >
            {mode === "gps" && gpsError ? (
              <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-amber-200">
                  {gpsError === "unsupported"
                    ? t.copilotGpsUnsupported
                    : t.copilotGpsDenied}
                </span>
                {hasActiveRoute && (
                  <button
                    type="button"
                    onClick={() => onSwitchMode("simulate")}
                    className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 transition"
                  >
                    {t.copilotSimulateBtn}
                  </button>
                )}
              </div>
            ) : activeBannerAlert ? (
              <>
                <div className="flex min-w-0 items-center gap-2.5">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                      isImminent || isOverspeed
                        ? "border-red-400 bg-red-500/30 text-white animate-pulse"
                        : "border-amber-400 bg-amber-500/25 text-amber-200"
                    }`}
                  >
                    <CoPilotHazardIcon
                      hazard={activeBannerAlert.hazard}
                      className="h-4.5 w-4.5"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`font-mono text-[10px] font-bold uppercase ${
                          isImminent ? "text-red-300" : "text-amber-300"
                        }`}
                      >
                        {isImminent
                          ? t.copilotApproachImminent
                          : t.copilotApproachEarly}
                      </span>
                      {activeBannerAlert.isOverspeed && (
                        <span className="rounded bg-red-600 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white animate-pulse">
                          {t.copilotOverspeedBadge}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs font-bold text-white">
                      {activeBannerAlert.hazard.label}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono text-lg font-black text-white leading-none">
                    {activeBannerAlert.distanceMeters} m
                  </div>
                </div>
              </>
            ) : closestHazard ? (
              <>
                <div className="flex min-w-0 items-center gap-2">
                  <CoPilotHazardIcon
                    hazard={closestHazard.hazard}
                    className="h-4 w-4 shrink-0 text-cyan-300"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-100">
                      {closestHazard.hazard.label}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {language === "dar" ? "أقرب تنبيه قدامك" : "Prochain capteur"}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 font-mono text-sm font-bold text-cyan-300">
                  {closestHazard.distanceMeters} m
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Navigation className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>
                  {mode === "gps" && driverSpeedKmh === 0
                    ? t.copilotGpsWaiting
                    : t.copilotNoHazardAhead}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Audio Mode Cycle */}
            <button
              type="button"
              onClick={cycleAudioMode}
              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                audioMode === "muted"
                  ? "border-white/10 bg-white/[0.03] text-slate-400"
                  : "border-cyan-400/40 bg-cyan-500/15 text-cyan-200"
              }`}
            >
              {audioMode === "muted" ? (
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
              <span>{t.copilotAudioModes[audioMode]}</span>
            </button>

            <button
              type="button"
              onClick={onTestAudio}
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/10 px-2 py-1 text-[11px] font-medium text-slate-200 transition"
            >
              <Bell className="h-3 w-3 text-amber-300" />
              <span>{t.copilotTestAudioBtn}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAutoFollow}
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                autoFollow
                  ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-200"
                  : "border-white/10 bg-white/[0.03] text-slate-400"
              }`}
            >
              <LocateFixed className="h-3 w-3" />
              <span>{t.copilotAutoFollow}</span>
            </button>

            <button
              type="button"
              onClick={onToggleIncludeAmbush}
              className={`hidden sm:flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                includeAmbush
                  ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                  : "border-white/10 bg-white/[0.03] text-slate-400"
              }`}
            >
              <Flame className="h-3 w-3" />
              <span>{t.copilotIncludeAmbush}</span>
            </button>
          </div>

          {/* Simulation Playback Controls */}
          {mode === "simulate" && (
            <div className="flex items-center gap-1.5">
              <div className="flex items-center rounded-lg border border-white/10 bg-black/40 p-0.5 font-mono text-[10px]">
                {([1, 5, 15] as SimSpeedMultiplier[]).map((mult) => (
                  <button
                    key={mult}
                    type="button"
                    onClick={() => onChangeSimSpeed(mult)}
                    className={`rounded px-1.5 py-0.5 font-bold transition ${
                      simSpeedMultiplier === mult
                        ? "bg-emerald-500/25 text-emerald-200"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {mult}x
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onToggleSimPaused}
                className="flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/20 hover:bg-emerald-500/30 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 transition"
              >
                {simPaused ? (
                  <>
                    <Play className="h-3 w-3" />
                    <span>{t.copilotResumeBtn}</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-3 w-3" />
                    <span>{t.copilotPauseBtn}</span>
                  </>
                )}
              </button>

              <span className="font-mono text-[11px] text-emerald-300 w-9 text-right">
                {simProgressPct}%
              </span>
            </div>
          )}
        </div>

        {/* Route simulation progress bar */}
        {mode === "simulate" && (
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-200"
              style={{ width: `${simProgressPct}%` }}
            />
          </div>
        )}
      </div>
    </section>
  );
}
