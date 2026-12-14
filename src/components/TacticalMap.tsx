"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Camera,
  Clock,
  Compass,
  Flame,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { ReportTypeIcon } from "@/components/ReportTypeIcon";
import { formatCountdown, formatTimeAgo } from "@/lib/format";
import type { Translations } from "@/lib/i18n";
import {
  buildRouteChevronFeatures,
  computePolylineBearing,
  makeGeoJsonCirclePolygon,
  makeRadarRangeConePolygon,
  slicePolylineByProgress,
} from "@/lib/mapGeometry";
import {
  buildRasterFallbackStyle,
  fetchAndBuildBasemapStyle,
  getSkySpec,
} from "@/lib/mapStyle";
import { adjustSpeedLimitForVehicle } from "@/lib/moroccoFines";
import { isRadarEnforcementType } from "@/lib/reportTypes";
import type {
  AmbushZone,
  BasemapStyle,
  FixedRadar,
  GeocodedPlace,
  Language,
  LatLng,
  LiveReport,
  RadarVerificationStatus,
  RouteOption,
  TimeOfDayFilter,
  VehicleClass,
} from "@/types/triq";

export type SelectedPopupTarget =
  | { kind: "fixed"; id: string; lat: number; lng: number }
  | { kind: "live"; id: string; lat: number; lng: number }
  | { kind: "ambush"; id: string; lat: number; lng: number };

export interface MapFocusCommand {
  target: SelectedPopupTarget;
  nonce: number;
}

export interface MapViewportCommand {
  type: "zoom_in" | "zoom_out" | "fly_to" | "reset_north";
  lat?: number;
  lng?: number;
  zoom?: number;
  nonce: number;
}

interface TacticalMapProps {
  basemap: BasemapStyle;
  is3D?: boolean;
  onBearingChange?: (bearingDeg: number) => void;
  routes: RouteOption[];
  selectedRouteIndex: number;
  onSelectRouteIndex: (idx: number) => void;
  originPlace: GeocodedPlace | null;
  destinationPlace: GeocodedPlace | null;
  fixedRadars: FixedRadar[];
  liveReports: LiveReport[];
  ambushZones: AmbushZone[];
  showFixed: boolean;
  showLive: boolean;
  showAmbush: boolean;
  timeFilter: TimeOfDayFilter;
  isPickingLocation: boolean;
  onPickMapLocation: (coords: LatLng) => void;
  darijaPreviewPlace: GeocodedPlace | null;
  userLocation: LatLng | null;
  focusCommand: MapFocusCommand | null;
  viewportCommand: MapViewportCommand | null;
  coPilotActive?: boolean;
  coPilotPosition?: LatLng | null;
  coPilotHeading?: number | null;
  coPilotAutoFollow?: boolean;
  skipInitialRouteFit?: boolean;
  vehicleClass?: VehicleClass;
  onVoteReport: (id: string, action: "confirm" | "gone") => Promise<void>;
  nowMs: number;
  t: Translations;
  language: Language;
}

const AMBUSH_SOURCE_ID = "triq-ambush-source";
const AMBUSH_FILL_LAYER_ID = "triq-ambush-fill";
const AMBUSH_LINE_LAYER_ID = "triq-ambush-line";
const ALT_ROUTE_SOURCE_ID = "triq-alt-route-source";
const ALT_ROUTE_LAYER_ID = "triq-alt-route-line";
const PRIMARY_ROUTE_SOURCE_ID = "triq-primary-route-source";
const PRIMARY_ROUTE_GLOW_LAYER_ID = "triq-primary-route-glow";
const PRIMARY_ROUTE_CASING_LAYER_ID = "triq-primary-route-casing";
const PRIMARY_ROUTE_CORE_LAYER_ID = "triq-primary-route-core";
const ROUTE_CHEVRON_SOURCE_ID = "triq-route-chevron-source";
const ROUTE_CHEVRON_LAYER_ID = "triq-route-chevrons";
const COPILOT_CONE_SOURCE_ID = "triq-copilot-cone-source";
const COPILOT_CONE_LAYER_ID = "triq-copilot-cone-fill";
const CHEVRON_IMAGE_ID = "triq-chevron";

const CAMERA_GLYPH = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>`;

const LIVE_ICON_META: Record<
  LiveReport["type"],
  { bg: string; glyph: string }
> = {
  mobile_radar: {
    bg: "#ef4444",
    glyph: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/><path d="M4 6h.01"/><path d="M2.29 9.62A10 10 0 1 0 21.31 8.35"/><path d="M16.24 7.76A6 6 0 1 0 8.23 16.67"/><path d="M12 18h.01"/><path d="M17.99 11.66A6 6 0 0 1 15.77 16.67"/><circle cx="12" cy="12" r="2"/><path d="m13.41 10.59 5.66-5.66"/></svg>`,
  },
  tourelle: {
    bg: "#dc2626",
    glyph: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/></svg>`,
  },
  autonomous: {
    bg: "#dc2626",
    glyph: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/></svg>`,
  },
  red_light: {
    bg: "#ef4444",
    glyph: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9.3 6.2 2.7-3 2.7 3"/><path d="M5 17h14"/><path d="M6.2 17 8.5 7h7l2.3 10"/></svg>`,
  },
  unmarked_car: {
    bg: "#b91c1c",
    glyph: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>`,
  },
  average_speed: {
    bg: "#dc2626",
    glyph: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>`,
  },
  checkpoint: {
    bg: "#d97706",
    glyph: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>`,
  },
  traffic: {
    bg: "#ea580c",
    glyph: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>`,
  },
  hazard: {
    bg: "#ca8a04",
    glyph: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
  },
};

function checkWebGLAvailability(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const canvas = document.createElement("canvas");
    const ctx =
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false });
    return Boolean(ctx);
  } catch {
    return false;
  }
}

function createAnchoredShell(headHtml: string, stemColor: string): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.style.cssText =
    "display:flex;flex-direction:column;align-items:center;cursor:pointer;user-select:none;transition:transform 160ms cubic-bezier(0.16,1,0.3,1);";
  wrap.innerHTML = `${headHtml}
    <div style="width:1.5px;height:7px;background:${stemColor};opacity:0.85;"></div>
    <div style="width:10px;height:4px;border-radius:9999px;background:rgba(0,0,0,0.65);box-shadow:0 0 4px rgba(0,0,0,0.75);"></div>`;
  return wrap;
}

