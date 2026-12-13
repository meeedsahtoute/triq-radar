import { NextResponse } from "next/server";
import { parseAndGeocodeReport } from "@/lib/reportParserService";

interface ParseRequestBody {
  text?: unknown;
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as ParseRequestBody;
    if (typeof body.text !== "string" || !body.text.trim()) {
      return NextResponse.json(
        { error: "Text input is required" },
        { status: 400 },
      );
    }

    const result = await parseAndGeocodeReport(body.text);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 },
    );
  }
}
