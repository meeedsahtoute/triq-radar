import crypto from "node:crypto";
import { parseDarijaReport } from "@/lib/darijaParser";
import { parseAndGeocodeReport } from "@/lib/reportParserService";
import { getReportsRepository } from "@/lib/repositories/reportsRepository";
import type { LiveReport, LiveReportType } from "@/types/triq";

export interface TelegramUser {
  id: number;
  first_name?: string;
  username?: string;
}

export interface TelegramChat {
  id: number;
  type: "private" | "group" | "supergroup" | "channel";
  title?: string;
}

export interface TelegramLocation {
  latitude: number;
  longitude: number;
}

export interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  text?: string;
  caption?: string;
  location?: TelegramLocation;
}

export interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

interface InlineKeyboardButton {
  text: string;
  callback_data: string;
}

interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

export interface TelegramWebhookResult {
  ok: boolean;
  action: string;
  report?: LiveReport;
  replyText?: string;
}

const VALID_TYPES = new Set<LiveReportType>([
  "mobile_radar",
  "checkpoint",
  "traffic",
  "hazard",
]);

const TYPE_LABELS: Record<LiveReportType, string> = {
  mobile_radar: "🚨 Radar Mobile / رادار متنقل",
  checkpoint: "👮 Barrage Police / براج",
  traffic: "🚗 Embouteillage / ازدحام",
  hazard: "⚠️ Danger / خطر فـ الطريق",
};

export function verifyTelegramSecretHeader(
  headerToken: string | null,
  expectedSecret: string | undefined = process.env.TELEGRAM_WEBHOOK_SECRET,
): boolean {
  const trimmedSecret = expectedSecret?.trim();
  if (!trimmedSecret) {
    return true;
  }
  if (!headerToken) {
    return false;
  }
  const a = Buffer.from(headerToken, "utf8");
  const b = Buffer.from(trimmedSecret, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export function getAppBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) return `https://${vercelUrl.replace(/\/+$/, "")}`;

  return "http://localhost:3000";
}

function buildMapLink(lat: number, lng: number): string {
  return `${getAppBaseUrl()}/?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`;
}

function buildLocationTypeKeyboard(reportId: string): InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [
        {
          text: "🚨 Radar Mobile",
          callback_data: `triq_type:${reportId}:mobile_radar`,
        },
        {
          text: "👮 Barrage Police",
          callback_data: `triq_type:${reportId}:checkpoint`,
        },
      ],
      [
        {
          text: "🚗 Embouteillage",
          callback_data: `triq_type:${reportId}:traffic`,
        },
        {
          text: "⚠️ Danger",
          callback_data: `triq_type:${reportId}:hazard`,
        },
      ],
    ],
  };
}

async function callTelegramApi(
  method: string,
  payload: Record<string, unknown>,
  skipApi?: boolean,
): Promise<void> {
  if (skipApi) return;
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);
  } catch {
    // Ignore outbound Telegram errors so webhook stays 200 OK
  }
}

function buildConfirmationMessage(report: LiveReport): string {
  const speedPart = report.speedLimit ? ` (${report.speedLimit} km/h)` : "";
  const mapUrl = buildMapLink(report.lat, report.lng);
  return [
    `✅ Signalement publié sur TriqRadar (TTL 45 min)`,
    `${TYPE_LABELS[report.type]}${speedPart}`,
    `📍 ${report.locationLabel}`,
    `📝 ${report.note}`,
    `🗺 Voir sur la carte: ${mapUrl}`,
  ].join("\n");
}

function buildHelpMessage(): string {
  const appUrl = getAppBaseUrl();
  return [
    `📡 *TriqRadar Morocco — Bot Communautaire*`,
    ``,
    `🇫🇷 Envoyez un message naturel ou un repère GPS :`,
    `• \`/report kayn radar f dakhla d selouane\``,
    `• \`barrage police f triq oujda qbel berkane\``,
    `• Ou partagez directement une 📍 *Localisation Telegram* !`,
    ``,
    `🇲🇦 صيفط بلاغ بالدارجة ولا شارك الموقع ديالك 📍:`,
    `• \`كاين رادار متحرك ف الدخلة د سلوان\``,
    `• \`/status\` باش تشوف عدد البلاغات الحية دابا`,
    ``,
    `🗺 Carte en direct : ${appUrl}`,
  ].join("\n");
}