function createFixedRadarEl(
  speedLimit?: number,
  verificationStatus?: RadarVerificationStatus,
): HTMLDivElement {
  const isOsm = verificationStatus === "osm_verified";
  const isLufop = verificationStatus === "lufop_verified";
  const borderColor = isOsm
    ? "rgba(59,130,246,0.8)"
    : isLufop
      ? "rgba(16,185,129,0.8)"
      : "rgba(255,255,255,0.22)";
  const iconColor = isOsm ? "#60a5fa" : isLufop ? "#34d399" : "#a1a1aa";
  const stemColor = isOsm ? "#3b82f6" : isLufop ? "#10b981" : "#71717a";

  const head =
    typeof speedLimit === "number"
      ? `<div style="display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 7px;border-radius:9999px;background:rgba(14,14,18,0.94);border:1px solid ${borderColor};color:#f4f4f5;box-shadow:inset 0 1px 0 rgba(255,255,255,0.08),0 4px 12px rgba(0,0,0,0.65);font-variant-numeric:tabular-nums;">
           <span style="color:${iconColor};display:flex;align-items:center;">${CAMERA_GLYPH}</span>
           <span style="font-size:10px;font-weight:700;line-height:1;">${speedLimit}</span>
         </div>`
      : `<div style="width:22px;height:22px;border-radius:9999px;background:rgba(14,14,18,0.94);border:1px solid ${borderColor};color:${iconColor};display:flex;align-items:center;justify-content:center;box-shadow:inset 0 1px 0 rgba(255,255,255,0.08),0 4px 12px rgba(0,0,0,0.65);">
           ${CAMERA_GLYPH}
         </div>`;

  return createAnchoredShell(head, stemColor);
}

function createLiveReportEl(report: LiveReport): HTMLDivElement {
  const { bg, glyph } = LIVE_ICON_META[report.type];
  const ring =
    report.source === "waze_live"
      ? "border:1.5px solid #38bdf8;"
      : "border:1.5px solid rgba(255,255,255,0.24);";
  const head = `<div style="width:28px;height:28px;border-radius:9px;background:${bg};${ring}color:#ffffff;display:flex;align-items:center;justify-content:center;box-shadow:inset 0 1px 0 rgba(255,255,255,0.22),0 6px 16px rgba(0,0,0,0.7);">
    ${glyph}
  </div>`;
  return createAnchoredShell(head, bg);
}

function createAmbushPillEl(probability: number): HTMLDivElement {
  const el = document.createElement("div");
  el.style.cssText =
    "display:inline-flex;align-items:center;justify-content:center;padding:2px 7px;border-radius:9999px;background:rgba(14,14,18,0.92);border:1px solid rgba(217,119,6,0.5);color:#fbbf24;font-size:10px;font-weight:600;line-height:1.1;font-variant-numeric:tabular-nums;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,0.55);";
  el.textContent = `${probability}%`;
  return el;
}

function createEndpointEl(label: "A" | "B"): HTMLDivElement {
  const bg = label === "A" ? "#18181b" : "#3b82f6";
  const border = label === "A" ? "#e4e4e7" : "#ffffff";
  const head = `<div style="width:26px;height:26px;border-radius:9999px;background:${bg};border:2px solid ${border};color:#ffffff;font-weight:700;font-size:11px;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 16px rgba(0,0,0,0.7);">
    ${label}
  </div>`;
  return createAnchoredShell(head, border);
}

function createDriverPuckEl(headingDeg: number | null): HTMLDivElement {
  const rotation =
    typeof headingDeg === "number" && Number.isFinite(headingDeg)
      ? Math.round(headingDeg)
      : 0;
  const el = document.createElement("div");
  el.style.cssText =
    "width:38px;height:38px;display:flex;align-items:center;justify-content:center;pointer-events:none;";
  el.innerHTML = `<div style="width:32px;height:32px;border-radius:9999px;background:linear-gradient(180deg,#60a5fa 0%,#2563eb 100%);border:2px solid #ffffff;box-shadow:0 0 0 6px rgba(59,130,246,0.22),0 8px 20px rgba(0,0,0,0.75);display:flex;align-items:center;justify-content:center;transform:rotate(${rotation}deg);transition:transform 160ms linear;">
    <svg width="15" height="15" viewBox="0 0 24 24" fill="#ffffff">
      <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z"/>
    </svg>
  </div>`;
  return el;
}

function ensureChevronImage(map: maplibregl.Map): void {
  if (map.hasImage(CHEVRON_IMAGE_ID)) return;
  const size = 24;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(6, 15);
  ctx.lineTo(12, 8);
  ctx.lineTo(18, 15);
  ctx.stroke();

  const imgData = ctx.getImageData(0, 0, size, size);
  map.addImage(CHEVRON_IMAGE_ID, {
    width: size,
    height: size,
    data: new Uint8Array(imgData.data.buffer),
  });
}

function emptyFeatureCollection(): GeoJSON.FeatureCollection {
  return { type: "FeatureCollection", features: [] };
}

