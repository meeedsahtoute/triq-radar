import { NextResponse } from "next/server";
import { getFixedRadarsFeed } from "@/lib/fixedRadarsService";

export const maxDuration = 60;

export async function GET(): Promise<NextResponse> {
  const feed = await getFixedRadarsFeed();
  return NextResponse.json(feed);
}
