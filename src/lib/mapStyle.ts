import type {
  FillExtrusionLayerSpecification,
  HillshadeLayerSpecification,
  LayerSpecification,
  LightSpecification,
  RasterDEMSourceSpecification,
  SkySpecification,
  StyleSpecification,
} from "maplibre-gl";
import type { BasemapStyle } from "@/types/triq";

const OPENFREEMAP_STYLE_URLS: Record<"dark" | "light", string> = {
  dark: "https://tiles.openfreemap.org/styles/dark",
  light: "https://tiles.openfreemap.org/styles/positron",
};

export const TERRARIUM_DEM_SOURCE: RasterDEMSourceSpecification = {
  type: "raster-dem",
  tiles: [
    "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
  ],
  encoding: "terrarium",
  tileSize: 256,
  maxzoom: 15,
  attribution: "Mapzen / OpenTopography DEM",
};

export const ESRI_SATELLITE_TILES = [
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
];

export const OSM_RASTER_TILES = [
  "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
];

const DARK_SKY_SPEC: SkySpecification = {
  "sky-color": "#09090B",
  "horizon-color": "#111520",
  "fog-color": "#09090B",
  "fog-ground-blend": 0.45,
  "horizon-fog-blend": 0.85,
  "sky-horizon-blend": 0.72,
  "atmosphere-blend": 0.65,
};

const LIGHT_SKY_SPEC: SkySpecification = {
  "sky-color": "#CBD5E1",
  "horizon-color": "#E2E8F0",
  "fog-color": "#E2E8F0",
  "fog-ground-blend": 0.4,
  "horizon-fog-blend": 0.85,
  "sky-horizon-blend": 0.7,
  "atmosphere-blend": 0.55,
};

export function getSkySpec(basemap: BasemapStyle): SkySpecification {
  return basemap === "light" ? LIGHT_SKY_SPEC : DARK_SKY_SPEC;
}

const ARCHITECTURAL_LIGHT: LightSpecification = {
  anchor: "viewport",
  color: "#E4E4E7",
  intensity: 0.36,
  position: [1.25, 210, 38],
};

const OPENFREEMAP_CACHE = new Map<"dark" | "light", StyleSpecification>();

function cloneStyle(style: StyleSpecification): StyleSpecification {
  return JSON.parse(JSON.stringify(style)) as StyleSpecification;
}

function buildBuildings3DLayer(
  theme: "dark" | "light",
  visible: boolean,
): FillExtrusionLayerSpecification {
  return {
    id: "buildings-3d",
    type: "fill-extrusion",
    source: "openmaptiles",
    "source-layer": "building",
    minzoom: 13.5,
    filter: ["!", ["has", "hide_3d"]],
    layout: {
      visibility: visible ? "visible" : "none",
    },
    paint: {
      "fill-extrusion-color":
        theme === "dark"
          ? [
              "interpolate",
              ["linear"],
              ["coalesce", ["get", "render_height"], 10],
              0,
              "#191920",
              25,
              "#202029",
              80,
              "#2A2A35",
            ]
          : [
              "interpolate",
              ["linear"],
              ["coalesce", ["get", "render_height"], 10],
              0,
              "#CBD5E1",
              30,
              "#B8C4D4",
              80,
              "#94A3B8",
            ],
      "fill-extrusion-height": ["coalesce", ["get", "render_height"], 10],
      "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
      "fill-extrusion-opacity": theme === "dark" ? 0.88 : 0.78,
    },
  };
}

function buildHillshadeLayer(
  theme: "dark" | "light",
): HillshadeLayerSpecification {
  return {
    id: "terrain-hillshade",
    type: "hillshade",
    source: "terrain-dem",
    paint:
      theme === "dark"
        ? {
            "hillshade-shadow-color": "#050507",
            "hillshade-highlight-color": "#27272E",
            "hillshade-accent-color": "#18181F",
            "hillshade-exaggeration": 0.48,
          }
        : {
            "hillshade-shadow-color": "#94A3B8",
            "hillshade-highlight-color": "#FFFFFF",
            "hillshade-accent-color": "#CBD5E1",
            "hillshade-exaggeration": 0.35,
          },
  };
}

