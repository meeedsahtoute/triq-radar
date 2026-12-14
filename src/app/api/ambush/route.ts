import { NextResponse } from "next/server";
import { getAmbushZonesFeed } from "@/lib/ambushService";

export async function GET(): Promise<NextResponse> {
  const result = await getAmbushZonesFeed();
  return NextResponse.json(result);
}
