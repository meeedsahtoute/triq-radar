import { NextResponse } from "next/server";
import { getReportsRepository } from "@/lib/repositories/reportsRepository";
import type { DataMode, LiveReportType } from "@/types/triq";

const VALID_TYPES = new Set<LiveReportType>([
  "mobile_radar",
  "checkpoint",
  "traffic",
  "hazard",
]);

function isValidReportType(value: unknown): value is LiveReportType {
  return typeof value === "string" && VALID_TYPES.has(value as LiveReportType);
}

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const modeParam = searchParams.get("mode");
  const mode: DataMode = modeParam === "live" ? "live" : "demo";

  const repo = getReportsRepository();
  const reports = await repo.listActive(mode);
  return NextResponse.json({ reports, mode });
}

interface CreateReportBody {
  action?: string;
  type?: unknown;
  lat?: unknown;
  lng?: unknown;
  locationLabel?: unknown;
  speedLimit?: unknown;
  note?: unknown;
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as CreateReportBody;
    const repo = getReportsRepository();

    if (body.action === "reset_demo") {
      const reports = await repo.resetDemoSeeds();
      return NextResponse.json({ reports, reset: true });
    }

    if (!isValidReportType(body.type)) {
      return NextResponse.json(
        { error: "Invalid report type" },
        { status: 400 },
      );
    }

    if (
      typeof body.lat !== "number" ||
      typeof body.lng !== "number" ||
      !Number.isFinite(body.lat) ||
      !Number.isFinite(body.lng) ||
      Math.abs(body.lat) > 90 ||
      Math.abs(body.lng) > 180
    ) {
      return NextResponse.json(
        { error: "Invalid coordinates" },
        { status: 400 },
      );
    }

    const locationLabel =
      typeof body.locationLabel === "string" && body.locationLabel.trim()
        ? body.locationLabel.trim().slice(0, 140)
        : `${body.lat.toFixed(4)}, ${body.lng.toFixed(4)}`;

    const note =
      typeof body.note === "string" ? body.note.trim().slice(0, 280) : "";

    const speedLimit =
      typeof body.speedLimit === "number" &&
      Number.isFinite(body.speedLimit) &&
      body.speedLimit >= 20 &&
      body.speedLimit <= 140
        ? Math.round(body.speedLimit)
        : undefined;

    const created = await repo.create({
      type: body.type,
      lat: body.lat,
      lng: body.lng,
      locationLabel,
      ...(typeof speedLimit === "number" ? { speedLimit } : {}),
      note,
    });

    return NextResponse.json({ report: created }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 },
    );
  }
}
