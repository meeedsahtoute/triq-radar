"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Check, Copy } from "lucide-react";
import type { Map as MapLibreMap } from "maplibre-gl";

interface MapTelemetryHudProps {
  mapRef: RefObject<MapLibreMap | null>;
  ready: boolean;
  hidden?: boolean;
}

interface TelemetrySnapshot {
  lat: number;
  lng: number;
  zoom: number;
  pitch: number;
}

const COPIED_RESET_MS = 1500;

function readMapTelemetry(map: MapLibreMap): TelemetrySnapshot {
  const center = map.getCenter();
  return {
    lat: center.lat,
    lng: center.lng,
    zoom: map.getZoom(),
    pitch: map.getPitch(),
  };
}

function isSameTelemetry(a: TelemetrySnapshot, b: TelemetrySnapshot): boolean {
  return (
    a.lat === b.lat &&
    a.lng === b.lng &&
    a.zoom === b.zoom &&
    a.pitch === b.pitch
  );
}

async function writeClipboard(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand("copy");
  } finally {
    document.body.removeChild(textarea);
  }
}

export function MapTelemetryHud({
  mapRef,
  ready,
  hidden = false,
}: MapTelemetryHudProps) {
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [copied, setCopied] = useState(false);
  const rafRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!ready) return;
    const map = mapRef.current;
    if (!map) return;

    const scheduleSync = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const next = readMapTelemetry(map);
        setTelemetry((prev) =>
          prev && isSameTelemetry(prev, next) ? prev : next,
        );
      });
    };

    scheduleSync();
    setTelemetry((prev) => {
      const next = readMapTelemetry(map);
      return prev && isSameTelemetry(prev, next) ? prev : next;
    });
    map.on("move", scheduleSync);
    map.on("zoom", scheduleSync);
    map.on("pitch", scheduleSync);
    map.on("rotate", scheduleSync);

    return () => {
      map.off("move", scheduleSync);
      map.off("zoom", scheduleSync);
      map.off("pitch", scheduleSync);
      map.off("rotate", scheduleSync);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [mapRef, ready]);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const snapshot = telemetry;
  const coordsText = snapshot
    ? `${snapshot.lat.toFixed(5)}, ${snapshot.lng.toFixed(5)}`
    : "";

  const handleCopy = useCallback(async () => {
    if (!coordsText) return;
    try {
      await writeClipboard(coordsText);
      setCopied(true);
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
      resetTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        resetTimerRef.current = null;
      }, COPIED_RESET_MS);
    } catch {
      setCopied(false);
    }
  }, [coordsText]);

  if (!ready || !snapshot || hidden) return null;

  return (
    <div className="pointer-events-auto fixed start-3 top-[64px] z-[860] md:start-auto md:end-4 md:top-[68px]">
      <div
        dir="ltr"
        className="triq-glass flex h-9 items-center gap-2 rounded-full ps-3 pe-1"
      >
        <span className="font-mono tabular-nums whitespace-nowrap text-[11px] leading-none tracking-tight text-ink-secondary">
          {coordsText}
        </span>

        <span
          aria-hidden="true"
          className="hidden h-4 w-px shrink-0 bg-white/10 md:block"
        />

        <span className="hidden items-center gap-2.5 md:flex">
          <span className="inline-flex items-baseline gap-1 leading-none">
            <span className="text-[10px] font-medium text-ink-muted">Z</span>
            <span className="font-mono tabular-nums text-[11px] text-ink-secondary">
              {snapshot.zoom.toFixed(1)}
            </span>
          </span>
          <span className="inline-flex items-baseline gap-1 leading-none">
            <span className="text-[10px] font-medium text-ink-muted">P</span>
            <span className="font-mono tabular-nums text-[11px] text-ink-secondary">
              {Math.round(snapshot.pitch)}°
            </span>
          </span>
        </span>

        <span
          aria-hidden="true"
          className="hidden h-4 w-px shrink-0 bg-white/10 md:block"
        />

        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={copied ? "Coordinates copied" : "Copy map coordinates"}
          title={copied ? "Copied" : "Copy coordinates"}
          className="triq-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-white/[0.06] hover:text-ink"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" strokeWidth={2} />
          ) : (
            <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
        </button>

        <span role="status" aria-live="polite" className="sr-only">
          {copied ? "Coordinates copied to clipboard" : ""}
        </span>
      </div>
    </div>
  );
}
