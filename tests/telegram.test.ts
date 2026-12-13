import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as webhookPost } from "@/app/api/telegram/webhook/route";
import { resolveWritableDataDir } from "@/lib/dataDir";
import {
  getReportsDataFilePath,
  getReportsRepository,
} from "@/lib/repositories/reportsRepository";
import {
  handleTelegramUpdate,
  verifyTelegramSecretHeader,
} from "@/lib/telegram";

describe("Telegram Bot Webhook & Vercel serverless storage", () => {
  const originalEnv = { ...process.env };
  let tempDir = "";

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "triq-tg-test-"));
    process.env.TRIQ_DATA_DIR = tempDir;
    delete process.env.SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    delete process.env.GEMINI_API_KEY;
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("validates x-telegram-bot-api-secret-token and returns 401 on invalid secret", async () => {
    expect(verifyTelegramSecretHeader(null, undefined)).toBe(true);
    expect(verifyTelegramSecretHeader("bad", "my-secret")).toBe(false);
    expect(verifyTelegramSecretHeader("my-secret", "my-secret")).toBe(true);

    process.env.TELEGRAM_WEBHOOK_SECRET = "super-secret-token";

    const unauthorizedReq = new Request("http://localhost/api/telegram/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-telegram-bot-api-secret-token": "wrong-token",
      },
      body: JSON.stringify({ update_id: 1 }),
    });

    const unauthorizedRes = await webhookPost(unauthorizedReq);
    expect(unauthorizedRes.status).toBe(401);

    const authorizedReq = new Request("http://localhost/api/telegram/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-telegram-bot-api-secret-token": "super-secret-token",
      },
      body: JSON.stringify({
        update_id: 2,
        message: {
          message_id: 10,
          chat: { id: 12345, type: "private" },
          text: "/start",
        },
      }),
    });

    const authorizedRes = await webhookPost(authorizedReq);
    expect(authorizedRes.status).toBe(200);
    const json = (await authorizedRes.json()) as { ok: boolean; action: string };
    expect(json.ok).toBe(true);
    expect(json.action).toBe("help_sent");
  });

  it("parses Darija text messages into telegram-sourced reports and ignores unrelated group chatter", async () => {
    const groupChatter = await handleTelegramUpdate(
      {
        update_id: 10,
        message: {
          message_id: 11,
          chat: { id: -999, type: "group", title: "Nador Drivers" },
          text: "salam khoya labas 3lik",
        },
      },
      { skipOutboundTelegramApi: true },
    );
    expect(groupChatter.action).toBe("ignored_group_chatter");

    const textResult = await handleTelegramUpdate(
      {
        update_id: 11,
        message: {
          message_id: 12,
          chat: { id: -999, type: "group", title: "Nador Drivers" },
          text: "/report kayn radar mtehrrek f dakhla d selouane",
        },
      },
      { skipOutboundTelegramApi: true },
    );

    expect(textResult.action).toBe("text_report_created");
    expect(textResult.report).toBeDefined();
    expect(textResult.report?.type).toBe("mobile_radar");
    expect(textResult.report?.source).toBe("telegram");
    expect(textResult.report?.locationLabel).toBe("Selouane");
    expect(textResult.replyText).toContain("?lat=");

    const repo = getReportsRepository();
    const liveReports = await repo.listActive("live");
    expect(liveReports.some((r) => r.id === textResult.report?.id)).toBe(true);
  });

  it("handles native Telegram Location pins and inline keyboard callback_query type updates", async () => {
    const locResult = await handleTelegramUpdate(
      {
        update_id: 20,
        message: {
          message_id: 21,
          chat: { id: 555, type: "private" },
          location: { latitude: 35.0752, longitude: -2.9421 },
        },
      },
      { skipOutboundTelegramApi: true },
    );

    expect(locResult.action).toBe("location_created");
    expect(locResult.report?.source).toBe("telegram");
    expect(locResult.report?.type).toBe("mobile_radar");
    const createdId = locResult.report?.id ?? "";
    expect(createdId).toBeTruthy();

    const callbackResult = await handleTelegramUpdate(
      {
        update_id: 21,
        callback_query: {
          id: "cb-1",
          from: { id: 555, first_name: "Karim" },
          message: {
            message_id: 22,
            chat: { id: 555, type: "private" },
          },
          data: `triq_type:${createdId}:checkpoint`,
        },
      },
      { skipOutboundTelegramApi: true },
    );

    expect(callbackResult.action).toBe("callback_updated");
    expect(callbackResult.report?.type).toBe("checkpoint");

    const repo = getReportsRepository();
    const active = await repo.listActive("live");
    const saved = active.find((r) => r.id === createdId);
    expect(saved?.type).toBe("checkpoint");
    expect(saved?.source).toBe("telegram");
  });

  it("falls back to os.tmpdir()/triq-radar when VERCEL=1", () => {
    delete process.env.TRIQ_DATA_DIR;
    process.env.VERCEL = "1";

    const expectedDir = path.join(os.tmpdir(), "triq-radar");
    expect(resolveWritableDataDir()).toBe(expectedDir);
    expect(getReportsDataFilePath()).toBe(path.join(expectedDir, "reports.json"));
  });
});