function refineDarkLayerPaint(layer: LayerSpecification): LayerSpecification {
  if (layer.id === "background" && layer.type === "background") {
    return {
      ...layer,
      paint: { ...(layer.paint ?? {}), "background-color": "#09090B" },
    };
  }
  if (layer.id === "water" && layer.type === "fill") {
    return {
      ...layer,
      paint: { ...(layer.paint ?? {}), "fill-color": "#0A0E17" },
    };
  }
  if (layer.id === "landuse_residential" && layer.type === "fill") {
    return {
      ...layer,
      paint: { ...(layer.paint ?? {}), "fill-color": "#101015" },
    };
  }
  if (
    (layer.id === "landcover_wood" || layer.id === "landuse_park") &&
    layer.type === "fill"
  ) {
    return {
      ...layer,
      paint: { ...(layer.paint ?? {}), "fill-color": "#0E1311" },
    };
  }
  if (layer.id === "building" && layer.type === "fill") {
    return {
      ...layer,
      paint: {
        ...(layer.paint ?? {}),
        "fill-color": "#131318",
        "fill-outline-color": "#1E1E26",
      },
    };
  }
  if (layer.id === "highway_minor" && layer.type === "line") {
    return {
      ...layer,
      paint: { ...(layer.paint ?? {}), "line-color": "#1D1D24" },
    };
  }
  if (layer.id === "highway_major_casing" && layer.type === "line") {
    return {
      ...layer,
      paint: { ...(layer.paint ?? {}), "line-color": "#09090B" },
    };
  }
  if (layer.id === "highway_major_inner" && layer.type === "line") {
    return {
      ...layer,
      paint: { ...(layer.paint ?? {}), "line-color": "#282832" },
    };
  }
  if (layer.id === "highway_major_subtle" && layer.type === "line") {
    return {
      ...layer,
      paint: { ...(layer.paint ?? {}), "line-color": "#22222B" },
    };
  }
  if (layer.id === "highway_motorway_casing" && layer.type === "line") {
    return {
      ...layer,
      paint: { ...(layer.paint ?? {}), "line-color": "#09090B" },
    };
  }
  if (layer.id === "highway_motorway_inner" && layer.type === "line") {
    return {
      ...layer,
      paint: { ...(layer.paint ?? {}), "line-color": "#343444" },
    };
  }
  if (layer.id === "highway_motorway_subtle" && layer.type === "line") {
    return {
      ...layer,
      paint: { ...(layer.paint ?? {}), "line-color": "#2A2A36" },
    };
  }
  if (layer.type === "symbol" && layer.id.startsWith("place_")) {
    const isPrimary =
      layer.id === "place_city" || layer.id === "place_city_large";
    return {
      ...layer,
      paint: {
        ...(layer.paint ?? {}),
        "text-color": isPrimary ? "#B4B4BE" : "#71717A",
        "text-halo-color": "rgba(9, 9, 11, 0.85)",
        "text-halo-width": 1.2,
      },
    };
  }
  if (layer.type === "symbol" && layer.id.startsWith("highway_name_")) {
    return {
      ...layer,
      paint: {
        ...(layer.paint ?? {}),
        "text-color": "#9CA3AF",
        "text-halo-color": "rgba(9, 9, 11, 0.85)",
        "text-halo-width": 1.2,
      },
    };
  }
  return layer;
}

/**
 * Transforms an OpenFreeMap vector style JSON into TriqRadar's architectural
 * 3D Obsidian Asphalt / Daylight style with Terrarium DEM elevation, hillshade,
 * height-extruded buildings, and horizon atmospheric fog.
 */
export function transformOpenFreeMapStyleFor3D(
  baseStyle: StyleSpecification,
  theme: "dark" | "light",
  is3D: boolean,
): StyleSpecification {
  const style = cloneStyle(baseStyle);

  style.sources = {
    ...style.sources,
    "terrain-dem": TERRARIUM_DEM_SOURCE,
  };

  let transformedLayers = (style.layers ?? []).map((layer) =>
    theme === "dark" ? refineDarkLayerPaint(layer) : layer,
  );

  // Remove any pre-existing hillshade or building-3d layer before injecting ours
  transformedLayers = transformedLayers.filter(
    (l) => l.id !== "terrain-hillshade" && l.id !== "buildings-3d",
  );

  // Insert hillshade right before roads/buildings so elevation sculpts land naturally
  const hillshade = buildHillshadeLayer(theme);
  const roadInsertIdx = transformedLayers.findIndex(
    (l) => l.id === "building" || l.id.startsWith("highway_"),
  );
  if (roadInsertIdx >= 0) {
    transformedLayers.splice(roadInsertIdx, 0, hillshade);
  } else {
    transformedLayers.push(hillshade);
  }

  const bldg3d = buildBuildings3DLayer(theme, is3D);
  const labelInsertIdx = transformedLayers.findIndex(
    (l) => l.type === "symbol",
  );
  if (labelInsertIdx >= 0) {
    transformedLayers.splice(labelInsertIdx, 0, bldg3d);
  } else {
    transformedLayers.push(bldg3d);
  }

  style.layers = transformedLayers;
  style.light = ARCHITECTURAL_LIGHT;

  if (is3D) {
    style.terrain = {
      source: "terrain-dem",
      exaggeration: 1.45,
    };
    style.sky = theme === "dark" ? DARK_SKY_SPEC : LIGHT_SKY_SPEC;
  } else {
    delete style.terrain;
    delete style.sky;
  }

  return style;
}

