import { NextResponse } from "next/server";
import {
  getAppBaseUrl,
  verifyTelegramSecretHeader,
} from "@/lib/telegram";

export async function POST(request: Request): Promise<NextResponse> {
  const secretHeader = request.headers.get("x-telegram-bot-api-secret-token");
  if (!verifyTelegramSecretHeader(secretHeader)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    return NextResponse.json(
      { error: "TELEGRAM_BOT_TOKEN is not configured" },
      { status: 400 },
    );
  }

  let customAppUrl: string | undefined;
  try {
    const body = (await request.json()) as { appUrl?: unknown };
    if (typeof body.appUrl === "string" && body.appUrl.trim()) {
      customAppUrl = body.appUrl.trim().replace(/\/+$/, "");
    }
  } catch {
    // Optional JSON body
  }

  const webhookUrl = `${customAppUrl ?? getAppBaseUrl()}/api/telegram/webhook`;
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();

  const response = await fetch(
    `https://api.telegram.org/bot${token}/setWebhook`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: webhookUrl,
        ...(webhookSecret ? { secret_token: webhookSecret } : {}),
        allowed_updates: ["message", "callback_query"],
      }),
    },
  );

  const result = (await response.json()) as Record<string, unknown>;
  return NextResponse.json(
    { webhookUrl, telegram: result },
    { status: response.ok ? 200 : 502 },
  );
}
