"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Camera,
  Clock,
  Flame,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { ReportTypeIcon } from "@/components/ReportTypeIcon";
import { formatCountdown, formatTimeAgo } from "@/lib/format";
import type { Translations } from "@/lib/i18n";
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
  type: "zoom_in" | "zoom_out" | "fly_to";
  lat?: number;
  lng?: number;
  zoom?: number;
  nonce: number;
}

interface TacticalMapProps {
  basemap: BasemapStyle;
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

const TILE_CONFIGS: Record<
  BasemapStyle,
  { url: string; attribution: string; maxZoom: number }
> = {
  dark: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19,
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "&copy; Esri World Imagery",
    maxZoom: 18,
  },
  light: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19,
  },
};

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

function createFixedRadarIcon(
  speedLimit?: number,
  verificationStatus?: RadarVerificationStatus,
): L.DivIcon {
  const isOsm = verificationStatus === "osm_verified";
  const isLufop = verificationStatus === "lufop_verified";
  const borderColor = isOsm
    ? "rgba(59,130,246,0.75)"
    : isLufop
      ? "rgba(16,185,129,0.75)"
      : "rgba(255,255,255,0.22)";
  const iconColor = isOsm ? "#60a5fa" : isLufop ? "#34d399" : "#a1a1aa";

  if (typeof speedLimit === "number") {
    return L.divIcon({
      className: "",
      iconSize: [44, 22],
      iconAnchor: [22, 11],
      html: `<div style="display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 6px;border-radius:9999px;background:#18181b;border:1px solid ${borderColor};color:#e4e4e7;box-shadow:0 2px 6px rgba(0,0,0,0.65);font-variant-numeric:tabular-nums;">
        <span style="color:${iconColor};display:flex;align-items:center;">${CAMERA_GLYPH}</span>
        <span style="font-size:10px;font-weight:700;line-height:1;color:#f4f4f5;">${speedLimit}</span>
      </div>`,
    });
  }

  return L.divIcon({
    className: "",
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `<div style="width:22px;height:22px;border-radius:9999px;background:#18181b;border:1px solid ${borderColor};color:${isOsm ? "#60a5fa" : isLufop ? "#34d399" : "#d4d4d8"};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.65);">
      ${CAMERA_GLYPH}
    </div>`,
  });
}

function createLiveReportIcon(report: LiveReport): L.DivIcon {
  const { bg, glyph } = LIVE_ICON_META[report.type];
  return L.divIcon({
    className: "",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:8px;background:${bg};border:1.5px solid #09090b;color:#ffffff;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.65);">
      ${glyph}
    </div>`,
  });
}

function createAmbushIcon(probability: number): L.DivIcon {
  return L.divIcon({
    className: "",
    iconSize: [38, 18],
    iconAnchor: [19, 9],
    html: `<div style="display:inline-flex;align-items:center;justify-content:center;padding:2px 6px;border-radius:9999px;background:rgba(24,24,27,0.92);border:1px solid rgba(217,119,6,0.45);color:#fbbf24;font-size:10px;font-weight:600;line-height:1;font-variant-numeric:tabular-nums;box-shadow:0 1px 4px rgba(0,0,0,0.5);">
      ${probability}%
    </div>`,
  });
}

function createEndpointIcon(label: "A" | "B"): L.DivIcon {
  const bg = label === "A" ? "#18181b" : "#3b82f6";
  const border = label === "A" ? "#e4e4e7" : "#ffffff";
  return L.divIcon({
    className: "",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `<div style="width:24px;height:24px;border-radius:9999px;background:${bg};border:2px solid ${border};color:#ffffff;font-weight:700;font-size:11px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.6);">
      ${label}
    </div>`,
  });
}

function createDriverIcon(headingDeg: number | null): L.DivIcon {
  const rotation =
    typeof headingDeg === "number" && Number.isFinite(headingDeg)
      ? Math.round(headingDeg)
      : 0;
  return L.divIcon({
    className: "",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<div style="width:30px;height:30px;border-radius:9999px;background:#3b82f6;border:2px solid #ffffff;box-shadow:0 2px 10px rgba(0,0,0,0.65);display:flex;align-items:center;justify-content:center;transform:rotate(${rotation}deg);transition:transform 160ms linear;">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="#ffffff">
        <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z"/>
      </svg>
    </div>`,
  });
}


