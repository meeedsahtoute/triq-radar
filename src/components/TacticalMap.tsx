"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Camera,
  CarFront,
  Clock,
  Flame,
  Radar,
  Shield,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { formatCountdown, formatTimeAgo } from "@/lib/format";
import type { Translations } from "@/lib/i18n";
import type {
  AmbushZone,
  BasemapStyle,
  FixedRadar,
  GeocodedPlace,
  Language,
  LatLng,
  LiveReport,
  RiskLevel,
  RouteOption,
  TimeOfDayFilter,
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
  riskLevel: RiskLevel;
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

function createFixedRadarIcon(speedLimit?: number): L.DivIcon {
  const badge = speedLimit
    ? `<span style="position:absolute;top:-7px;right:-8px;background:#0f172a;border:1px solid #6366f1;color:#e0e7ff;font-size:9px;font-weight:700;padding:0 4px;border-radius:999px;font-family:monospace;">${speedLimit}</span>`
    : "";
  return L.divIcon({
    className: "",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    html: `<div style="position:relative;width:24px;height:24px;border-radius:8px;background:rgba(30,27,75,0.92);border:1.5px solid #818cf8;display:flex;align-items:center;justify-content:center;box-shadow:0 0 12px rgba(99,102,241,0.45);">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#c7d2fe" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
      ${badge}
    </div>`,
  });
}

function createLiveReportIcon(report: LiveReport): L.DivIcon {
  const styles: Record<
    LiveReport["type"],
    { bg: string; border: string; pulse: string; svg: string }
  > = {
    mobile_radar: {
      bg: "rgba(127,29,29,0.95)",
      border: "#ef4444",
      pulse: "rgba(239,68,68,0.55)",
      svg: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fecaca" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/><path d="M4 6h.01"/><path d="M2.29 9.62A10 10 0 1 0 21.31 8.35"/><path d="M16.24 7.76A6 6 0 1 0 8.23 16.67"/><path d="M12 18h.01"/><path d="M17.99 11.66A6 6 0 0 1 15.77 16.67"/><circle cx="12" cy="12" r="2"/><path d="m13.41 10.59 5.66-5.66"/></svg>`,
    },
    checkpoint: {
      bg: "rgba(30,58,138,0.95)",
      border: "#f59e0b",
      pulse: "rgba(245,158,11,0.5)",
      svg: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fde68a" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>`,
    },
    traffic: {
      bg: "rgba(124,45,18,0.95)",
      border: "#f97316",
      pulse: "rgba(249,115,22,0.45)",
      svg: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fed7aa" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>`,
    },
    hazard: {
      bg: "rgba(113,63,18,0.95)",
      border: "#eab308",
      pulse: "rgba(234,179,8,0.45)",
      svg: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fef08a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
    },
  };

  const s = styles[report.type];
  const speedBadge = report.speedLimit
    ? `<span style="position:absolute;top:-7px;right:-8px;background:#090b10;border:1px solid ${s.border};color:#fff;font-size:9px;font-weight:700;padding:0 4px;border-radius:999px;font-family:monospace;">${report.speedLimit}</span>`
    : "";

  return L.divIcon({
    className: "",
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    html: `<div style="position:relative;width:32px;height:32px;display:flex;align-items:center;justify-content:center;">
      <span class="triq-pulse-ring" style="position:absolute;inset:2px;border-radius:9999px;border:2px solid ${s.pulse};"></span>
      <div style="position:relative;width:28px;height:28px;border-radius:9999px;background:${s.bg};border:2px solid ${s.border};display:flex;align-items:center;justify-content:center;box-shadow:0 0 16px ${s.pulse};">
        ${s.svg}
      </div>
      ${speedBadge}
    </div>`,
  });
}

function createAmbushIcon(probability: number): L.DivIcon {
  const hot = probability >= 75;
  const color = hot ? "#f59e0b" : "#fb923c";
  const glow = hot ? "rgba(245,158,11,0.5)" : "rgba(251,146,60,0.4)";

  return L.divIcon({
    className: "",
    iconSize: [54, 54],
    iconAnchor: [27, 27],
    html: `<div class="triq-ambush-pulse" style="position:relative;width:54px;height:54px;border-radius:9999px;background:radial-gradient(circle, ${glow} 0%, rgba(245,158,11,0.12) 48%, rgba(245,158,11,0) 72%);display:flex;align-items:center;justify-content:center;">
      <span style="background:rgba(15,23,42,0.88);border:1px solid ${color};color:#fde68a;font-family:monospace;font-size:10px;font-weight:700;padding:1px 5px;border-radius:9999px;box-shadow:0 2px 8px rgba(0,0,0,0.6);">${probability}%</span>
    </div>`,
  });
}

function createEndpointIcon(label: "A" | "B", color: string): L.DivIcon {
  return L.divIcon({
    className: "",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:#090b10;border:2.5px solid ${color};color:#fff;font-family:monospace;font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 0 14px ${color};">${label}</div>`,
  });
}

function createDriverIcon(headingDeg: number | null): L.DivIcon {
  const rotation = typeof headingDeg === "number" ? Math.round(headingDeg) : 0;
  return L.divIcon({
    className: "",
    iconSize: [42, 42],
    iconAnchor: [21, 21],
    html: `<div style="position:relative;width:42px;height:42px;display:flex;align-items:center;justify-content:center;">
      <span class="triq-pulse-ring" style="position:absolute;inset:2px;border-radius:9999px;border:2px solid rgba(34,211,238,0.65);"></span>
      <div style="width:30px;height:30px;border-radius:9999px;background:rgba(8,145,178,0.92);border:2.5px solid #cffafe;display:flex;align-items:center;justify-content:center;box-shadow:0 0 20px rgba(34,211,238,0.75);transform:rotate(${rotation}deg);">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="#ffffff" stroke="#ffffff" stroke-width="1.5" stroke-linejoin="round"><polygon points="12 2 19 21 12 17 5 21 12 2"/></svg>
      </div>
    </div>`,
  });
}

export function TacticalMap({
  basemap,
  routes,
  selectedRouteIndex,
  onSelectRouteIndex,
  riskLevel,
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

  // Initialize Leaflet map once on client
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [34.88, -3.2],
      zoom: 8,
      zoomControl: false,
      attributionControl: true,
    });

    const routeGroup = L.layerGroup().addTo(map);
    const ambushGroup = L.layerGroup().addTo(map);
    const fixedGroup = L.layerGroup().addTo(map);
    const liveGroup = L.layerGroup().addTo(map);
    const overlayGroup = L.layerGroup().addTo(map);
    const driverGroup = L.layerGroup().addTo(map);

    const popup = L.popup({
      className: "triq-popup",
      maxWidth: 320,
      minWidth: 255,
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

  // Update cursor class when picking report location
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (isPickingLocation) {
      el.classList.add("cursor-crosshair");
    } else {
      el.classList.remove("cursor-crosshair");
    }
  }, [isPickingLocation]);

  // Attach / swap basemap tiles cleanly without duplicate initial load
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

  // Render Routes (Primary glowing + Alternatives)
  const routeKey = routes.map((r) => r.id).join("|");
  useEffect(() => {
    const map = mapRef.current;
    const group = routeGroupRef.current;
    if (!map || !group) return;
    group.clearLayers();

    const glowColor =
      riskLevel === "clear"
        ? "#10b981"
        : riskLevel === "caution"
          ? "#f59e0b"
          : "#ef4444";

    routes.forEach((route, idx) => {
      if (idx === selectedRouteIndex || route.coordinates.length < 2) return;
      const latlngs = route.coordinates.map(
        (c): [number, number] => [c.lat, c.lng],
      );
      const altLine = L.polyline(latlngs, {
        color: "#38bdf8",
        weight: 5,
        opacity: 0.35,
        dashArray: "8 6",
      });
      altLine.on("click", () => onSelectRouteIndex(idx));
      altLine.addTo(group);
    });

    const activeRoute = routes[selectedRouteIndex];
    if (activeRoute && activeRoute.coordinates.length >= 2) {
      const latlngs = activeRoute.coordinates.map(
        (c): [number, number] => [c.lat, c.lng],
      );
      // Outer neon casing
      L.polyline(latlngs, {
        color: glowColor,
        weight: 13,
        opacity: 0.24,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(group);

      // Middle glow
      L.polyline(latlngs, {
        color: "#06b6d4",
        weight: 7,
        opacity: 0.45,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(group);

      // Inner luminous core
      L.polyline(latlngs, {
        color: "#67e8f9",
        weight: 3.5,
        opacity: 0.96,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(group);
    }

    if (originPlace) {
      L.marker([originPlace.lat, originPlace.lng], {
        icon: createEndpointIcon("A", "#10b981"),
      }).addTo(group);
    }
    if (destinationPlace) {
      L.marker([destinationPlace.lat, destinationPlace.lng], {
        icon: createEndpointIcon("B", "#22d3ee"),
      }).addTo(group);
    }
  }, [
    routes,
    selectedRouteIndex,
    riskLevel,
    originPlace,
    destinationPlace,
    onSelectRouteIndex,
  ]);

  // Fit bounds when a new route array arrives (unless deep-linked to a specific alert)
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
    const isDesktop = window.innerWidth >= 1024;
    map.fitBounds(bounds, {
      paddingTopLeft: isDesktop ? [430, 96] : [28, 96],
      paddingBottomRight: isDesktop ? [48, 48] : [28, 160],
      maxZoom: 13,
      animate: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  // Render Ambush Zones Heatmap Layer
  useEffect(() => {
    const group = ambushGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showAmbush) return;

    for (const zone of ambushZones) {
      const prob = zone.probabilities[timeFilter];
      const heatColor = prob >= 75 ? "#f59e0b" : "#fb923c";

      const circle = L.circle([zone.lat, zone.lng], {
        radius: zone.radiusMeters,
        color: heatColor,
        weight: 1,
        opacity: 0.35,
        fillColor: heatColor,
        fillOpacity: Math.min(0.32, Math.max(0.1, (prob / 100) * 0.32)),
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
      const marker = L.marker([radar.lat, radar.lng], {
        icon: createFixedRadarIcon(radar.speedLimit),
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
  }, [fixedRadars, showFixed]);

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
        radius: 7,
        color: "#ffffff",
        weight: 2.5,
        fillColor: "#06b6d4",
        fillOpacity: 1,
      }).addTo(group);
    }

    if (darijaPreviewPlace) {
      const icon = L.divIcon({
        className: "",
        iconSize: [38, 38],
        iconAnchor: [19, 19],
        html: `<div style="position:relative;width:38px;height:38px;display:flex;align-items:center;justify-content:center;">
          <span class="triq-pulse-ring" style="position:absolute;inset:0;border-radius:9999px;border:2px solid #22d3ee;"></span>
          <div style="width:20px;height:20px;border-radius:9999px;background:#0891b2;border:2px solid #cffafe;box-shadow:0 0 18px #22d3ee;"></div>
        </div>`,
      });
      L.marker([darijaPreviewPlace.lat, darijaPreviewPlace.lng], {
        icon,
        zIndexOffset: 700,
      }).addTo(group);
      map.flyTo([darijaPreviewPlace.lat, darijaPreviewPlace.lng], 13, {
        duration: 0.85,
      });
    }
  }, [darijaPreviewPlace, userLocation]);

  // Imperative focus from Route X-Ray Timeline clicks
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCommand) return;
    const { target } = focusCommand;
    map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), 13), {
      duration: 0.75,
    });
    setSelectedPopup(target);
  }, [focusCommand]);

  // Imperative viewport controls (Zoom +/- & Locate Me)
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
        { duration: 0.8 },
      );
    }
  }, [viewportCommand]);

  // Render Co-Pilot Directional Driver Marker & Auto-Follow camera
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

  // Open / close Leaflet popup when selectedPopup changes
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
      <div ref={containerRef} className="h-full w-full outline-none" />

      {popupContainer &&
        resolvedPopupData &&
        createPortal(
          <div className="p-3.5 text-slate-100 min-w-[250px] max-w-[300px]">
            {resolvedPopupData.kind === "fixed" && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 pr-5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-indigo-400/40 bg-indigo-500/20 text-indigo-300">
                    <Camera className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white leading-tight">
                      {resolvedPopupData.radar.name}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {resolvedPopupData.radar.road} •{" "}
                      {resolvedPopupData.radar.city}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {resolvedPopupData.radar.speedLimit && (
                    <span className="rounded-md border border-red-400/40 bg-red-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-red-200">
                      {resolvedPopupData.radar.speedLimit} km/h
                    </span>
                  )}
                  <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300">
                    {resolvedPopupData.radar.source === "osm"
                      ? t.fixedRadarSourceOsm
                      : t.fixedRadarSourceCurated}
                  </span>
                </div>
                {resolvedPopupData.radar.direction && (
                  <p className="text-[11px] text-slate-400">
                    {resolvedPopupData.radar.direction}
                  </p>
                )}
              </div>
            )}

            {resolvedPopupData.kind === "ambush" && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 pr-5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/20 text-amber-300">
                    <Flame className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white leading-tight">
                      {language === "dar"
                        ? resolvedPopupData.zone.nameDar
                        : resolvedPopupData.zone.nameFr}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {resolvedPopupData.zone.roadName}
                    </div>
                  </div>
                </div>
                <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-2">
                  <div className="mb-1 inline-block rounded border border-amber-400/30 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-200">
                    {t.ambushEstimationTag}
                  </div>
                  <div className="font-mono text-xs font-bold text-amber-300">
                    {resolvedPopupData.zone.probabilities[timeFilter]}%{" "}
                    {t.probabilityLabel} {resolvedPopupData.zone.peakWindow}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">
                    {language === "dar"
                      ? resolvedPopupData.zone.descriptionDar
                      : resolvedPopupData.zone.descriptionFr}
                  </p>
                </div>
              </div>
            )}

            {resolvedPopupData.kind === "live" && (
              <div className="space-y-2.5">
                <div className="flex items-start gap-2 pr-5">
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                      resolvedPopupData.report.type === "mobile_radar"
                        ? "border-red-400/50 bg-red-500/20 text-red-300"
                        : resolvedPopupData.report.type === "checkpoint"
                          ? "border-amber-400/50 bg-amber-500/20 text-amber-300"
                          : resolvedPopupData.report.type === "traffic"
                            ? "border-orange-400/50 bg-orange-500/20 text-orange-300"
                            : "border-yellow-400/50 bg-yellow-500/20 text-yellow-300"
                    }`}
                  >
                    {resolvedPopupData.report.type === "mobile_radar" ? (
                      <Radar className="h-3.5 w-3.5" />
                    ) : resolvedPopupData.report.type === "checkpoint" ? (
                      <Shield className="h-3.5 w-3.5" />
                    ) : resolvedPopupData.report.type === "traffic" ? (
                      <CarFront className="h-3.5 w-3.5" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-cyan-300">
                        {t.alertTypes[resolvedPopupData.report.type]}
                      </span>
                      {resolvedPopupData.report.source === "telegram" && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-sky-200">
                          via Telegram
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-bold text-white leading-tight">
                      {resolvedPopupData.report.locationLabel}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed text-slate-300">
                  {resolvedPopupData.report.note}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/35 px-2.5 py-1.5 text-[11px]">
                  <span className="flex items-center gap-1 font-mono text-emerald-300">
                    <Clock className="h-3 w-3" />
                    {t.ttlRemaining}{" "}
                    {formatCountdown(resolvedPopupData.report.expiresAt, nowMs)}
                  </span>
                  {resolvedPopupData.report.speedLimit && (
                    <span className="rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-200">
                      {resolvedPopupData.report.speedLimit} km/h
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span>
                    {formatTimeAgo(
                      resolvedPopupData.report.createdAt,
                      nowMs,
                      language,
                    )}
                  </span>
                  <span className="font-mono">
                    👍 {resolvedPopupData.report.confirmations} • 👎{" "}
                    {resolvedPopupData.report.goneVotes}/3
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={votingId === resolvedPopupData.report.id}
                    onClick={() =>
                      handleVote(resolvedPopupData.report.id, "confirm")
                    }
                    className="flex items-center justify-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-2 py-1.5 text-[11px] font-semibold text-emerald-200 disabled:opacity-50 transition"
                  >
                    <ThumbsUp className="h-3 w-3" />
                    <span>{t.stillThereBtn}</span>
                    <span className="font-mono text-[9px] text-emerald-300">
                      +15m
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={votingId === resolvedPopupData.report.id}
                    onClick={() =>
                      handleVote(resolvedPopupData.report.id, "gone")
                    }
                    className="flex items-center justify-center gap-1 rounded-lg border border-red-400/35 bg-red-500/15 hover:bg-red-500/25 px-2 py-1.5 text-[11px] font-semibold text-red-200 disabled:opacity-50 transition"
                  >
                    <ThumbsDown className="h-3 w-3" />
                    <span>{t.goneBtn}</span>
                  </button>
                </div>
              </div>
            )}
          </div>,
          popupContainer,
        )}
    </div>
  );
}
