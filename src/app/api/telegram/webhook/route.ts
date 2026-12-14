import { NextResponse } from "next/server";
import {
  handleTelegramUpdate,
  type TelegramUpdate,
  verifyTelegramSecretHeader,
} from "@/lib/telegram";

export const maxDuration = 60;

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    ok: true,
    service: "TriqRadar Telegram Webhook",
    secretProtected: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET?.trim()),
    botTokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
  });
}

export async function POST(request: Request): Promise<NextResponse> {
  const secretHeader = request.headers.get("x-telegram-bot-api-secret-token");
  if (!verifyTelegramSecretHeader(secretHeader)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const update = (await request.json()) as TelegramUpdate;
    if (!update || typeof update !== "object") {
      return NextResponse.json(
        { error: "Invalid Telegram update payload" },
        { status: 400 },
      );
    }

    const result = await handleTelegramUpdate(update);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 },
    );
  }
}