/** Builds Esri World Imagery satellite basemap enhanced with 3D Terrarium relief. */
export function buildSatellite3DStyle(is3D: boolean): StyleSpecification {
  const style: StyleSpecification = {
    version: 8,
    name: "TriqRadar Satellite 3D",
    sources: {
      "esri-sat": {
        type: "raster",
        tiles: ESRI_SATELLITE_TILES,
        tileSize: 256,
        maxzoom: 19,
        attribution: "Esri World Imagery",
      },
      "terrain-dem": TERRARIUM_DEM_SOURCE,
    },
    layers: [
      {
        id: "background",
        type: "background",
        paint: { "background-color": "#09090B" },
      },
      {
        id: "satellite-raster",
        type: "raster",
        source: "esri-sat",
        paint: {
          "raster-resampling": "linear",
          "raster-fade-duration": 100,
        },
      },
    ],
  };

  if (is3D) {
    style.terrain = { source: "terrain-dem", exaggeration: 1.45 };
    style.sky = DARK_SKY_SPEC;
  }

  return style;
}

/** Synchronous raster fallback if OpenFreeMap vector styles fail or are offline. */
export function buildRasterFallbackStyle(
  basemap: BasemapStyle,
  is3D: boolean,
): StyleSpecification {
  if (basemap === "satellite") {
    return buildSatellite3DStyle(is3D);
  }

  const style: StyleSpecification = {
    version: 8,
    name: `TriqRadar Raster Fallback (${basemap})`,
    sources: {
      "osm-raster": {
        type: "raster",
        tiles: OSM_RASTER_TILES,
        tileSize: 256,
        maxzoom: 19,
        attribution: "© OpenStreetMap contributors",
      },
      "terrain-dem": TERRARIUM_DEM_SOURCE,
    },
    layers: [
      {
        id: "background",
        type: "background",
        paint: {
          "background-color": basemap === "dark" ? "#09090B" : "#E2E8F0",
        },
      },
      {
        id: "osm-tiles",
        type: "raster",
        source: "osm-raster",
        paint:
          basemap === "dark"
            ? {
                "raster-brightness-min": 0,
                "raster-brightness-max": 0.42,
                "raster-contrast": 0.28,
                "raster-saturation": -0.65,
              }
            : {},
      },
    ],
  };

  if (is3D) {
    style.terrain = { source: "terrain-dem", exaggeration: 1.35 };
    style.sky = basemap === "dark" ? DARK_SKY_SPEC : LIGHT_SKY_SPEC;
  }

  return style;
}

/**
 * Fetches OpenFreeMap vector style JSON (cached in memory) and builds the 3D
 * MapLibre style, falling back transparently to raster tiles on error/timeout.
 */
export async function fetchAndBuildBasemapStyle(
  basemap: BasemapStyle,
  is3D: boolean,
): Promise<{ style: StyleSpecification; usedFallback: boolean }> {
  if (basemap === "satellite") {
    return { style: buildSatellite3DStyle(is3D), usedFallback: false };
  }

  const cached = OPENFREEMAP_CACHE.get(basemap);
  if (cached) {
    return {
      style: transformOpenFreeMapStyleFor3D(cached, basemap, is3D),
      usedFallback: false,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(OPENFREEMAP_STYLE_URLS[basemap], {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      return {
        style: buildRasterFallbackStyle(basemap, is3D),
        usedFallback: true,
      };
    }
    const baseStyle = (await res.json()) as StyleSpecification;
    if (!baseStyle || !Array.isArray(baseStyle.layers) || !baseStyle.sources) {
      return {
        style: buildRasterFallbackStyle(basemap, is3D),
        usedFallback: true,
      };
    }
    OPENFREEMAP_CACHE.set(basemap, baseStyle);
    return {
      style: transformOpenFreeMapStyleFor3D(baseStyle, basemap, is3D),
      usedFallback: false,
    };
  } catch {
    clearTimeout(timer);
    return {
      style: buildRasterFallbackStyle(basemap, is3D),
      usedFallback: true,
    };
  }
}