function extractCommandInfo(rawText: string): {
  command: string | null;
  rest: string;
} {
  const trimmed = rawText.trim();
  const match = trimmed.match(/^\/([a-z0-9_]+)(?:@[a-z0-9_]+)?(?:\s+([\s\S]*))?$/i);
  if (!match) {
    return { command: null, rest: trimmed };
  }
  return {
    command: match[1].toLowerCase(),
    rest: (match[2] ?? "").trim(),
  };
}

export async function handleTelegramUpdate(
  update: TelegramUpdate,
  options?: { skipOutboundTelegramApi?: boolean },
): Promise<TelegramWebhookResult> {
  const skipApi = options?.skipOutboundTelegramApi;
  const repo = getReportsRepository();

  // 1. Handle Inline Keyboard callback queries for location pin type updates
  if (update.callback_query) {
    const query = update.callback_query;
    const data = query.data ?? "";
    const parts = data.split(":");
    if (parts.length === 3 && parts[0] === "triq_type") {
      const reportId = parts[1];
      const nextType = parts[2] as LiveReportType;
      if (VALID_TYPES.has(nextType)) {
        const updated = await repo.updateType(reportId, nextType);
        if (updated) {
          const replyText = buildConfirmationMessage(updated);
          await callTelegramApi(
            "answerCallbackQuery",
            {
              callback_query_id: query.id,
              text: `Type mis à jour: ${TYPE_LABELS[nextType]}`,
            },
            skipApi,
          );
          if (query.message) {
            await callTelegramApi(
              "editMessageText",
              {
                chat_id: query.message.chat.id,
                message_id: query.message.message_id,
                text: replyText,
                disable_web_page_preview: true,
                reply_markup: buildLocationTypeKeyboard(updated.id),
              },
              skipApi,
            );
          }
          return {
            ok: true,
            action: "callback_updated",
            report: updated,
            replyText,
          };
        }
      }
    }

    await callTelegramApi(
      "answerCallbackQuery",
      { callback_query_id: query.id, text: "Action expirée ou introuvable." },
      skipApi,
    );
    return { ok: true, action: "callback_ignored" };
  }

  const message = update.message;
  if (!message) {
    return { ok: true, action: "no_message" };
  }

  const chatId = message.chat.id;
  const chatType = message.chat.type;
  const isGroup = chatType === "group" || chatType === "supergroup";
  const text = (message.text ?? message.caption ?? "").trim();

  // 2. Native Telegram Location Pin
  if (message.location) {
    const { latitude, longitude } = message.location;
    const report = await repo.create({
      type: "mobile_radar",
      lat: latitude,
      lng: longitude,
      locationLabel: "Position Telegram 📍",
      note: text || "Signalement envoyé via Telegram Location",
      source: "telegram",
    });

    const replyText = `${buildConfirmationMessage(report)}\n\n👇 Choisissez le type exact si besoin :`;
    await callTelegramApi(
      "sendMessage",
      {
        chat_id: chatId,
        text: replyText,
        disable_web_page_preview: true,
        reply_markup: buildLocationTypeKeyboard(report.id),
      },
      skipApi,
    );

    return {
      ok: true,
      action: "location_created",
      report,
      replyText,
    };
  }

  if (!text) {
    return { ok: true, action: "empty_message" };
  }

  const { command, rest } = extractCommandInfo(text);

  // 3. /start and /help
  if (command === "start" || command === "help") {
    const helpText = buildHelpMessage();
    await callTelegramApi(
      "sendMessage",
      {
        chat_id: chatId,
        text: helpText,
        parse_mode: "Markdown",
        disable_web_page_preview: true,
      },
      skipApi,
    );
    return { ok: true, action: "help_sent", replyText: helpText };
  }

  // 4. /status
  if (command === "status") {
    const active = await repo.listActive("live");
    const statusText = [
      `📡 TriqRadar Live Status`,
      `• Signalements actifs : ${active.length}`,
      `🗺 ${getAppBaseUrl()}`,
    ].join("\n");
    await callTelegramApi(
      "sendMessage",
      {
        chat_id: chatId,
        text: statusText,
        disable_web_page_preview: true,
      },
      skipApi,
    );
    return { ok: true, action: "status_sent", replyText: statusText };
  }

  // 5. Text alert parsing (/report, /radar, /barrage, or natural Darija/French)
  const isExplicitReportCommand =
    command === "report" ||
    command === "radar" ||
    command === "barrage" ||
    command === "zahma" ||
    command === "danger";

  if (command && !isExplicitReportCommand) {
    return { ok: true, action: "unknown_command_ignored" };
  }

  let textToParse = rest;
  if (command === "radar" && !/\bradar\b/i.test(rest)) {
    textToParse = `radar ${rest}`.trim();
  } else if (command === "barrage" && !/\bbarrage\b/i.test(rest)) {
    textToParse = `barrage ${rest}`.trim();
  } else if (command === "zahma" && !/\bzahma\b/i.test(rest)) {
    textToParse = `zahma ${rest}`.trim();
  } else if (command === "danger" && !/\bdanger\b/i.test(rest)) {
    textToParse = `danger ${rest}`.trim();
  }

  if (!textToParse) {
    if (!isGroup || isExplicitReportCommand) {
      const promptText =
        "📝 Exemple : `/report kayn radar f dakhla d selouane` ou envoyez votre 📍 Position.";
      await callTelegramApi(
        "sendMessage",
        { chat_id: chatId, text: promptText, parse_mode: "Markdown" },
        skipApi,
      );
      return { ok: true, action: "missing_report_text", replyText: promptText };
    }
    return { ok: true, action: "ignored_group_chatter" };
  }

  // Group chat spam protection: require explicit command or recognizable road keywords
  if (isGroup && !isExplicitReportCommand) {
    const quickParse = parseDarijaReport(textToParse);
    if (quickParse.matchedKeywords.length === 0) {
      return { ok: true, action: "ignored_group_chatter" };
    }
  }

  const { parsed, geocodedResults } = await parseAndGeocodeReport(textToParse);
  const matchedPlace = geocodedResults[0];

  if (!matchedPlace) {
    if (!isGroup || isExplicitReportCommand) {
      const notFoundText =
        languageFallbackNotFound(parsed.locationQuery);
      await callTelegramApi(
        "sendMessage",
        { chat_id: chatId, text: notFoundText },
        skipApi,
      );
      return {
        ok: true,
        action: "location_not_found",
        replyText: notFoundText,
      };
    }
    return { ok: true, action: "ignored_group_chatter" };
  }

  const created = await repo.create({
    type: parsed.type,
    lat: matchedPlace.lat,
    lng: matchedPlace.lng,
    locationLabel: matchedPlace.shortName || parsed.locationQuery,
    speedLimit: parsed.speedLimit,
    note: parsed.note,
    source: "telegram",
  });

  const replyText = buildConfirmationMessage(created);
  await callTelegramApi(
    "sendMessage",
    {
      chat_id: chatId,
      text: replyText,
      disable_web_page_preview: true,
    },
    skipApi,
  );

  return {
    ok: true,
    action: "text_report_created",
    report: created,
    replyText,
  };
}

function languageFallbackNotFound(query: string): string {
  const qPart = query ? ` ("${query}")` : "";
  return [
    `⚠️ Lieu non trouvé au Maroc${qPart}.`,
    `Précisez une ville/repère (ex: "radar f dakhla d selouane") ou partagez directement votre 📍 Position Telegram.`,
  ].join("\n");
}
