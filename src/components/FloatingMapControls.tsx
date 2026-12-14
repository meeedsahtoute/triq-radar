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
          className="pointer-events-auto flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/10 bg-[#111114]/92 px-3 py-2 text-start shadow-lg backdrop-blur-md transition hover:border-white/20 md:hidden"
        >
          <Search
            className="h-4 w-4 shrink-0 text-blue-400"
            strokeWidth={1.75}
          />
          <span className="truncate text-[12px] font-medium text-zinc-200">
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
              className={`flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[12px] font-medium shadow-lg backdrop-blur-md transition ${
                layersOpen
                  ? "border-white/20 bg-zinc-800 text-zinc-100"
                  : "border-white/10 bg-[#111114]/92 text-zinc-200 hover:border-white/20"
              }`}
            >
              <Layers className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">{t.layersTitle}</span>
            </button>

            {layersOpen && (
              <div className="absolute end-0 top-full mt-2 w-64 rounded-2xl border border-white/12 bg-[#111114]/96 p-3 shadow-2xl backdrop-blur-xl">
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  {t.layersTitle}
                </div>

                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={onToggleFixed}
                    className="flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-zinc-900/70 px-2.5 py-2 text-[12px] text-zinc-200 transition hover:bg-zinc-900"
                  >
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-zinc-400" />
                      <span>{t.layerFixed}</span>
                    </span>
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        showFixed
                          ? "border-blue-500 bg-blue-500 text-white"
                          : "border-white/15 bg-zinc-950 text-transparent"
                      }`}
                    >
                      <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleLive}
                    className="flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-zinc-900/70 px-2.5 py-2 text-[12px] text-zinc-200 transition hover:bg-zinc-900"
                  >
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-red-500" />
                      <span>{t.layerLive}</span>
                    </span>
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        showLive
                          ? "border-blue-500 bg-blue-500 text-white"
                          : "border-white/15 bg-zinc-950 text-transparent"
                      }`}
                    >
                      <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleAmbush}
                    className="flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-zinc-900/70 px-2.5 py-2 text-[12px] text-zinc-200 transition hover:bg-zinc-900"
                  >
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-amber-500" />
                      <span>{t.layerAmbush}</span>
                    </span>
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        showAmbush
                          ? "border-blue-500 bg-blue-500 text-white"
                          : "border-white/15 bg-zinc-950 text-transparent"
                      }`}
                    >
                      <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleWaze}
                    className="flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-zinc-900/70 px-2.5 py-2 text-[12px] text-zinc-200 transition hover:bg-zinc-900"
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
                          ? "border-blue-500 bg-blue-500 text-white"
                          : "border-white/15 bg-zinc-950 text-transparent"
                      }`}
                    >
                      <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                    </span>
                  </button>
                </div>

                {showAmbush && (
                  <div className="mt-3 border-t border-white/[0.06] pt-2.5">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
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
                                : "border-white/[0.08] bg-zinc-900 text-zinc-400 hover:text-zinc-200"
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
            className={`flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[12px] font-medium shadow-lg backdrop-blur-md transition ${
              coPilotActive
                ? "border-blue-500/45 bg-blue-500/20 text-blue-200"
                : "border-white/10 bg-[#111114]/92 text-zinc-200 hover:border-white/20"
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
            className="flex h-9 items-center rounded-xl border border-white/10 bg-[#111114]/92 p-0.5 text-[11px] font-medium shadow-lg backdrop-blur-md"
          >
            <span
              className={`rounded-lg px-2 py-1 transition ${
                language === "fr"
                  ? "bg-zinc-800 text-zinc-100"
                  : "text-zinc-500"
              }`}
            >
              FR
            </span>
            <span
              className={`rounded-lg px-2 py-1 transition ${
                language === "dar"
                  ? "bg-zinc-800 text-zinc-100"
                  : "text-zinc-500"
              }`}
            >
              دارجة
            </span>
          </button>
        </div>
      </div>

      {/* Picking Location Helper Pill */}
      {isPickingLocation && (
        <div className="pointer-events-auto fixed left-1/2 top-[60px] z-[880] flex -translate-x-1/2 items-center gap-2 rounded-full border border-blue-500/40 bg-[#111114]/95 px-3.5 py-1.5 text-[12px] text-zinc-100 shadow-2xl backdrop-blur-xl md:top-4">
          <Crosshair
            className="h-3.5 w-3.5 shrink-0 text-blue-400"
            strokeWidth={1.75}
          />
          <span className="max-w-[180px] truncate sm:max-w-xs">
            {t.tapMapBanner}
          </span>
          <button
            type="button"
            onClick={onUseGpsForReport}
            className="shrink-0 rounded-full bg-blue-500 px-2.5 py-0.5 text-[11px] font-medium text-white transition hover:bg-blue-600"
          >
            {t.useMyGpsBtn}
          </button>
          <button
            type="button"
            onClick={onCancelPickLocation}
            aria-label={t.cancelBtn}
            className="rounded-full p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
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
            : "bottom-[168px] flex"
        }`}
      >
        {/* Basemap Segmented Control */}
        <div className="inline-flex rounded-xl border border-white/10 bg-[#111114]/92 p-0.5 text-[11px] font-medium shadow-lg backdrop-blur-md">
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
                  ? "bg-zinc-800 text-zinc-100"
                  : "text-zinc-500 hover:text-zinc-200"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Zoom Stack + Locate Me */}
        <div className="flex items-center gap-1.5">
          <div className="inline-flex overflow-hidden rounded-xl border border-white/10 bg-[#111114]/92 shadow-lg backdrop-blur-md">
            <button
              type="button"
              onClick={onZoomOut}
              aria-label="Zoom out"
              className="flex h-9 w-9 items-center justify-center text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
            >
              <Minus className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <div className="w-px bg-white/[0.08]" />
            <button
              type="button"
              onClick={onZoomIn}
              aria-label="Zoom in"
              className="flex h-9 w-9 items-center justify-center text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>

          <button
            type="button"
            onClick={onLocateMe}
            title={t.locateMe}
            aria-label={t.locateMe}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#111114]/92 text-zinc-300 shadow-lg backdrop-blur-md transition hover:border-white/20 hover:text-white"
          >
            <LocateFixed className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </>
  );
}
