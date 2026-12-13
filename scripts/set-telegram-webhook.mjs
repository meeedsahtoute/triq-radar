#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const rawVal = trimmed.slice(eqIndex + 1).trim();
    const unquoted = rawVal.replace(/^(['"])(.*)\1$/, "$2");
    if (!process.env[key]) {
      process.env[key] = unquoted;
    }
  }
}

loadEnvLocal();

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim()?.replace(/\/+$/, "");
const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();

if (!token) {
  console.error("Error: TELEGRAM_BOT_TOKEN is required in .env.local or environment.");
  process.exit(1);
}

if (!appUrl || !appUrl.startsWith("https://")) {
  console.error(
    "Error: NEXT_PUBLIC_APP_URL must be an HTTPS URL (e.g. https://triq-radar.vercel.app) for Telegram webhooks.",
  );
  process.exit(1);
}

const webhookUrl = `${appUrl}/api/telegram/webhook`;
console.log(`Registering Telegram webhook: ${webhookUrl}`);

const response = await fetch(
  `https://api.telegram.org/bot${token}/setWebhook`,
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: webhookUrl,
      ...(secret ? { secret_token: secret } : {}),
      allowed_updates: ["message", "callback_query"],
    }),
  },
);

const result = await response.json();
console.log(JSON.stringify(result, null, 2));

if (!response.ok || !result.ok) {
  process.exit(1);
}
