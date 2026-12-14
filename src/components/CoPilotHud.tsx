"use client";

import {
  Bell,
  Camera,
  Compass,
  ExternalLink,
  Flame,
  Gauge,
  Navigation,
  Pause,
  Play,
  Sun,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { ReportTypeIcon } from "@/components/ReportTypeIcon";
import type { SimSpeedMultiplier } from "@/hooks/useCoPilot";
import type { Translations } from "@/lib/i18n";
import {
  calculateMoroccoOverspeedPenalty,
  NARSA_PORTAL_URL,
} from "@/lib/moroccoFines";
import type {
  ActiveAverageSpeedZone,
  CoPilotAudioMode,
  CoPilotClosestTelemetry,
  CoPilotDriveMode,
  CoPilotHazard,
  CoPilotHazardAlert,
  Language,
  VehicleClass,
} from "@/types/triq";

interface CoPilotHudProps {
  isActive: boolean;
  mode: CoPilotDriveMode;
  audioMode: CoPilotAudioMode;
  onChangeAudioMode: (mode: CoPilotAudioMode) => void;
  vehicleClass: VehicleClass;
  onChangeVehicleClass: (vehicleClass: VehicleClass) => void;
  simSpeedMultiplier: SimSpeedMultiplier;
  onChangeSimSpeedMultiplier: (mult: SimSpeedMultiplier) => void;
  simPaused: boolean;
  onToggleSimPaused: () => void;
  autoFollow: boolean;
  onToggleAutoFollow: () => void;
  includeAmbush: boolean;
  onToggleIncludeAmbush: () => void;
  visualFlashEnabled: boolean;
  onToggleVisualFlash: () => void;
  driverSpeedKmh: number;
  closestHazard: CoPilotClosestTelemetry | null;
  activeBannerAlert: CoPilotHazardAlert | null;
  activeAverageSpeedZone: ActiveAverageSpeedZone | null;
  wakeLockActive: boolean;
  gpsError: string | null;
  simProgressPct: number;
  hasActiveRoute: boolean;
  onStop: () => void;
  onSwitchDriveMode: (nextMode: CoPilotDriveMode) => void;
  onTestAudio: () => void;
  t: Translations;
  language: Language;
}

function CoPilotHazardIcon({ hazard }: { hazard: CoPilotHazard }) {
  if (hazard.kind === "fixed_radar") {
    return <Camera className="h-4 w-4" strokeWidth={1.75} />;
  }
  if (hazard.kind === "ambush_zone") {
    return <Flame className="h-4 w-4" strokeWidth={1.75} />;
  }
  return (
    <ReportTypeIcon
      type={hazard.reportType ?? "hazard"}
      className="h-4 w-4"
    />
  );
}

export function CoPilotHud({
  isActive,
  mode,
  audioMode,
  onChangeAudioMode,
  vehicleClass,
  onChangeVehicleClass,
  simSpeedMultiplier,
  onChangeSimSpeedMultiplier,
  simPaused,
  onToggleSimPaused,
  autoFollow,
  onToggleAutoFollow,
  includeAmbush,
  onToggleIncludeAmbush,
  visualFlashEnabled,
  onToggleVisualFlash,
  driverSpeedKmh,
  closestHazard,
  activeBannerAlert,
  activeAverageSpeedZone,
  wakeLockActive,
  gpsError,
  simProgressPct,
  hasActiveRoute,
  onStop,
  onSwitchDriveMode,
  onTestAudio,
  t,
  language,
}: CoPilotHudProps) {
  if (!isActive) return null;

  const displayedSpeedLimit =
    activeBannerAlert?.hazard.speedLimit ??
    closestHazard?.hazard.speedLimit ??
    activeAverageSpeedZone?.effectiveLimitKmh;

  const isOverspeed =
    activeBannerAlert?.isOverspeed ||
    closestHazard?.isOverspeed ||
    (typeof displayedSpeedLimit === "number" &&
      driverSpeedKmh > displayedSpeedLimit + 3);

  const fineEstimate =
    isOverspeed && typeof displayedSpeedLimit === "number"
      ? calculateMoroccoOverspeedPenalty(driverSpeedKmh, displayedSpeedLimit)
      : null;

  const bannerIsImminent =
    activeBannerAlert?.stage === "imminent_150m" ||
    activeBannerAlert?.isOverspeed;

  const gpsStatusText =
    gpsError === "denied"
      ? t.copilotGpsDenied
      : gpsError === "unsupported"
        ? t.copilotGpsUnsupported
        : gpsError === "unavailable"
          ? t.copilotGpsWaiting
          : null;

  function cycleAudioMode() {
    if (audioMode === "voice_and_chime") {
      onChangeAudioMode("chime_only");
    } else if (audioMode === "chime_only") {
      onChangeAudioMode("muted");
    } else {
      onChangeAudioMode("voice_and_chime");
    }
  }

  return (
    <section
      dir={language === "dar" ? "rtl" : "ltr"}
      aria-label={t.copilotTitle}
      className="pointer-events-auto fixed inset-x-3 top-[64px] z-[880] md:inset-x-auto md:end-4 md:top-16 md:w-[348px]"
    >
      <div className="overflow-hidden rounded-2xl border border-white/12 bg-[#111114]/95 shadow-2xl backdrop-blur-xl">
        {/* Header Bar */}
        <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-blue-500" />
            <span className="text-[12px] font-semibold tracking-tight text-zinc-100">
              {t.copilotTitle}
            </span>
            <span
              title={
                wakeLockActive ? t.copilotWakeLockOn : t.copilotWakeLockOff
              }
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] ${
                wakeLockActive
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                  : "border-white/10 bg-zinc-900 text-zinc-500"
              }`}
            >
              <Sun className="h-2.5 w-2.5" strokeWidth={1.75} />
              <span>{wakeLockActive ? "Wake" : "Auto"}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onStop}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-red-500/35 hover:bg-red-500/10 hover:text-red-300"
          >
            <X className="h-3 w-3" strokeWidth={1.75} />
            <span>{t.copilotStopBtn}</span>
          </button>
        </div>

        {/* Active Approach Banner */}
        {activeBannerAlert && (
          <div
            className={`flex items-center justify-between gap-2.5 border-b px-3.5 py-2.5 ${
              bannerIsImminent
                ? "border-red-500/35 bg-red-500/15 text-red-100"
                : "border-amber-500/30 bg-amber-500/12 text-amber-100"
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                  bannerIsImminent
                    ? "border-red-500/40 bg-red-500/20 text-red-300"
                    : "border-amber-500/35 bg-amber-500/20 text-amber-300"
                }`}
              >
                <CoPilotHazardIcon hazard={activeBannerAlert.hazard} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`text-[10px] font-semibold uppercase tracking-wider ${
                      bannerIsImminent ? "text-red-300" : "text-amber-300"
                    }`}
                  >
                    {activeBannerAlert.stage === "imminent_150m"
                      ? t.copilotApproachImminent
                      : t.copilotApproachEarly}
                  </span>
                  {activeBannerAlert.isOverspeed && (
                    <span className="rounded bg-red-500 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-white">
                      {t.copilotOverspeedBadge}
                    </span>
                  )}
                </div>
                <div className="truncate text-[12px] font-medium text-white">
                  {activeBannerAlert.hazard.label}
                </div>
              </div>
            </div>

            <div dir="ltr" className="shrink-0 text-end tabular-nums">
              <div className="text-[16px] font-semibold leading-none text-white">
                {activeBannerAlert.distanceMeters} m
              </div>
              {typeof activeBannerAlert.hazard.speedLimit === "number" && (
                <div className="mt-0.5 text-[10px] text-zinc-300">
                  {activeBannerAlert.hazard.speedLimit} km/h
                </div>
              )}
            </div>
          </div>
        )}

        {/* Active Average Speed Zone (Radar Troncon) */}
        {activeAverageSpeedZone && (
          <div
            className={`flex items-center justify-between gap-2 border-b px-3.5 py-2 text-[11px] ${
              activeAverageSpeedZone.isOverspeed
                ? "border-red-500/35 bg-red-500/12 text-red-200"
                : "border-blue-500/25 bg-blue-500/10 text-blue-200"
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <Gauge className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <div className="min-w-0">
                <div className="truncate font-medium">
                  {t.copilotAverageZoneLabel} · {activeAverageSpeedZone.label}
                </div>
                <div dir="ltr" className="tabular-nums text-[10px] opacity-80">
                  {activeAverageSpeedZone.distanceRemainingMeters} m{" "}
                  {t.copilotRemainingSuffix}
                </div>
              </div>
            </div>
            <div dir="ltr" className="tabular-nums shrink-0 font-semibold">
              {activeAverageSpeedZone.averageSpeedKmh}
              {typeof activeAverageSpeedZone.effectiveLimitKmh === "number"
                ? ` / ${activeAverageSpeedZone.effectiveLimitKmh}`
                : ""}{" "}
              km/h
            </div>
          </div>
        )}

        {/* Speedometer & Next Hazard Telemetry */}
        <div className="flex items-center justify-between gap-3 px-3.5 py-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex min-w-[74px] flex-col items-center justify-center rounded-xl border px-2.5 py-1.5 ${
                isOverspeed
                  ? "border-red-500/45 bg-red-500/12"
                  : "border-white/10 bg-zinc-950/80"
              }`}
            >
              <span
                className={`tabular-nums text-[26px] font-semibold leading-none tracking-tight ${
                  isOverspeed ? "text-red-400" : "text-zinc-100"
                }`}
              >
                {driverSpeedKmh}
              </span>
              <span className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                km/h
              </span>
            </div>

            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 tabular-nums text-[13px] font-bold ${
                typeof displayedSpeedLimit === "number"
                  ? "border-red-500 bg-zinc-100 text-zinc-950"
                  : "border-zinc-700 bg-zinc-900 text-zinc-500"
              }`}
            >
              {displayedSpeedLimit ?? "—"}
            </div>
          </div>

          <div className="min-w-0 flex-1 text-end">
            {closestHazard ? (
              <div>
                <div
                  dir="ltr"
                  className="tabular-nums text-[14px] font-semibold text-zinc-100"
                >
                  {closestHazard.distanceMeters} m
                </div>
                <div className="truncate text-[11px] text-zinc-400">
                  {closestHazard.hazard.label}
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-zinc-500">
                {t.copilotNoHazardAhead}
              </div>
            )}
          </div>
        </div>

        {/* Code 52-05 Fine & Points Risk Pill when Overspeeding */}
        {fineEstimate && (
          <div className="mx-3.5 mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-red-500/35 bg-red-500/12 px-2.5 py-1.5 text-[11px]">
            <div className="min-w-0">
              <span className="font-semibold text-red-300">
                {t.fineEstimateLabel}:{" "}
              </span>
              <span className="tabular-nums text-red-100">
                {language === "dar"
                  ? fineEstimate.labelDar
                  : fineEstimate.labelFr}
              </span>
            </div>
            <a
              href={NARSA_PORTAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              title={t.narsaPortalLink}
              className="shrink-0 text-red-300 hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
            </a>
          </div>
        )}

        {/* GPS Status Warning */}
        {mode === "gps" && gpsStatusText && (
          <div className="mx-3.5 mb-2.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300">
            {gpsStatusText}
          </div>
        )}

        {/* Controls Footer */}
        <div className="space-y-2 border-t border-white/[0.06] bg-zinc-950/55 px-3.5 py-2.5">
          {/* Vehicle Class Segmented Selector */}
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/[0.08] bg-zinc-900 p-0.5 text-[10px] font-medium">
            {(["car", "moto", "truck"] as const).map((vc) => (
              <button
                key={vc}
                type="button"
                onClick={() => onChangeVehicleClass(vc)}
                className={`rounded-md px-2 py-1 transition ${
                  vehicleClass === vc
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {t.vehicleClasses[vc]}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-white/[0.08] bg-zinc-900 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => onSwitchDriveMode("gps")}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                  mode === "gps"
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                <Compass className="h-3 w-3" strokeWidth={1.75} />
                <span>{t.copilotLiveGps}</span>
              </button>
              <button
                type="button"
                disabled={!hasActiveRoute}
                title={hasActiveRoute ? undefined : t.copilotNoRouteForSim}
                onClick={() => onSwitchDriveMode("simulate")}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition disabled:opacity-40 ${
                  mode === "simulate"
                    ? "bg-blue-500/20 text-blue-300"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                <Navigation className="h-3 w-3" strokeWidth={1.75} />
                <span>{t.copilotSimulateBtn}</span>
              </button>
            </div>

            {mode === "simulate" && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onToggleSimPaused}
                  aria-label={
                    simPaused ? t.copilotResumeBtn : t.copilotPauseBtn
                  }
                  className="rounded-md border border-white/10 bg-zinc-900 p-1.5 text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                >
                  {simPaused ? (
                    <Play className="h-3 w-3" strokeWidth={1.75} />
                  ) : (
                    <Pause className="h-3 w-3" strokeWidth={1.75} />
                  )}
                </button>
                {([1, 5, 15] as const).map((mult) => (
                  <button
                    key={mult}
                    type="button"
                    onClick={() => onChangeSimSpeedMultiplier(mult)}
                    className={`tabular-nums rounded-md border px-1.5 py-1 text-[10px] font-semibold transition ${
                      simSpeedMultiplier === mult
                        ? "border-blue-500/40 bg-blue-500/15 text-blue-300"
                        : "border-white/10 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {mult}x
                  </button>
                ))}
              </div>
            )}
          </div>

          {mode === "simulate" && (
            <div className="flex items-center gap-2 text-[10px] text-zinc-400">
              <span className="shrink-0">{t.copilotSimulatingLabel}</span>
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-blue-500 transition-all duration-150"
                  style={{ width: `${simProgressPct}%` }}
                />
              </div>
              <span className="tabular-nums shrink-0">{simProgressPct}%</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5 text-[11px]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={cycleAudioMode}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-zinc-900 px-2 py-1 text-zinc-200 transition hover:bg-zinc-800"
              >
                {audioMode === "voice_and_chime" ? (
                  <Volume2
                    className="h-3 w-3 text-blue-400"
                    strokeWidth={1.75}
                  />
                ) : audioMode === "chime_only" ? (
                  <Bell className="h-3 w-3 text-amber-400" strokeWidth={1.75} />
                ) : (
                  <VolumeX
                    className="h-3 w-3 text-zinc-500"
                    strokeWidth={1.75}
                  />
                )}
                <span>{t.copilotAudioModes[audioMode]}</span>
              </button>

              <button
                type="button"
                onClick={onTestAudio}
                className="rounded-lg border border-white/10 bg-zinc-900 px-2 py-1 text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
              >
                {t.copilotTestAudioBtn}
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleVisualFlash}
                className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] font-medium transition ${
                  visualFlashEnabled
                    ? "border-red-500/35 bg-red-500/12 text-red-300"
                    : "border-white/10 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Zap className="h-2.5 w-2.5" strokeWidth={1.75} />
                <span>{t.copilotVisualFlash}</span>
              </button>
              <button
                type="button"
                onClick={onToggleAutoFollow}
                className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium transition ${
                  autoFollow
                    ? "border-blue-500/35 bg-blue-500/12 text-blue-300"
                    : "border-white/10 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {t.copilotAutoFollow}
              </button>
              <button
                type="button"
                onClick={onToggleIncludeAmbush}
                className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium transition ${
                  includeAmbush
                    ? "border-amber-500/35 bg-amber-500/12 text-amber-300"
                    : "border-white/10 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {t.copilotIncludeAmbush}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
