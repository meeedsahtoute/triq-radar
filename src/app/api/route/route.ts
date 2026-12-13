import { NextResponse } from "next/server";
import { haversineDistanceMeters } from "@/lib/geo";
import type { LatLng, RouteOption } from "@/types/triq";

interface OsrmRoute {
  distance: number;
  duration: number;
  geometry: {
    type: "LineString";
    coordinates: Array<[number, number]>;
  };
  legs?: Array<{
    summary?: string;
  }>;
}

interface OsrmResponse {
  code: string;
  routes?: OsrmRoute[];
}

function parseCoordinate(value: string | null): number | null {
  if (!value) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function buildFallbackRoute(from: LatLng, to: LatLng): RouteOption {
  const steps = 40;
  const coordinates: LatLng[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    coordinates.push({
      lat: from.lat + (to.lat - from.lat) * t,
      lng: from.lng + (to.lng - from.lng) * t,
    });
  }
  const directMeters = haversineDistanceMeters(from, to) * 1.18;
  const durationSeconds = Math.round((directMeters / 1000 / 75) * 3600);

  return {
    id: "fallback-route-0",
    index: 0,
    label: "Itinéraire estimé",
    coordinates,
    distanceMeters: Math.round(directMeters),
    durationSeconds,
    isFallback: true,
  };
}

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const fromLat = parseCoordinate(searchParams.get("fromLat"));
  const fromLng = parseCoordinate(searchParams.get("fromLng"));
  const toLat = parseCoordinate(searchParams.get("toLat"));
  const toLng = parseCoordinate(searchParams.get("toLng"));

  if (
    fromLat === null ||
    fromLng === null ||
    toLat === null ||
    toLng === null ||
    Math.abs(fromLat) > 90 ||
    Math.abs(toLat) > 90 ||
    Math.abs(fromLng) > 180 ||
    Math.abs(toLng) > 180
  ) {
    return NextResponse.json(
      { error: "Invalid route coordinates" },
      { status: 400 },
    );
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);

    const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&alternatives=true`;
    const response = await fetch(url, {
      headers: {
        "User-Agent": "TriqRadar/1.0 (https://triqradar.local)",
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (response.ok) {
      const payload = (await response.json()) as OsrmResponse;
      if (payload.code === "Ok" && payload.routes && payload.routes.length > 0) {
        const routes: RouteOption[] = payload.routes
          .slice(0, 3)
          .map((route, index) => {
            const summary = route.legs?.[0]?.summary?.trim();
            return {
              id: `osrm-route-${index}`,
              index,
              label:
                summary ||
                (index === 0 ? "Route principale" : `Alternative ${index}`),
              coordinates: route.geometry.coordinates.map(([lng, lat]) => ({
                lat,
                lng,
              })),
              distanceMeters: Math.round(route.distance),
              durationSeconds: Math.round(route.duration),
              isFallback: false,
            };
          });

        return NextResponse.json({ routes, source: "osrm" });
      }
    }
  } catch {
    // Fall through to graceful fallback route
  }

  const fallback = buildFallbackRoute(
    { lat: fromLat, lng: fromLng },
    { lat: toLat, lng: toLng },
  );
  return NextResponse.json({ routes: [fallback], source: "fallback" });
}