export function TacticalMap({
  basemap,
  is3D = true,
  onBearingChange,
  routes,
  selectedRouteIndex,
  onSelectRouteIndex,
  originPlace,
  destinationPlace,
  fixedRadars,
  liveReports,
  ambushZones,
  showFixed,
  showLive,
  showAmbush,
  timeFilter,
  isPickingLocation,
  onPickMapLocation,
  darijaPreviewPlace,
  userLocation,
  focusCommand,
  viewportCommand,
  coPilotActive = false,
  coPilotPosition = null,
  coPilotHeading = null,
  coPilotAutoFollow = true,
  skipInitialRouteFit = false,
  vehicleClass = "car",
  onVoteReport,
  nowMs,
  t,
  language,
}: TacticalMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);

  const fixedMarkersRef = useRef<maplibregl.Marker[]>([]);
  const liveMarkersRef = useRef<maplibregl.Marker[]>([]);
  const ambushMarkersRef = useRef<maplibregl.Marker[]>([]);
  const endpointMarkersRef = useRef<maplibregl.Marker[]>([]);
  const overlayMarkersRef = useRef<maplibregl.Marker[]>([]);
  const driverMarkerRef = useRef<maplibregl.Marker | null>(null);

  const animFrameRef = useRef<number | null>(null);
  const animatedRouteKeyRef = useRef<string>("");
  const skippedFirstFitRef = useRef<boolean>(false);
  const didInitialCoPilotZoomRef = useRef<boolean>(false);
  const savedCameraBeforeCoPilotRef = useRef<{
    center: [number, number];
    zoom: number;
    pitch: number;
    bearing: number;
  } | null>(null);
  const fallbackAppliedBasemapRef = useRef<string | null>(null);

  const [webglSupported] = useState<boolean>(() => checkWebGLAvailability());
  const [mapReady, setMapReady] = useState<boolean>(false);
  const [styleRevision, setStyleRevision] = useState<number>(0);

  const [popupContainer] = useState<HTMLDivElement | null>(() =>
    typeof document !== "undefined" ? document.createElement("div") : null,
  );
  const [selectedPopup, setSelectedPopup] =
    useState<SelectedPopupTarget | null>(null);
  const [votingId, setVotingId] = useState<string | null>(null);

  // Refs synced with latest callbacks/props for MapLibre event handlers
  const onPickRef = useRef(onPickMapLocation);
  const isPickingRef = useRef(isPickingLocation);
  const onSelectRouteRef = useRef(onSelectRouteIndex);
  const onBearingChangeRef = useRef(onBearingChange);

  useEffect(() => {
    onPickRef.current = onPickMapLocation;
    isPickingRef.current = isPickingLocation;
    onSelectRouteRef.current = onSelectRouteIndex;
    onBearingChangeRef.current = onBearingChange;
  }, [
    onPickMapLocation,
    isPickingLocation,
    onSelectRouteIndex,
    onBearingChange,
  ]);

  // Ref snapshot used whenever style reloads to immediately repopulate GeoJSON sources
  const geoJsonSnapshotRef = useRef<{
    ambush: GeoJSON.FeatureCollection;
    altRoutes: GeoJSON.FeatureCollection;
    primaryRoute: GeoJSON.FeatureCollection;
    chevrons: GeoJSON.FeatureCollection;
    copilotCone: GeoJSON.FeatureCollection;
  }>({
    ambush: emptyFeatureCollection(),
    altRoutes: emptyFeatureCollection(),
    primaryRoute: emptyFeatureCollection(),
    chevrons: emptyFeatureCollection(),
    copilotCone: emptyFeatureCollection(),
  });

  function installOverlayLayers(map: maplibregl.Map) {
    ensureChevronImage(map);
    const snap = geoJsonSnapshotRef.current;

    if (!map.getSource(AMBUSH_SOURCE_ID)) {
      map.addSource(AMBUSH_SOURCE_ID, { type: "geojson", data: snap.ambush });
    }
    if (!map.getLayer(AMBUSH_FILL_LAYER_ID)) {
      map.addLayer({
        id: AMBUSH_FILL_LAYER_ID,
        type: "fill",
        source: AMBUSH_SOURCE_ID,
        paint: {
          "fill-color": "#d97706",
          "fill-opacity": ["coalesce", ["get", "fillOpacity"], 0.12],
        },
      });
    }
    if (!map.getLayer(AMBUSH_LINE_LAYER_ID)) {
      map.addLayer({
        id: AMBUSH_LINE_LAYER_ID,
        type: "line",
        source: AMBUSH_SOURCE_ID,
        paint: {
          "line-color": "#f59e0b",
          "line-width": 1.4,
          "line-opacity": 0.5,
          "line-dasharray": [3, 3],
        },
      });
    }

    if (!map.getSource(ALT_ROUTE_SOURCE_ID)) {
      map.addSource(ALT_ROUTE_SOURCE_ID, {
        type: "geojson",
        data: snap.altRoutes,
      });
    }
    if (!map.getLayer(ALT_ROUTE_LAYER_ID)) {
      map.addLayer({
        id: ALT_ROUTE_LAYER_ID,
        type: "line",
        source: ALT_ROUTE_SOURCE_ID,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#52525b",
          "line-width": 3.5,
          "line-opacity": 0.72,
          "line-dasharray": [2.2, 2.2],
        },
      });
    }

    if (!map.getSource(PRIMARY_ROUTE_SOURCE_ID)) {
      map.addSource(PRIMARY_ROUTE_SOURCE_ID, {
        type: "geojson",
        data: snap.primaryRoute,
      });
    }
    if (!map.getLayer(PRIMARY_ROUTE_GLOW_LAYER_ID)) {
      map.addLayer({
        id: PRIMARY_ROUTE_GLOW_LAYER_ID,
        type: "line",
        source: PRIMARY_ROUTE_SOURCE_ID,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#3b82f6",
          "line-width": 14,
          "line-opacity": 0.16,
          "line-blur": 6,
        },
      });
    }
    if (!map.getLayer(PRIMARY_ROUTE_CASING_LAYER_ID)) {
      map.addLayer({
        id: PRIMARY_ROUTE_CASING_LAYER_ID,
        type: "line",
        source: PRIMARY_ROUTE_SOURCE_ID,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#09090b",
          "line-width": 9,
          "line-opacity": 0.85,
        },
      });
    }
    if (!map.getLayer(PRIMARY_ROUTE_CORE_LAYER_ID)) {
      map.addLayer({
        id: PRIMARY_ROUTE_CORE_LAYER_ID,
        type: "line",
        source: PRIMARY_ROUTE_SOURCE_ID,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#3b82f6",
          "line-width": 4.5,
          "line-opacity": 0.98,
        },
      });
    }

    if (!map.getSource(ROUTE_CHEVRON_SOURCE_ID)) {
      map.addSource(ROUTE_CHEVRON_SOURCE_ID, {
        type: "geojson",
        data: snap.chevrons,
      });
    }
    if (!map.getLayer(ROUTE_CHEVRON_LAYER_ID)) {
      map.addLayer({
        id: ROUTE_CHEVRON_LAYER_ID,
        type: "symbol",
        source: ROUTE_CHEVRON_SOURCE_ID,
        layout: {
          "icon-image": CHEVRON_IMAGE_ID,
          "icon-size": 0.58,
          "icon-rotate": ["get", "bearing"],
          "icon-rotation-alignment": "map",
          "icon-pitch-alignment": "map",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
        paint: {
          "icon-opacity": 0.92,
        },
      });
    }

    if (!map.getSource(COPILOT_CONE_SOURCE_ID)) {
      map.addSource(COPILOT_CONE_SOURCE_ID, {
        type: "geojson",
        data: snap.copilotCone,
      });
    }
    if (!map.getLayer(COPILOT_CONE_LAYER_ID)) {
      map.addLayer({
        id: COPILOT_CONE_LAYER_ID,
        type: "fill",
        source: COPILOT_CONE_SOURCE_ID,
        paint: {
          "fill-color": "#3b82f6",
          "fill-opacity": 0.14,
        },
      });
    }
  }

  // Initialize MapLibre GL JS 3D WebGL canvas
  useEffect(() => {
    if (!webglSupported || !containerRef.current || mapRef.current) return;

    let disposed = false;
    let map: maplibregl.Map;
    try {
      maplibregl.setWorkerUrl("/maplibre-gl-worker.js");
      map = new maplibregl.Map({
        container: containerRef.current,
        style: {
          version: 8,
          sources: {},
          layers: [
            {
              id: "background",
              type: "background",
              paint: {
                "background-color": basemap === "light" ? "#E2E8F0" : "#09090B",
              },
            },
          ],
        },
        center: [-3.2, 34.88],
        zoom: 8.2,
        pitch: is3D ? 52 : 0,
        bearing: is3D ? -12 : 0,
        maxPitch: 75,
        attributionControl: false,
      });
    } catch {
      return;
    }

    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "bottom-right",
    );
    if (window.innerWidth < 768) {
      map
        .getContainer()
        .querySelector(".maplibregl-ctrl-attrib.maplibregl-compact-show")
        ?.classList.remove("maplibregl-compact-show");
    }

    const popup = new maplibregl.Popup({
      className: "triq-ml-popup",
      closeButton: true,
      closeOnClick: true,
      maxWidth: "310px",
      offset: 24,
    });
    if (popupContainer) {
      popup.setDOMContent(popupContainer);
    }
    popup.on("close", () => {
      setSelectedPopup(null);
    });
    popupRef.current = popup;

    map.on("style.load", () => {
      if (disposed) return;
      installOverlayLayers(map);
      setStyleRevision((r) => r + 1);
    });

    map.on("load", () => {
      if (disposed) return;
      installOverlayLayers(map);
      setMapReady(true);
    });

    map.on("rotate", () => {
      onBearingChangeRef.current?.(map.getBearing());
    });

    map.on("click", (e) => {
      if (isPickingRef.current) {
        onPickRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng });
        return;
      }

      const clickableLayers = [
        ALT_ROUTE_LAYER_ID,
        AMBUSH_FILL_LAYER_ID,
      ].filter((id) => Boolean(map.getLayer(id)));

      if (clickableLayers.length > 0) {
        const hit = map.queryRenderedFeatures(e.point, {
          layers: clickableLayers,
        });
        const alt = hit.find((f) => f.layer.id === ALT_ROUTE_LAYER_ID);
        if (alt && typeof alt.properties?.routeIndex === "number") {
          onSelectRouteRef.current(alt.properties.routeIndex);
          return;
        }
        const ambush = hit.find((f) => f.layer.id === AMBUSH_FILL_LAYER_ID);
        if (ambush && typeof ambush.properties?.zoneId === "string") {
          setSelectedPopup({
            kind: "ambush",
            id: ambush.properties.zoneId,
            lat: Number(ambush.properties.lat ?? e.lngLat.lat),
            lng: Number(ambush.properties.lng ?? e.lngLat.lng),
          });
        }
      }
    });

    map.on("error", (ev) => {
      const msg = String(ev?.error?.message ?? "");
      const srcId = (ev as { sourceId?: string } | undefined)?.sourceId;
      if (
        fallbackAppliedBasemapRef.current !== basemap &&
        (srcId === "openmaptiles" ||
          /styles\/(dark|positron)|failed to load style/i.test(msg))
      ) {
        fallbackAppliedBasemapRef.current = basemap;
        map.setStyle(buildRasterFallbackStyle(basemap, is3D), { diff: false });
      }
    });

    mapRef.current = map;

    return () => {
      disposed = true;
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      fixedMarkersRef.current.forEach((m) => m.remove());
      liveMarkersRef.current.forEach((m) => m.remove());
      ambushMarkersRef.current.forEach((m) => m.remove());
      endpointMarkersRef.current.forEach((m) => m.remove());
      overlayMarkersRef.current.forEach((m) => m.remove());
      driverMarkerRef.current?.remove();
      popup.remove();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglSupported]);

  // Swap Basemap Style cleanly (OpenFreeMap 3D Vector vs Satellite vs Daylight)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    let cancelled = false;
    fallbackAppliedBasemapRef.current = null;

    async function applyBasemap() {
      const { style, usedFallback } = await fetchAndBuildBasemapStyle(
        basemap,
        is3D,
      );
      if (cancelled || !mapRef.current) return;
      if (usedFallback) {
        fallbackAppliedBasemapRef.current = basemap;
      }
      mapRef.current.setStyle(style, { diff: false });
    }

    void applyBasemap();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basemap]);

  // Toggle 3D Terrain / Extruded Buildings / Pitch dynamically without style reload
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    if (map.getSource("terrain-dem")) {
      map.setTerrain(
        is3D ? { source: "terrain-dem", exaggeration: 1.45 } : null,
      );
    }
    if (map.getLayer("buildings-3d")) {
      map.setLayoutProperty(
        "buildings-3d",
        "visibility",
        is3D ? "visible" : "none",
      );
    }
    if (typeof map.setSky === "function") {
      if (is3D) {
        map.setSky(getSkySpec(basemap));
      } else {
        map.setSky({ "atmosphere-blend": 0 });
      }
    }

    if (!coPilotActive) {
      map.easeTo({
        pitch: is3D ? 52 : 0,
        ...(is3D ? {} : { bearing: 0 }),
        duration: 550,
      });
    }
  }, [is3D, basemap, styleRevision, coPilotActive]);

  // Pick-on-map crosshair cursor
  useEffect(() => {
    const map = mapRef.current;
    const el = containerRef.current;
    if (!el) return;
    if (isPickingLocation) {
      el.classList.add("cursor-crosshair");
      map?.getCanvasContainer().classList.add("cursor-crosshair");
    } else {
      el.classList.remove("cursor-crosshair");
      map?.getCanvasContainer().classList.remove("cursor-crosshair");
    }
  }, [isPickingLocation]);

  // Sync Routes + Smooth 700ms Animated Draw + A/B Endpoint Markers
  const routeKey = routes
    .map((r) => `${r.id}:${r.coordinates.length}`)
    .join("|");

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Clear A/B markers
    endpointMarkersRef.current.forEach((m) => m.remove());
    endpointMarkersRef.current = [];

    if (originPlace) {
      endpointMarkersRef.current.push(
        new maplibregl.Marker({
          element: createEndpointEl("A"),
          anchor: "bottom",
        })
          .setLngLat([originPlace.lng, originPlace.lat])
          .addTo(map),
      );
    }
    if (destinationPlace) {
      endpointMarkersRef.current.push(
        new maplibregl.Marker({
          element: createEndpointEl("B"),
          anchor: "bottom",
        })
          .setLngLat([destinationPlace.lng, destinationPlace.lat])
          .addTo(map),
      );
    }

    const altFeatures: GeoJSON.Feature[] = [];
    routes.forEach((route, idx) => {
      if (idx === selectedRouteIndex || route.coordinates.length < 2) return;
      altFeatures.push({
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: route.coordinates.map((c) => [c.lng, c.lat]),
        },
        properties: { routeIndex: idx },
      });
    });

    const altCol: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: altFeatures,
    };
    geoJsonSnapshotRef.current.altRoutes = altCol;
    (
      map.getSource(ALT_ROUTE_SOURCE_ID) as maplibregl.GeoJSONSource | undefined
    )?.setData(altCol);

    const activeRoute = routes[selectedRouteIndex];
    if (!activeRoute || activeRoute.coordinates.length < 2) {
      geoJsonSnapshotRef.current.primaryRoute = emptyFeatureCollection();
      geoJsonSnapshotRef.current.chevrons = emptyFeatureCollection();
      (
        map.getSource(PRIMARY_ROUTE_SOURCE_ID) as
          | maplibregl.GeoJSONSource
          | undefined
      )?.setData(emptyFeatureCollection());
      (
        map.getSource(ROUTE_CHEVRON_SOURCE_ID) as
          | maplibregl.GeoJSONSource
          | undefined
      )?.setData(emptyFeatureCollection());
      return;
    }

    const allChevrons = buildRouteChevronFeatures(activeRoute.coordinates);
    const fullPrimaryCol: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: activeRoute.coordinates.map((c) => [c.lng, c.lat]),
          },
          properties: {},
        },
      ],
    };
    const fullChevronCol: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: allChevrons,
    };

    const currentAnimKey = `${activeRoute.id}:${selectedRouteIndex}`;
    const shouldAnimate = animatedRouteKeyRef.current !== currentAnimKey;
    animatedRouteKeyRef.current = currentAnimKey;

    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    if (!shouldAnimate) {
      geoJsonSnapshotRef.current.primaryRoute = fullPrimaryCol;
      geoJsonSnapshotRef.current.chevrons = fullChevronCol;
      (
        map.getSource(PRIMARY_ROUTE_SOURCE_ID) as
          | maplibregl.GeoJSONSource
          | undefined
      )?.setData(fullPrimaryCol);
      (
        map.getSource(ROUTE_CHEVRON_SOURCE_ID) as
          | maplibregl.GeoJSONSource
          | undefined
      )?.setData(fullChevronCol);
      return;
    }

    const startTime = performance.now();
    const durationMs = 700;

    function tick(now: number) {
      const m = mapRef.current;
      if (!m) return;
      const rawT = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - rawT, 3);
      const sliced = slicePolylineByProgress(activeRoute.coordinates, eased);

      const primarySrc = m.getSource(PRIMARY_ROUTE_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      const chevronSrc = m.getSource(ROUTE_CHEVRON_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;

      const sliceCol: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features:
          sliced.length >= 2
            ? [
                {
                  type: "Feature",
                  geometry: {
                    type: "LineString",
                    coordinates: sliced.map((c) => [c.lng, c.lat]),
                  },
                  properties: {},
                },
              ]
            : [],
      };
      geoJsonSnapshotRef.current.primaryRoute = sliceCol;
      primarySrc?.setData(sliceCol);

      if (rawT >= 1) {
        geoJsonSnapshotRef.current.chevrons = fullChevronCol;
        chevronSrc?.setData(fullChevronCol);
        animFrameRef.current = null;
      } else {
        const partialCount = Math.floor(allChevrons.length * eased);
        const partialChevrons: GeoJSON.FeatureCollection = {
          type: "FeatureCollection",
          features: allChevrons.slice(0, partialCount),
        };
        geoJsonSnapshotRef.current.chevrons = partialChevrons;
        chevronSrc?.setData(partialChevrons);
        animFrameRef.current = requestAnimationFrame(tick);
      }
    }

    animFrameRef.current = requestAnimationFrame(tick);

    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [routes, selectedRouteIndex, originPlace, destinationPlace, styleRevision]);

  // Fit 3D Perspective Camera on newly loaded routes
  useEffect(() => {
    const map = mapRef.current;
    const active = routes[0];
    if (!map || !mapReady || !active || active.coordinates.length < 2) return;

    if (skipInitialRouteFit && !skippedFirstFitRef.current) {
      skippedFirstFitRef.current = true;
      return;
    }

    const bounds = new maplibregl.LngLatBounds();
    for (const c of active.coordinates) {
      bounds.extend([c.lng, c.lat]);
    }
    const isDesktop = window.innerWidth >= 768;
    const isRtl = language === "dar";
    const bearing = is3D ? computePolylineBearing(active.coordinates) : 0;

    map.fitBounds(bounds, {
      padding: isDesktop
        ? {
            top: 48,
            bottom: 48,
            left: isRtl ? 56 : 404,
            right: isRtl ? 404 : 56,
          }
        : { top: 88, bottom: 220, left: 24, right: 24 },
      pitch: is3D ? 55 : 0,
      bearing,
      maxZoom: 13,
      duration: 950,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, mapReady]);

  // Render Ambush Zones (terrain-draped polygons + centroid % pills)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    ambushMarkersRef.current.forEach((m) => m.remove());
    ambushMarkersRef.current = [];

    if (!showAmbush) {
      geoJsonSnapshotRef.current.ambush = emptyFeatureCollection();
      (
        map.getSource(AMBUSH_SOURCE_ID) as maplibregl.GeoJSONSource | undefined
      )?.setData(emptyFeatureCollection());
      return;
    }

    const features: GeoJSON.Feature[] = [];
    for (const zone of ambushZones) {
      const prob = zone.probabilities[timeFilter];
      features.push({
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: makeGeoJsonCirclePolygon(
            zone.lat,
            zone.lng,
            zone.radiusMeters,
          ),
        },
        properties: {
          zoneId: zone.id,
          lat: zone.lat,
          lng: zone.lng,
          fillOpacity: Math.min(0.2, Math.max(0.07, (prob / 100) * 0.2)),
        },
      });

      const el = createAmbushPillEl(prob);
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        setSelectedPopup({
          kind: "ambush",
          id: zone.id,
          lat: zone.lat,
          lng: zone.lng,
        });
      });

      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([zone.lng, zone.lat])
        .addTo(map);
      ambushMarkersRef.current.push(marker);
    }

    const col: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features,
    };
    geoJsonSnapshotRef.current.ambush = col;
    (
      map.getSource(AMBUSH_SOURCE_ID) as maplibregl.GeoJSONSource | undefined
    )?.setData(col);
  }, [ambushZones, showAmbush, timeFilter, styleRevision]);

  // Render Fixed Speed Cameras with 3D anchored stems
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    fixedMarkersRef.current.forEach((m) => m.remove());
    fixedMarkersRef.current = [];
    if (!showFixed) return;

    for (const radar of fixedRadars) {
      const effectiveSpeed = adjustSpeedLimitForVehicle(
        radar.speedLimit,
        vehicleClass,
      );
      const status: RadarVerificationStatus =
        radar.verificationStatus ??
        (radar.source === "osm"
          ? "osm_verified"
          : radar.source === "lufop"
            ? "lufop_verified"
            : "community_estimate");

      const el = createFixedRadarEl(effectiveSpeed, status);
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        setSelectedPopup({
          kind: "fixed",
          id: radar.id,
          lat: radar.lat,
          lng: radar.lng,
        });
      });

      const marker = new maplibregl.Marker({
        element: el,
        anchor: "bottom",
        pitchAlignment: "viewport",
        rotationAlignment: "viewport",
      })
        .setLngLat([radar.lng, radar.lat])
        .addTo(map);
      fixedMarkersRef.current.push(marker);
    }
  }, [fixedRadars, showFixed, vehicleClass]);

  // Render Live Reports (Community, Telegram, and optional Waze read-only)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    liveMarkersRef.current.forEach((m) => m.remove());
    liveMarkersRef.current = [];
    if (!showLive) return;

    for (const report of liveReports) {
      const el = createLiveReportEl(report);
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        setSelectedPopup({
          kind: "live",
          id: report.id,
          lat: report.lat,
          lng: report.lng,
        });
      });

      const marker = new maplibregl.Marker({
        element: el,
        anchor: "bottom",
        pitchAlignment: "viewport",
        rotationAlignment: "viewport",
      })
        .setLngLat([report.lng, report.lat])
        .addTo(map);
      liveMarkersRef.current.push(marker);
    }
  }, [liveReports, showLive]);

  // Render Darija Preview Pin & User GPS Pin
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    overlayMarkersRef.current.forEach((m) => m.remove());
    overlayMarkersRef.current = [];

    if (userLocation) {
      const gpsEl = document.createElement("div");
      gpsEl.style.cssText =
        "width:14px;height:14px;border-radius:9999px;background:#3b82f6;border:2px solid #ffffff;box-shadow:0 0 0 4px rgba(59,130,246,0.28);";
      overlayMarkersRef.current.push(
        new maplibregl.Marker({ element: gpsEl, anchor: "center" })
          .setLngLat([userLocation.lng, userLocation.lat])
          .addTo(map),
      );
    }

    if (darijaPreviewPlace) {
      const previewEl = document.createElement("div");
      previewEl.style.cssText =
        "position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;";
      previewEl.innerHTML = `<span style="position:absolute;inset:0;border-radius:9999px;background:rgba(59,130,246,0.22);border:1px solid rgba(59,130,246,0.55);"></span>
        <div style="width:12px;height:12px;border-radius:9999px;background:#3b82f6;border:2px solid #ffffff;"></div>`;
      overlayMarkersRef.current.push(
        new maplibregl.Marker({ element: previewEl, anchor: "center" })
          .setLngLat([darijaPreviewPlace.lng, darijaPreviewPlace.lat])
          .addTo(map),
      );
      map.flyTo({
        center: [darijaPreviewPlace.lng, darijaPreviewPlace.lat],
        zoom: 13.5,
        pitch: is3D ? 56 : 0,
        duration: 750,
      });
    }
  }, [darijaPreviewPlace, userLocation, is3D]);

  // Fly to focused hazard from Route X-Ray Timeline
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCommand) return;
    const { target } = focusCommand;
    map.flyTo({
      center: [target.lng, target.lat],
      zoom: Math.max(map.getZoom(), 13.5),
      pitch: is3D ? Math.max(map.getPitch(), 52) : 0,
      duration: 700,
    });
    setSelectedPopup(target);
  }, [focusCommand, is3D]);

  // Handle Zoom +/- / FlyTo / Compass Reset commands
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !viewportCommand) return;
    if (viewportCommand.type === "zoom_in") {
      map.zoomIn({ duration: 250 });
    } else if (viewportCommand.type === "zoom_out") {
      map.zoomOut({ duration: 250 });
    } else if (viewportCommand.type === "reset_north") {
      map.easeTo({
        bearing: 0,
        pitch: is3D ? 52 : 0,
        duration: 450,
      });
    } else if (
      viewportCommand.type === "fly_to" &&
      typeof viewportCommand.lat === "number" &&
      typeof viewportCommand.lng === "number"
    ) {
      map.flyTo({
        center: [viewportCommand.lng, viewportCommand.lat],
        zoom: viewportCommand.zoom ?? 13.5,
        pitch: is3D ? 54 : 0,
        duration: 750,
      });
    }
  }, [viewportCommand, is3D]);

  // Tesla / CarPlay 3D Co-Pilot Chase Camera & Forward Radar Range Cone
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!coPilotActive || !coPilotPosition) {
      driverMarkerRef.current?.remove();
      driverMarkerRef.current = null;
      geoJsonSnapshotRef.current.copilotCone = emptyFeatureCollection();
      (
        map.getSource(COPILOT_CONE_SOURCE_ID) as
          | maplibregl.GeoJSONSource
          | undefined
      )?.setData(emptyFeatureCollection());

      if (didInitialCoPilotZoomRef.current && savedCameraBeforeCoPilotRef.current) {
        const saved = savedCameraBeforeCoPilotRef.current;
        savedCameraBeforeCoPilotRef.current = null;
        didInitialCoPilotZoomRef.current = false;
        map.flyTo({
          center: saved.center,
          zoom: saved.zoom,
          pitch: is3D ? Math.max(saved.pitch, 48) : 0,
          bearing: saved.bearing,
          duration: 850,
        });
      } else {
        didInitialCoPilotZoomRef.current = false;
        savedCameraBeforeCoPilotRef.current = null;
      }
      return;
    }

    const heading =
      typeof coPilotHeading === "number" && Number.isFinite(coPilotHeading)
        ? coPilotHeading
        : map.getBearing();

    const coneCol: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: {
            type: "Polygon",
            coordinates: makeRadarRangeConePolygon(
              coPilotPosition.lat,
              coPilotPosition.lng,
              heading,
              520,
              32,
            ),
          },
          properties: {},
        },
      ],
    };
    geoJsonSnapshotRef.current.copilotCone = coneCol;
    (
      map.getSource(COPILOT_CONE_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined
    )?.setData(coneCol);

    if (!driverMarkerRef.current) {
      driverMarkerRef.current = new maplibregl.Marker({
        element: createDriverPuckEl(heading),
        anchor: "center",
        rotationAlignment: "map",
        pitchAlignment: "map",
      })
        .setLngLat([coPilotPosition.lng, coPilotPosition.lat])
        .addTo(map);
    } else {
      driverMarkerRef.current.setLngLat([
        coPilotPosition.lng,
        coPilotPosition.lat,
      ]);
      const inner = driverMarkerRef.current
        .getElement()
        .firstElementChild as HTMLElement | null;
      if (inner) {
        inner.style.transform = `rotate(${Math.round(heading)}deg)`;
      }
    }

    if (coPilotAutoFollow) {
      if (!didInitialCoPilotZoomRef.current) {
        const c = map.getCenter();
        savedCameraBeforeCoPilotRef.current = {
          center: [c.lng, c.lat],
          zoom: map.getZoom(),
          pitch: map.getPitch(),
          bearing: map.getBearing(),
        };
        didInitialCoPilotZoomRef.current = true;
        map.flyTo({
          center: [coPilotPosition.lng, coPilotPosition.lat],
          zoom: 16.2,
          pitch: 66,
          bearing: heading,
          duration: 900,
          essential: true,
        });
      } else {
        map.easeTo({
          center: [coPilotPosition.lng, coPilotPosition.lat],
          zoom: Math.max(map.getZoom(), 15.8),
          pitch: 66,
          bearing: heading,
          duration: 240,
          easing: (v: number) => v,
        });
      }
    }
  }, [
    coPilotActive,
    coPilotPosition,
    coPilotHeading,
    coPilotAutoFollow,
    is3D,
    styleRevision,
  ]);

  const resolvedPopupData = useMemo(() => {
    if (!selectedPopup) return null;
    if (selectedPopup.kind === "fixed") {
      const radar = fixedRadars.find((r) => r.id === selectedPopup.id);
      return radar ? { kind: "fixed" as const, radar } : null;
    }
    if (selectedPopup.kind === "live") {
      const report = liveReports.find((r) => r.id === selectedPopup.id);
      return report ? { kind: "live" as const, report } : null;
    }
    const zone = ambushZones.find((z) => z.id === selectedPopup.id);
    return zone ? { kind: "ambush" as const, zone } : null;
  }, [selectedPopup, fixedRadars, liveReports, ambushZones]);

  useEffect(() => {
    const map = mapRef.current;
    const popup = popupRef.current;
    if (!map || !popup) return;

    if (!resolvedPopupData || !selectedPopup) {
      popup.remove();
      return;
    }

    popup.setLngLat([selectedPopup.lng, selectedPopup.lat]).addTo(map);
  }, [resolvedPopupData, selectedPopup]);

  async function handleVote(id: string, action: "confirm" | "gone") {
    if (votingId) return;
    setVotingId(id);
    try {
      await onVoteReport(id, action);
    } finally {
      setVotingId(null);
    }
  }

  if (!webglSupported) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#09090B] p-6">
        <div className="triq-glass max-w-md rounded-2xl p-6 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-zinc-900 text-blue-400">
            <Compass className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <h2 className="text-[14px] font-semibold text-zinc-100">
            {t.webglUnavailableTitle}
          </h2>
          <p className="mt-1.5 text-[12px] leading-relaxed text-zinc-400">
            {t.webglUnavailableBody}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-[#09090B]">
      <div
        ref={containerRef}
        dir="ltr"
        className="h-full w-full outline-none"
      />

      {popupContainer &&
        resolvedPopupData &&
        createPortal(
          <div
            dir={language === "dar" ? "rtl" : "ltr"}
            className="min-w-[248px] max-w-[296px] p-3.5 text-zinc-100"
          >
            {resolvedPopupData.kind === "fixed" && (
              <div className="space-y-2.5">
                <div className="flex items-start gap-2.5 pr-4">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-700/80 bg-zinc-800/80 text-zinc-300">
                    <Camera className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium leading-tight text-zinc-100">
                      {resolvedPopupData.radar.name}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      {resolvedPopupData.radar.road} ·{" "}
                      {resolvedPopupData.radar.city}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                  {(() => {
                    const effectiveSpeed = adjustSpeedLimitForVehicle(
                      resolvedPopupData.radar.speedLimit,
                      vehicleClass,
                    );
                    return (
                      typeof effectiveSpeed === "number" && (
                        <span
                          dir="ltr"
                          className="tabular-nums rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[11px] font-semibold text-zinc-100"
                        >
                          {effectiveSpeed} km/h
                        </span>
                      )
                    );
                  })()}
                  {(() => {
                    const status: RadarVerificationStatus =
                      resolvedPopupData.radar.verificationStatus ??
                      (resolvedPopupData.radar.source === "osm"
                        ? "osm_verified"
                        : resolvedPopupData.radar.source === "lufop"
                          ? "lufop_verified"
                          : "community_estimate");
                    const badgeClass =
                      status === "osm_verified"
                        ? "border-blue-500/35 bg-blue-500/12 text-blue-300"
                        : status === "lufop_verified"
                          ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-300"
                          : "border-white/10 bg-zinc-900/80 text-zinc-400";
                    const label =
                      status === "osm_verified"
                        ? t.fixedRadarSourceOsm
                        : status === "lufop_verified"
                          ? t.fixedRadarSourceLufop
                          : t.fixedRadarSourceCurated;
                    return (
                      <>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${badgeClass}`}
                        >
                          {label}
                        </span>
                        <span className="font-mono rounded border border-white/10 bg-zinc-950 px-1.5 py-0.5 text-[9px] text-zinc-400">
                          {status}
                        </span>
                      </>
                    );
                  })()}
                </div>

                {resolvedPopupData.radar.direction && (
                  <p className="text-[11px] text-zinc-400">
                    {resolvedPopupData.radar.direction}
                  </p>
                )}
              </div>
            )}

            {resolvedPopupData.kind === "ambush" && (
              <div className="space-y-2.5">
                <div className="flex items-start gap-2.5 pr-4">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
                    <Flame className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium leading-tight text-zinc-100">
                      {language === "dar"
                        ? resolvedPopupData.zone.nameDar
                        : resolvedPopupData.zone.nameFr}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      {resolvedPopupData.zone.roadName}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-lg border border-amber-500/20 bg-amber-500/[0.06] px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-amber-300">
                      {resolvedPopupData.zone.dataOrigin === "historical_telemetry"
                        ? `${t.ambushTelemetryTag}${
                            typeof resolvedPopupData.zone.sampleCount === "number"
                              ? ` · ${resolvedPopupData.zone.sampleCount} ${t.ambushSamplesLabel}`
                              : ""
                          }`
                        : t.ambushEstimationTag}
                    </span>
                    <span className="tabular-nums text-[12px] font-semibold text-amber-300">
                      {resolvedPopupData.zone.probabilities[timeFilter]}%
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-400 tabular-nums">
                    {t.peakWindowLabel}: {resolvedPopupData.zone.peakWindow}
                  </div>
                  <p className="text-[11px] leading-relaxed text-zinc-300">
                    {language === "dar"
                      ? resolvedPopupData.zone.descriptionDar
                      : resolvedPopupData.zone.descriptionFr}
                  </p>
                </div>
              </div>
            )}

            {resolvedPopupData.kind === "live" && (
              <div className="space-y-2.5">
                <div className="flex items-start gap-2.5 pr-4">
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                      isRadarEnforcementType(resolvedPopupData.report.type)
                        ? "border-red-500/30 bg-red-500/15 text-red-400"
                        : "border-amber-500/30 bg-amber-500/15 text-amber-400"
                    }`}
                  >
                    <ReportTypeIcon type={resolvedPopupData.report.type} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wider ${
                          isRadarEnforcementType(resolvedPopupData.report.type)
                            ? "text-red-400"
                            : "text-amber-400"
                        }`}
                      >
                        {t.alertTypes[resolvedPopupData.report.type]}
                      </span>
                      {resolvedPopupData.report.source === "telegram" && (
                        <span className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                          {t.viaTelegramTag}
                        </span>
                      )}
                      {resolvedPopupData.report.source === "waze_live" && (
                        <span className="rounded border border-sky-500/35 bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">
                          {t.viaWazeTag}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[13px] font-medium leading-tight text-zinc-100">
                      {resolvedPopupData.report.locationLabel}
                    </div>
                  </div>
                </div>

                {resolvedPopupData.report.note && (
                  <p className="text-[12px] leading-relaxed text-zinc-300">
                    {resolvedPopupData.report.note}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-zinc-900/90 px-2.5 py-1.5 text-[11px]">
                  <span className="flex items-center gap-1.5 tabular-nums text-zinc-300">
                    <Clock className="h-3 w-3 text-zinc-400" strokeWidth={1.75} />
                    <span>
                      {t.ttlRemaining}{" "}
                      <strong className="font-medium text-zinc-100">
                        {formatCountdown(
                          resolvedPopupData.report.expiresAt,
                          nowMs,
                        )}
                      </strong>
                    </span>
                  </span>
                  {resolvedPopupData.report.speedLimit && (
                    <span
                      dir="ltr"
                      className="tabular-nums rounded border border-red-500/30 bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-300"
                    >
                      {resolvedPopupData.report.speedLimit} km/h
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] text-zinc-500">
                  <span>
                    {formatTimeAgo(
                      resolvedPopupData.report.createdAt,
                      nowMs,
                      language,
                    )}
                  </span>
                  <span className="inline-flex items-center gap-2.5 tabular-nums text-zinc-400">
                    <span className="inline-flex items-center gap-1">
                      <ThumbsUp className="h-3 w-3" strokeWidth={1.75} />
                      {resolvedPopupData.report.confirmations}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ThumbsDown className="h-3 w-3" strokeWidth={1.75} />
                      {resolvedPopupData.report.goneVotes}/3
                    </span>
                  </span>
                </div>

                {resolvedPopupData.report.source === "waze_live" ? (
                  <div className="rounded-lg border border-white/[0.08] bg-zinc-900/70 px-2.5 py-1.5 text-center text-[11px] text-zinc-400">
                    {t.wazeReadOnlyNote}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={votingId === resolvedPopupData.report.id}
                      onClick={() =>
                        handleVote(resolvedPopupData.report.id, "confirm")
                      }
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-zinc-800/90 px-2.5 py-1.5 text-[11px] font-medium text-zinc-100 transition hover:bg-zinc-700/80 disabled:opacity-50"
                    >
                      <ThumbsUp
                        className="h-3 w-3 text-emerald-400"
                        strokeWidth={1.75}
                      />
                      <span>{t.stillThereBtn}</span>
                      <span className="tabular-nums text-[10px] text-zinc-400">
                        +15m
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={votingId === resolvedPopupData.report.id}
                      onClick={() =>
                        handleVote(resolvedPopupData.report.id, "gone")
                      }
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50"
                    >
                      <ThumbsDown className="h-3 w-3" strokeWidth={1.75} />
                      <span>{t.goneBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>,
          popupContainer,
        )}
    </div>
  );
}
