"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Clock,
  Crosshair,
  Headphones,
  Layers,
  LocateFixed,
  Minus,
  Plus,
  Search,
  X,
} from "lucide-react";
import type { Translations } from "@/lib/i18n";
import type {
  BasemapStyle,
  GeocodedPlace,
  Language,
  TimeOfDayFilter,
} from "@/types/triq";

interface FloatingMapControlsProps {
  t: Translations;
  language: Language;
  onToggleLanguage: () => void;
  showFixed: boolean;
  onToggleFixed: () => void;
  showLive: boolean;
  onToggleLive: () => void;
  showAmbush: boolean;
  onToggleAmbush: () => void;
  showWaze: boolean;
  onToggleWaze: () => void;
  wazeCount?: number;
  timeFilter: TimeOfDayFilter;
  onChangeTimeFilter: (filter: TimeOfDayFilter) => void;
  coPilotActive: boolean;
  onToggleCoPilot: () => void;
  basemap: BasemapStyle;
  onChangeBasemap: (basemap: BasemapStyle) => void;
  is3D: boolean;
  onToggle3D: () => void;
  mapBearing: number;
  onResetNorth: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onLocateMe: () => void;
  originPlace: GeocodedPlace | null;
  destinationPlace: GeocodedPlace | null;
  mobileExpanded: boolean;
  onOpenMobileRouteSearch: () => void;
  isPickingLocation: boolean;
  onCancelPickLocation: () => void;
  onUseGpsForReport: () => void;
}

