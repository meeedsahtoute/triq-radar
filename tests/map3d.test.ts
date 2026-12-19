import type { StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import {
  buildRouteChevronFeatures,
  computePolylineBearing,
  computeSegmentBearingDeg,
  makeGeoJsonCirclePolygon,
  makeRadarRangeConePolygon,
  slicePolylineByProgress,
} from "@/lib/mapGeometry";
import {
  buildRasterFallbackStyle,
  buildSatellite3DStyle,
  TERRARIUM_DEM_SOURCE,
  transformOpenFreeMapStyleFor3D,
} from "@/lib/mapStyle";

describe("3D MapLibre Spatial Geometry Helpers", () => {
  it("computes clockwise bearing accurately", () => {
    const north = computeSegmentBearingDeg(
      { lat: 35.0, lng: -3.0 },
      { lat: 35.5, lng: -3.0 },
    );
    expect(Math.round(north)).toBe(0);

    const east = computeSegmentBearingDeg(
      { lat: 35.0, lng: -3.0 },
      { lat: 35.0, lng: -2.0 },
    );
    expect(Math.round(east)).toBe(90);

    const corridor = computePolylineBearing([
      { lat: 35.1681, lng: -2.9335 },
      { lat: 35.05, lng: -2.5 },
      { lat: 34.6814, lng: -1.9086 },
    ]);
    expect(corridor).toBeGreaterThanOrEqual(-22);
    expect(corridor).toBeLessThanOrEqual(22);
  });

  it("generates closed terrain-draped circle and Co-Pilot radar cone polygons", () => {
    const circle = makeGeoJsonCirclePolygon(35.1, -2.9, 450, 24);
    expect(circle[0]).toHaveLength(25);
    expect(circle[0][0][0]).toBeCloseTo(circle[0][24][0], 5);
    expect(circle[0][0][1]).toBeCloseTo(circle[0][24][1], 5);

    const cone = makeRadarRangeConePolygon(35.1, -2.9, 90, 500, 30, 10);
    expect(cone[0]).toHaveLength(13);
    expect(cone[0][0]).toEqual([-2.9, 35.1]);
    expect(cone[0][12]).toEqual([-2.9, 35.1]);
  });

  it("builds directional chevron features and slices progressive route geometry", () => {
    const route = [
      { lat: 35.1681, lng: -2.9335 },
      { lat: 35.12, lng: -2.8 },
      { lat: 35.02, lng: -2.65 },
      { lat: 34.9182, lng: -2.3238 },
    ];
    const chevrons = buildRouteChevronFeatures(route, 5000);
    expect(chevrons.length).toBeGreaterThan(2);
    expect(chevrons[0]?.properties.bearing).toBeTypeOf("number");

    const half = slicePolylineByProgress(route, 0.5);
    expect(half.length).toBeGreaterThanOrEqual(2);
    expect(half.length).toBeLessThanOrEqual(route.length);
    expect(slicePolylineByProgress(route, 1)).toEqual(route);
  });
});

describe("3D MapLibre Obsidian Style Transforms & Fallbacks", () => {
  const sampleBaseStyle: StyleSpecification = {
    version: 8,
    sources: {
      openmaptiles: {
        type: "vector",
        url: "https://tiles.openfreemap.org/planet",
      },
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": "#111" } },
      { id: "water", type: "fill", source: "openmaptiles", "source-layer": "water", paint: {} },
      { id: "building", type: "fill", source: "openmaptiles", "source-layer": "building", paint: {} },
      { id: "highway_major_inner", type: "line", source: "openmaptiles", "source-layer": "transportation", paint: {} },
      { id: "place_city", type: "symbol", source: "openmaptiles", "source-layer": "place", layout: {}, paint: {} },
    ],
  };

  it("injects Terrarium DEM, hillshade, 3D extruded buildings, and dark horizon sky in 3D mode", () => {
    const transformed = transformOpenFreeMapStyleFor3D(
      sampleBaseStyle,
      "dark",
      true,
    );

    expect(transformed.sources["terrain-dem"]).toEqual(TERRARIUM_DEM_SOURCE);
    expect(transformed.terrain).toEqual({
      source: "terrain-dem",
      exaggeration: 1.45,
    });
    expect(transformed.sky?.["fog-color"]).toBe("#09090B");

    const bg = transformed.layers.find((l) => l.id === "background");
    expect(bg && "paint" in bg ? bg.paint : null).toMatchObject({
      "background-color": "#0b0d10",
    });

    const hillIdx = transformed.layers.findIndex(
      (l) => l.id === "terrain-hillshade",
    );
    const roadIdx = transformed.layers.findIndex(
      (l) => l.id === "highway_major_inner",
    );
    const bldg3dIdx = transformed.layers.findIndex(
      (l) => l.id === "buildings-3d",
    );
    const labelIdx = transformed.layers.findIndex(
      (l) => l.id === "place_city",
    );

    expect(hillIdx).toBeGreaterThan(-1);
    expect(hillIdx).toBeLessThan(roadIdx);
    expect(bldg3dIdx).toBeGreaterThan(-1);
    expect(bldg3dIdx).toBeLessThan(labelIdx);

    const flat2D = transformOpenFreeMapStyleFor3D(sampleBaseStyle, "dark", false);
    expect(flat2D.terrain).toBeUndefined();
    const bldg2D = flat2D.layers.find((l) => l.id === "buildings-3d");
    expect(bldg2D?.layout).toMatchObject({ visibility: "none" });
  });

  it("builds valid 3D satellite and raster fallback styles with 256px tiles and correct URL coordinate order", () => {
    const sat = buildSatellite3DStyle(true);
    const esriSource = sat.sources["esri-sat"];
    expect(esriSource).toBeDefined();
    expect(esriSource).toMatchObject({
      type: "raster",
      tileSize: 256,
      maxzoom: 19,
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
    });
    expect(sat.terrain?.source).toBe("terrain-dem");

    const fallback = buildRasterFallbackStyle("dark", true);
    const osmSource = fallback.sources["osm-raster"];
    expect(osmSource).toBeDefined();
    expect(osmSource).toMatchObject({
      type: "raster",
      tileSize: 256,
      maxzoom: 19,
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
    });
    expect(fallback.terrain?.source).toBe("terrain-dem");
  });
});
