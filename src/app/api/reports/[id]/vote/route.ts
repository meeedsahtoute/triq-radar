import { NextResponse } from "next/server";
import { getReportsRepository } from "@/lib/repositories/reportsRepository";

interface VoteBody {
  action?: unknown;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Missing report id" }, { status: 400 });
  }

  try {
    const body = (await request.json()) as VoteBody;
    if (body.action !== "confirm" && body.action !== "gone") {
      return NextResponse.json(
        { error: "Action must be 'confirm' or 'gone'" },
        { status: 400 },
      );
    }

    const repo = getReportsRepository();
    const updated = await repo.vote(id, body.action);
    if (!updated) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }

    return NextResponse.json({ report: updated });
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 },
    );
  }
}