export function FloatingMapControls({
  t,
  language,
  onToggleLanguage,
  showFixed,
  onToggleFixed,
  showLive,
  onToggleLive,
  showAmbush,
  onToggleAmbush,
  showWaze,
  onToggleWaze,
  wazeCount = 0,
  timeFilter,
  onChangeTimeFilter,
  coPilotActive,
  onToggleCoPilot,
  basemap,
  onChangeBasemap,
  is3D,
  onToggle3D,
  mapBearing,
  onResetNorth,
  onZoomIn,
  onZoomOut,
  onLocateMe,
  originPlace,
  destinationPlace,
  mobileExpanded,
  onOpenMobileRouteSearch,
  isPickingLocation,
  onCancelPickLocation,
  onUseGpsForReport,
}: FloatingMapControlsProps) {
  const [layersOpen, setLayersOpen] = useState(false);
  const layersRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (layersRef.current && !layersRef.current.contains(e.target as Node)) {
        setLayersOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  return (
    <>
      {/* Top Bar: Mobile Compact Search Trigger + Floating Utility Pills */}
      <div className="pointer-events-none fixed inset-x-3 top-3 z-[870] flex items-center justify-between gap-2 md:inset-x-auto md:end-4 md:top-4">
        {/* Mobile Compact Route Search Trigger (< 768px) */}
        <button
          type="button"
          onClick={onOpenMobileRouteSearch}
          className="triq-glass pointer-events-auto flex min-w-0 flex-1 items-center gap-2 rounded-xl px-3 py-2.5 text-start transition hover:border-white/20 md:hidden"
        >
          <Search
            className="h-4 w-4 shrink-0 text-accent-ink"
            strokeWidth={1.75}
          />
          <span className="truncate text-[12px] font-medium text-ink-secondary">
            {originPlace && destinationPlace
              ? `${originPlace.shortName} - ${destinationPlace.shortName}`
              : t.scanRoute}
          </span>
        </button>

        {/* Utility Pills (Layers, Co-Pilot, Language Switcher) */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
          {/* Layers Popover */}
          <div ref={layersRef} className="relative">
            <button
              type="button"
              onClick={() => setLayersOpen((v) => !v)}
              aria-expanded={layersOpen}
              aria-label={t.layersTitle}
              className={`triq-glass flex h-11 items-center gap-1.5 rounded-xl px-2.5 text-[12px] font-medium transition ${
                layersOpen
                  ? "border-white/20 bg-elevated text-ink"
                  : "text-ink-secondary hover:border-white/20"
              }`}
            >
              <Layers className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">{t.layersTitle}</span>
            </button>

            {layersOpen && (
              <div className="triq-glass absolute end-0 top-full mt-2 w-64 rounded-2xl p-3">
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  {t.layersTitle}
                </div>

                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={onToggleFixed}
                    className="flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-elevated px-2.5 py-2 text-[12px] text-ink-secondary transition hover:bg-white/[0.06]"
                  >
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-ink-secondary" />
                      <span>{t.layerFixed}</span>
                    </span>
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        showFixed
                          ? "border-accent bg-accent text-white"
                          : "border-white/15 bg-canvas text-transparent"
                      }`}
                    >
                      <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleLive}
                    className="flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-elevated px-2.5 py-2 text-[12px] text-ink-secondary transition hover:bg-white/[0.06]"
                  >
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-red-500" />
                      <span>{t.layerLive}</span>
                    </span>
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        showLive
                          ? "border-accent bg-accent text-white"
                          : "border-white/15 bg-canvas text-transparent"
                      }`}
                    >
                      <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleAmbush}
                    className="flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-elevated px-2.5 py-2 text-[12px] text-ink-secondary transition hover:bg-white/[0.06]"
                  >
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-amber-500" />
                      <span>{t.layerAmbush}</span>
                    </span>
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        showAmbush
                          ? "border-accent bg-accent text-white"
                          : "border-white/15 bg-canvas text-transparent"
                      }`}
                    >
                      <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleWaze}
                    className="flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-elevated px-2.5 py-2 text-[12px] text-ink-secondary transition hover:bg-white/[0.06]"
                  >
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-sky-400" />
                      <span>{t.layerWaze}</span>
                      {showWaze && wazeCount > 0 && (
                        <span className="tabular-nums rounded bg-sky-500/15 px-1 py-0.5 text-[10px] font-medium text-sky-300">
                          {wazeCount}
                        </span>
                      )}
                    </span>
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        showWaze
                          ? "border-accent bg-accent text-white"
                          : "border-white/15 bg-canvas text-transparent"
                      }`}
                    >
                      <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                    </span>
                  </button>
                </div>

                {showAmbush && (
                  <div className="mt-3 border-t border-white/[0.06] pt-2.5">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                      <Clock className="h-3 w-3" strokeWidth={1.75} />
                      <span>{t.ambushTitle}</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {(["all", "morning", "afternoon", "night"] as const).map(
                        (slot) => (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => onChangeTimeFilter(slot)}
                            className={`tabular-nums rounded-md border px-1 py-1 text-[10px] font-medium transition ${
                              timeFilter === slot
                                ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                                : "border-white/[0.08] bg-white/[0.04] text-ink-secondary hover:border-white/20 hover:text-ink"
                            }`}
                          >
                            {t.timeFilters[slot]}
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Co-Pilot Toggle */}
          <button
            type="button"
            onClick={onToggleCoPilot}
            aria-pressed={coPilotActive}
            aria-label={t.copilotButton}
            title={t.copilotButton}
            className={`triq-glass flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-[12px] font-medium transition ${
              coPilotActive
                ? "border-accent/45 bg-accent-soft text-accent-ink"
                : "text-ink-secondary hover:border-white/20"
            }`}
          >
            <Headphones className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">{t.copilotButton}</span>
          </button>

          {/* Language Switcher (FR / دارجة) */}
          <button
            type="button"
            onClick={onToggleLanguage}
            aria-label={
              language === "fr" ? "Passer en Darija" : "Passer en Français"
            }
            className="triq-glass flex h-11 items-center rounded-xl p-0.5 text-[11px] font-medium"
          >
            <span
              className={`rounded-lg px-2 py-1 transition ${
                language === "fr"
                  ? "bg-elevated text-ink"
                  : "text-ink-muted"
              }`}
            >
              FR
            </span>
            <span
              className={`rounded-lg px-2 py-1 transition ${
                language === "dar"
                  ? "bg-elevated text-ink"
                  : "text-ink-muted"
              }`}
            >
              دارجة
            </span>
          </button>
        </div>
      </div>

      {/* Picking Location Helper Pill */}
      {isPickingLocation && (
        <div className="triq-glass pointer-events-auto fixed left-1/2 top-[60px] z-[880] flex -translate-x-1/2 items-center gap-2 rounded-full border border-accent/40 px-3.5 py-1.5 text-[12px] text-ink md:top-4">
          <Crosshair
            className="h-3.5 w-3.5 shrink-0 text-accent-ink"
            strokeWidth={1.75}
          />
          <span className="max-w-[180px] truncate sm:max-w-xs">
            {t.tapMapBanner}
          </span>
          <button
            type="button"
            onClick={onUseGpsForReport}
            className="shrink-0 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-medium text-white transition hover:bg-accent-hover"
          >
            {t.useMyGpsBtn}
          </button>
          <button
            type="button"
            onClick={onCancelPickLocation}
            aria-label={t.cancelBtn}
            className="rounded-full p-1 text-ink-secondary transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* Bottom-Right Map Controls (Basemap Segmented Control + Zoom +/- + Recenter) */}
      <div
        className={`pointer-events-auto fixed end-3 z-[840] flex flex-col items-end gap-2 md:bottom-4 md:end-4 ${
          mobileExpanded || coPilotActive
            ? "hidden md:flex"
            : "bottom-[178px] flex"
        }`}
      >
        {/* Basemap Segmented Control */}
        <div className="triq-glass inline-flex rounded-xl p-0.5 text-[11px] font-medium">
          {(
            [
              { id: "dark" as const, label: t.basemapDark },
              { id: "satellite" as const, label: t.basemapSatellite },
              { id: "light" as const, label: t.basemapLight },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeBasemap(item.id)}
              className={`rounded-lg px-2.5 py-1 transition ${
                basemap === item.id
                  ? "bg-elevated text-ink"
                  : "text-ink-muted hover:text-ink-secondary"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* 3D/2D Toggle + Compass Reset + Zoom Stack + Locate Me */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggle3D}
            aria-pressed={is3D}
            aria-label={is3D ? t.camera3D : t.camera2D}
            title={is3D ? t.camera3D : t.camera2D}
            className={`triq-glass tabular-nums flex h-10 min-w-[42px] items-center justify-center rounded-xl px-2.5 text-[11px] font-semibold tracking-tight transition ${
              is3D
                ? "border-accent/45 text-accent-ink"
                : "text-ink-secondary hover:border-white/20 hover:text-ink"
            }`}
          >
            {is3D ? t.camera3D : t.camera2D}
          </button>

          <button
            type="button"
            onClick={onResetNorth}
            aria-label={t.compassReset}
            title={t.compassReset}
            className="triq-glass flex h-10 w-10 items-center justify-center rounded-xl text-ink-secondary transition hover:border-white/20 hover:text-white"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              style={{
                transform: `rotate(${-Math.round(mapBearing)}deg)`,
                transition: "transform 120ms ease-out",
              }}
            >
              <polygon points="12,3 15.5,12 12,10.2 8.5,12" fill="#ef4444" />
              <polygon points="12,21 15.5,12 12,13.8 8.5,12" fill="#71717a" />
            </svg>
          </button>

          <div className="triq-glass inline-flex overflow-hidden rounded-xl">
            <button
              type="button"
              onClick={onZoomOut}
              aria-label="Zoom out"
              className="flex h-10 w-10 items-center justify-center text-ink-secondary transition hover:bg-white/[0.06] hover:text-ink"
            >
              <Minus className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <div className="w-px bg-white/[0.08]" />
            <button
              type="button"
              onClick={onZoomIn}
              aria-label="Zoom in"
              className="flex h-10 w-10 items-center justify-center text-ink-secondary transition hover:bg-white/[0.06] hover:text-ink"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>

          <button
            type="button"
            onClick={onLocateMe}
            title={t.locateMe}
            aria-label={t.locateMe}
            className="triq-glass flex h-10 w-10 items-center justify-center rounded-xl text-ink-secondary transition hover:border-white/20 hover:text-white"
          >
            <LocateFixed className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </>
  );
}
