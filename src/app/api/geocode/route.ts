import { NextResponse } from "next/server";
import { searchMoroccoPlaces } from "@/lib/geocodeService";

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? "";

  if (q.trim().length < 2) {
    return NextResponse.json({ results: [] });
  }

  const results = await searchMoroccoPlaces(q);
  return NextResponse.json({ results });
}
