import { NextResponse } from "next/server";
import { fetchRouteWeatherSummary } from "@/lib/weatherService";
import type { LatLng } from "@/types/triq";

function parsePointsParam(raw: string | null): LatLng[] {
  if (!raw) return [];
  const points: LatLng[] = [];
  for (const segment of raw.split(";")) {
    const [latRaw, lngRaw] = segment.split(",");
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      points.push({ lat, lng });
    }
    if (points.length >= 5) break;
  }
  return points;
}

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const points = parsePointsParam(searchParams.get("points"));

  if (points.length === 0) {
    return NextResponse.json(
      { error: "Provide ?points=lat1,lng1;lat2,lng2..." },
      { status: 400 },
    );
  }

  const summary = await fetchRouteWeatherSummary(points);
  return NextResponse.json(summary);
}