export function TacticalMap({
  basemap,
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
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routeGroupRef = useRef<L.LayerGroup | null>(null);
  const ambushGroupRef = useRef<L.LayerGroup | null>(null);
  const fixedGroupRef = useRef<L.LayerGroup | null>(null);
  const liveGroupRef = useRef<L.LayerGroup | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const driverGroupRef = useRef<L.LayerGroup | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const didInitialCoPilotZoomRef = useRef<boolean>(false);
  const skippedFirstFitRef = useRef<boolean>(false);
  const popupRef = useRef<L.Popup | null>(null);
  const [popupContainer] = useState<HTMLDivElement | null>(() =>
    typeof document !== "undefined" ? document.createElement("div") : null,
  );

  const [selectedPopup, setSelectedPopup] =
    useState<SelectedPopupTarget | null>(null);
  const [votingId, setVotingId] = useState<string | null>(null);

  const onPickRef = useRef(onPickMapLocation);
  const isPickingRef = useRef(isPickingLocation);

  useEffect(() => {
    onPickRef.current = onPickMapLocation;
    isPickingRef.current = isPickingLocation;
  }, [onPickMapLocation, isPickingLocation]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [34.88, -3.2],
      zoom: 8,
      zoomControl: false,
      attributionControl: false,
    });
    L.control.attribution({ prefix: false }).addTo(map);

    const routeGroup = L.layerGroup().addTo(map);
    const ambushGroup = L.layerGroup().addTo(map);
    const fixedGroup = L.layerGroup().addTo(map);
    const liveGroup = L.layerGroup().addTo(map);
    const overlayGroup = L.layerGroup().addTo(map);
    const driverGroup = L.layerGroup().addTo(map);

    const popup = L.popup({
      className: "triq-popup",
      maxWidth: 310,
      minWidth: 250,
      autoPanPadding: L.point(24, 90),
    });
    if (popupContainer) {
      popup.setContent(popupContainer);
    }
    popupRef.current = popup;

    map.on("popupclose", () => {
      setSelectedPopup(null);
    });

    map.on("click", (event: L.LeafletMouseEvent) => {
      if (isPickingRef.current) {
        onPickRef.current({
          lat: event.latlng.lat,
          lng: event.latlng.lng,
        });
      }
    });

    mapRef.current = map;
    routeGroupRef.current = routeGroup;
    ambushGroupRef.current = ambushGroup;
    fixedGroupRef.current = fixedGroup;
    liveGroupRef.current = liveGroup;
    overlayGroupRef.current = overlayGroup;
    driverGroupRef.current = driverGroup;

    return () => {
      tileLayerRef.current = null;
      driverMarkerRef.current = null;
      didInitialCoPilotZoomRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (isPickingLocation) {
      el.classList.add("cursor-crosshair");
    } else {
      el.classList.remove("cursor-crosshair");
    }
  }, [isPickingLocation]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const tileConfig = TILE_CONFIGS[basemap];
    tileLayerRef.current = L.tileLayer(tileConfig.url, {
      attribution: tileConfig.attribution,
      maxZoom: tileConfig.maxZoom,
    }).addTo(map);
  }, [basemap]);

  // Render Routes (Precision Blue primary + muted slate alternatives)
  const routeKey = routes.map((r) => r.id).join("|");
  useEffect(() => {
    const map = mapRef.current;
    const group = routeGroupRef.current;
    if (!map || !group) return;
    group.clearLayers();

    routes.forEach((route, idx) => {
      if (idx === selectedRouteIndex || route.coordinates.length < 2) return;
      const latlngs = route.coordinates.map(
        (c): [number, number] => [c.lat, c.lng],
      );
      const altLine = L.polyline(latlngs, {
        color: "#71717a",
        weight: 4,
        opacity: 0.65,
        dashArray: "6 6",
        lineCap: "round",
        lineJoin: "round",
      });
      altLine.on("click", () => onSelectRouteIndex(idx));
      altLine.addTo(group);
    });

    const activeRoute = routes[selectedRouteIndex];
    if (activeRoute && activeRoute.coordinates.length >= 2) {
      const latlngs = activeRoute.coordinates.map(
        (c): [number, number] => [c.lat, c.lng],
      );
      // Contrast casing
      L.polyline(latlngs, {
        color: "#09090b",
        weight: 8,
        opacity: 0.72,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(group);

      // Clean precision blue route
      L.polyline(latlngs, {
        color: "#3b82f6",
        weight: 4.5,
        opacity: 0.96,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(group);
    }

    if (originPlace) {
      L.marker([originPlace.lat, originPlace.lng], {
        icon: createEndpointIcon("A"),
      }).addTo(group);
    }
    if (destinationPlace) {
      L.marker([destinationPlace.lat, destinationPlace.lng], {
        icon: createEndpointIcon("B"),
      }).addTo(group);
    }
  }, [
    routes,
    selectedRouteIndex,
    originPlace,
    destinationPlace,
    onSelectRouteIndex,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    const active = routes[0];
    if (!map || !active || active.coordinates.length < 2) return;

    if (skipInitialRouteFit && !skippedFirstFitRef.current) {
      skippedFirstFitRef.current = true;
      return;
    }

    const bounds = L.latLngBounds(
      active.coordinates.map((c): [number, number] => [c.lat, c.lng]),
    );
    const isDesktop = window.innerWidth >= 768;
    map.fitBounds(bounds, {
      paddingTopLeft: isDesktop ? [404, 32] : [20, 84],
      paddingBottomRight: isDesktop ? [32, 32] : [20, 210],
      maxZoom: 13,
      animate: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  // Render Ambush Zones
  useEffect(() => {
    const group = ambushGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showAmbush) return;

    for (const zone of ambushZones) {
      const prob = zone.probabilities[timeFilter];
      const circle = L.circle([zone.lat, zone.lng], {
        radius: zone.radiusMeters,
        color: "#d97706",
        weight: 1,
        dashArray: "4 4",
        opacity: 0.45,
        fillColor: "#d97706",
        fillOpacity: Math.min(0.18, Math.max(0.06, (prob / 100) * 0.18)),
      });
      circle.on("click", () => {
        setSelectedPopup({
          kind: "ambush",
          id: zone.id,
          lat: zone.lat,
          lng: zone.lng,
        });
      });
      circle.addTo(group);

      const centerMarker = L.marker([zone.lat, zone.lng], {
        icon: createAmbushIcon(prob),
      });
      centerMarker.on("click", () => {
        setSelectedPopup({
          kind: "ambush",
          id: zone.id,
          lat: zone.lat,
          lng: zone.lng,
        });
      });
      centerMarker.addTo(group);
    }
  }, [ambushZones, showAmbush, timeFilter]);

  // Render Fixed Speed Cameras
  useEffect(() => {
    const group = fixedGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showFixed) return;

    for (const radar of fixedRadars) {
      const effectiveSpeed = adjustSpeedLimitForVehicle(
        radar.speedLimit,
        vehicleClass,
      );
      const marker = L.marker([radar.lat, radar.lng], {
        icon: createFixedRadarIcon(
          effectiveSpeed,
          radar.verificationStatus ??
            (radar.source === "osm"
              ? "osm_verified"
              : radar.source === "lufop"
                ? "lufop_verified"
                : "community_estimate"),
        ),
      });
      marker.on("click", () => {
        setSelectedPopup({
          kind: "fixed",
          id: radar.id,
          lat: radar.lat,
          lng: radar.lng,
        });
      });
      marker.addTo(group);
    }
  }, [fixedRadars, showFixed, vehicleClass]);

  // Render Live Reports
  useEffect(() => {
    const group = liveGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showLive) return;

    for (const report of liveReports) {
      const marker = L.marker([report.lat, report.lng], {
        icon: createLiveReportIcon(report),
        zIndexOffset: 500,
      });
      marker.on("click", () => {
        setSelectedPopup({
          kind: "live",
          id: report.id,
          lat: report.lat,
          lng: report.lng,
        });
      });
      marker.addTo(group);
    }
  }, [liveReports, showLive]);

  // Render Darija Preview Pin & User GPS Pin
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;
    group.clearLayers();

    if (userLocation) {
      L.circleMarker([userLocation.lat, userLocation.lng], {
        radius: 6,
        color: "#ffffff",
        weight: 2,
        fillColor: "#3b82f6",
        fillOpacity: 1,
      }).addTo(group);
    }

    if (darijaPreviewPlace) {
      const icon = L.divIcon({
        className: "",
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
          <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(59,130,246,0.22);border:1px solid rgba(59,130,246,0.5);"></span>
          <div style="width:12px;height:12px;border-radius:9999px;background:#3b82f6;border:2px solid #ffffff;"></div>
        </div>`,
      });
      L.marker([darijaPreviewPlace.lat, darijaPreviewPlace.lng], {
        icon,
        zIndexOffset: 700,
      }).addTo(group);
      map.flyTo([darijaPreviewPlace.lat, darijaPreviewPlace.lng], 13, {
        duration: 0.75,
      });
    }
  }, [darijaPreviewPlace, userLocation]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCommand) return;
    const { target } = focusCommand;
    map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), 13), {
      duration: 0.7,
    });
    setSelectedPopup(target);
  }, [focusCommand]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !viewportCommand) return;
    if (viewportCommand.type === "zoom_in") {
      map.zoomIn();
    } else if (viewportCommand.type === "zoom_out") {
      map.zoomOut();
    } else if (
      viewportCommand.type === "fly_to" &&
      typeof viewportCommand.lat === "number" &&
      typeof viewportCommand.lng === "number"
    ) {
      map.flyTo(
        [viewportCommand.lat, viewportCommand.lng],
        viewportCommand.zoom ?? 13,
        { duration: 0.75 },
      );
    }
  }, [viewportCommand]);

  // Co-Pilot Directional Driver Marker
  useEffect(() => {
    const map = mapRef.current;
    const driverGroup = driverGroupRef.current;
    if (!map || !driverGroup) return;

    if (!coPilotActive || !coPilotPosition) {
      driverGroup.clearLayers();
      driverMarkerRef.current = null;
      didInitialCoPilotZoomRef.current = false;
      return;
    }

    const icon = createDriverIcon(coPilotHeading);
    if (!driverMarkerRef.current) {
      driverMarkerRef.current = L.marker(
        [coPilotPosition.lat, coPilotPosition.lng],
        { icon, zIndexOffset: 900 },
      ).addTo(driverGroup);
    } else {
      driverMarkerRef.current.setLatLng([
        coPilotPosition.lat,
        coPilotPosition.lng,
      ]);
      driverMarkerRef.current.setIcon(icon);
    }

    if (coPilotAutoFollow) {
      if (!didInitialCoPilotZoomRef.current) {
        didInitialCoPilotZoomRef.current = true;
        map.setView(
          [coPilotPosition.lat, coPilotPosition.lng],
          Math.max(map.getZoom(), 13),
          { animate: true },
        );
      } else {
        map.panTo([coPilotPosition.lat, coPilotPosition.lng], {
          animate: true,
          duration: 0.18,
        });
      }
    }
  }, [coPilotActive, coPilotPosition, coPilotHeading, coPilotAutoFollow]);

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
      map.closePopup(popup);
      return;
    }

    popup.setLatLng([selectedPopup.lat, selectedPopup.lng]);
    map.openPopup(popup);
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

  return (
    <div
      className={`relative h-full w-full ${
        basemap === "dark" ? "triq-dark-basemap" : ""
      }`}
    >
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
