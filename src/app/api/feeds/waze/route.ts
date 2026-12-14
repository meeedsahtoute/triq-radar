import { NextResponse } from "next/server";
import { fetchWazeLiveFeed } from "@/lib/wazeService";

function parseOptionalNumber(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const num = Number(raw);
  return Number.isFinite(num) ? num : undefined;
}

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const result = await fetchWazeLiveFeed({
    bottom: parseOptionalNumber(searchParams.get("bottom")),
    top: parseOptionalNumber(searchParams.get("top")),
    left: parseOptionalNumber(searchParams.get("left")),
    right: parseOptionalNumber(searchParams.get("right")),
  });

  return NextResponse.json(result);
}
