import crypto from "node:crypto";
import { MOROCCO_AMBUSH_ZONES } from "@/data/moroccoAmbushZones";
import { getAmbushZonesFeed } from "@/lib/ambushService";
import {
  extractCorridorEndpoints,
  findOrderedMoroccoPlacesInText,
  parseDarijaReport,
} from "@/lib/darijaParser";
import { getFixedRadarsFeed } from "@/lib/fixedRadarsService";
import { haversineDistanceMeters, scanRouteHazards } from "@/lib/geo";
import { searchMoroccoPlaces } from "@/lib/geocodeService";
import {
  MAX_VOICE_AUDIO_BYTES,
  parseAndGeocodeReport,
  parseVoiceAndGeocodeReport,
} from "@/lib/reportParserService";
import { isValidLiveReportType } from "@/lib/reportTypes";
import { getReportsRepository } from "@/lib/repositories/reportsRepository";
import type { LatLng, LiveReport, LiveReportType } from "@/types/triq";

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

export interface TelegramVoice {
  file_id: string;
  duration?: number;
  mime_type?: string;
  file_size?: number;
}

export interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  text?: string;
  caption?: string;
  location?: TelegramLocation;
  voice?: TelegramVoice;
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

const TYPE_LABELS: Record<LiveReportType, string> = {
  mobile_radar: "🚨 Radar Mobile / رادار متنقل",
  tourelle: "🗼 Radar Tourelle (2 sens) / رادار توريل",
  autonomous: "📡 Radar Autonome / رادار مستقل",
  red_light: "🚦 Radar Feu Rouge / رادار الضو الحمر",
  unmarked_car: "🚘 Voiture Banalisée / سيارة مدنية",
  average_speed: "⏱ Radar Tronçon / رادار السرعة المتوسطة",
  checkpoint: "👮 Barrage Police / براج",
  traffic: "🚗 Embouteillage / ازدحام",
  hazard: "⚠️ Danger / خطر فـ الطريق",
};

const QUESTION_INTENT_REGEX =
  /(?:[?؟]$|^(?:wash|wach|wesh|est-ce\s+qu|y\s+a-?t-?il|kayn\s+chi|kayna\s+chi|kif\s+dayra|kidayra|واش|كاين\s+شي|كاينة\s+شي|كيف\s+دايرة)\b|\b(?:wash|wach|wesh|واش)\s+(?:kayn|kayna|كاين|كاينة)\b)/i;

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
    `🔍 *Vérifier une route avant de partir :*`,
    `• \`/check tazaghine hoceima\``,
    `• \`wach kayn chi radar f selouane?\``,
    `• \`واش كاين شي براج ف طريق الناظور وجدة؟\``,
    ``,
    `🚨 *Signaler une alerte (45 min) :*`,
    `• \`/report kayn radar f dakhla d selouane\``,
    `• \`barrage police f triq oujda qbel berkane\``,
    `• Ou partagez directement une 📍 *Localisation Telegram* !`,
    ``,
    `• \`/status\` — nombre de signalements actifs`,
    `🗺 Carte en direct : ${appUrl}`,
  ].join("\n");
}

function extractCommandInfo(rawText: string): {
  command: string | null;
  rest: string;
} {
  const trimmed = rawText.trim();
  const match = trimmed.match(
    /^\/([a-z0-9_]+)(?:@[a-z0-9_]+)?(?:\s+([\s\S]*))?$/i,
  );
  if (!match) {
    return { command: null, rest: trimmed };
  }
  return {
    command: match[1].toLowerCase(),
    rest: (match[2] ?? "").trim(),
  };
}

function isQuestionIntent(text: string): boolean {
  return QUESTION_INTENT_REGEX.test(text.trim());
}

function stripQuestionFiller(raw: string): string {
  return raw
    .replace(/[?؟]+$/g, "")
    .replace(
      /^(?:wash|wach|wesh|est-ce\s+qu(?:'|e)?(?:\s+il\s+y\s+a)?|y\s+a-?t-?il|واش|هل)\s+/i,
      "",
    )
    .replace(
      /^(?:kayn|kayna|كاين|كاينة)\s+(?:chi|شي)?\s*/i,
      "",
    )
    .replace(/^(?:kif\s+dayra|kidayra|كيف\s+دايرة)\s+(?:triq|treq|طريق)?\s*/i, "")
    .trim();
}

async function fetchOsrmPolylineOrFallback(
  from: LatLng,
  to: LatLng,
): Promise<LatLng[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`,
      { signal: controller.signal },
    );
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as {
        code?: string;
        routes?: Array<{ geometry?: { coordinates?: Array<[number, number]> } }>;
      };
      const pts = json.routes?.[0]?.geometry?.coordinates;
      if (pts && pts.length >= 2) {
        return pts.map(([lng, lat]) => ({ lat, lng }));
      }
    }
  } catch {
    // Fallback straight interpolation if OSRM times out
  }

  const fallback: LatLng[] = [];
  for (let i = 0; i <= 20; i += 1) {
    const t = i / 20;
    fallback.push({
      lat: from.lat + t * (to.lat - from.lat),
      lng: from.lng + t * (to.lng - from.lng),
    });
  }
  return fallback;
}

async function handleRoadCheckQuery(
  queryRaw: string,
  liveReports: LiveReport[],
): Promise<string> {
  const cleaned = stripQuestionFiller(queryRaw);
  const endpoints = extractCorridorEndpoints(cleaned);
  const orderedKnown = findOrderedMoroccoPlacesInText(cleaned);

  // Two-place route check
  let fromQuery: string | null = null;
  let toQuery: string | null = null;

  if (endpoints) {
    [fromQuery, toQuery] = endpoints;
  } else if (orderedKnown.length >= 2) {
    fromQuery = orderedKnown[0].placeName;
    toQuery = orderedKnown[1].placeName;
  }

  if (fromQuery && toQuery) {
    const [fromMatches, toMatches] = await Promise.all([
      searchMoroccoPlaces(fromQuery),
      searchMoroccoPlaces(toQuery),
    ]);
    const from = fromMatches[0];
    const to = toMatches[0];

    if (from && to) {
      const [polyline, fixedFeed, ambushFeed] = await Promise.all([
        fetchOsrmPolylineOrFallback(from, to),
        getFixedRadarsFeed({ maxOverpassTimeoutMs: 5500 }),
        getAmbushZonesFeed().catch(() => ({ zones: MOROCCO_AMBUSH_ZONES })),
      ]);
      const xray = scanRouteHazards({
        polyline,
        fixedRadars: fixedFeed.radars,
        liveReports,
        ambushZones: ambushFeed.zones,
        bufferMeters: 200,
      });

      const liveItems = xray.hazards.filter((h) => h.kind === "live_report");
      const fixedItems = xray.hazards.filter((h) => h.kind === "fixed_radar");
      const ambushItems = xray.hazards.filter((h) => h.kind === "ambush_zone");

      const midPt = polyline[Math.floor(polyline.length / 2)] ?? from;
      const lines = [
        `🔍 TriqRadar Check: ${from.shortName} → ${to.shortName} (${xray.totalDistanceKm} km)`,
        ``,
        `🔴 Signalements live (45m TTL) : ${liveItems.length}`,
      ];

      if (liveItems.length === 0) {
        lines.push(`• Aucun signalement live actif sur cet axe.`);
      } else {
        for (const item of liveItems.slice(0, 4)) {
          const spd = item.speedLimit ? ` (${item.speedLimit} km/h)` : "";
          lines.push(`• KM ${item.kmMarker.toFixed(1)}: ${item.title}${spd}`);
        }
      }

      lines.push(``);
      lines.push(
        `📷 Radars fixes (OSM + estimations, 200m) : ${fixedItems.length}`,
      );
      for (const item of fixedItems.slice(0, 4)) {
        const spd = item.speedLimit ? ` (${item.speedLimit} km/h)` : "";
        const tag =
          item.fixedRadar?.verificationStatus === "osm_verified"
            ? "[OSM]"
            : item.fixedRadar?.verificationStatus === "lufop_verified"
              ? "[Lufop]"
              : "[Est.]";
        lines.push(
          `• KM ${item.kmMarker.toFixed(1)}: ${item.title}${spd} ${tag}`,
        );
      }

      if (ambushItems.length > 0) {
        lines.push(``);
        lines.push(
          `⚠️ Zones habituelles (estimation communautaire) : ${ambushItems.length}`,
        );
      }

      lines.push(``);
      lines.push(`🗺 Carte: ${buildMapLink(midPt.lat, midPt.lng)}`);
      return lines.join("\n");
    }
  }

  // Single-place area check
  let singlePlaceQuery = orderedKnown[0]?.placeName;
  if (!singlePlaceQuery) {
    const parsed = parseDarijaReport(cleaned);
    singlePlaceQuery = parsed.locationQuery;
  }

  const placeMatches = singlePlaceQuery
    ? await searchMoroccoPlaces(singlePlaceQuery)
    : [];
  const place = placeMatches[0];

  if (!place) {
    return [
      `🔍 Précisez la ville ou le trajet à vérifier :`,
      `• \`/check tazaghine hoceima\``,
      `• \`wach kayn chi radar f selouane?\``,
    ].join("\n");
  }

  const RADIUS_METERS = 12_000;
  const nearbyLive = liveReports
    .map((r) => ({
      report: r,
      distKm:
        Math.round(
          (haversineDistanceMeters(place, { lat: r.lat, lng: r.lng }) / 1000) *
            10,
        ) / 10,
    }))
    .filter((x) => x.distKm * 1000 <= RADIUS_METERS)
    .sort((a, b) => a.distKm - b.distKm);

  const fixedFeed = await getFixedRadarsFeed({ maxOverpassTimeoutMs: 5500 });
  const nearbyFixed = fixedFeed.radars
    .map((r) => ({
      radar: r,
      distKm:
        Math.round(
          (haversineDistanceMeters(place, { lat: r.lat, lng: r.lng }) / 1000) *
            10,
        ) / 10,
    }))
    .filter((x) => x.distKm * 1000 <= RADIUS_METERS)
    .sort((a, b) => a.distKm - b.distKm);

  const lines = [
    `🔍 TriqRadar Check: ${place.shortName} (rayon 12 km)`,
    ``,
    `🔴 Signalements live actifs : ${nearbyLive.length}`,
  ];

  if (nearbyLive.length === 0) {
    lines.push(`• Aucun signalement live en cours dans cette zone.`);
  } else {
    for (const item of nearbyLive.slice(0, 4)) {
      lines.push(
        `• ${TYPE_LABELS[item.report.type]} à ${item.distKm} km — ${item.report.locationLabel}`,
      );
    }
  }

  lines.push(``);
  lines.push(
    `📷 Radars fixes (OSM + estimations) : ${nearbyFixed.length}`,
  );
  for (const item of nearbyFixed.slice(0, 4)) {
    const spd = item.radar.speedLimit
      ? ` (${item.radar.speedLimit} km/h)`
      : "";
    const tag =
      item.radar.verificationStatus === "osm_verified"
        ? "[OSM]"
        : item.radar.verificationStatus === "lufop_verified"
          ? "[Lufop]"
          : "[Est.]";
    lines.push(`• ${item.radar.name}${spd} à ${item.distKm} km ${tag}`);
  }

  lines.push(``);
  lines.push(`🗺 Carte: ${buildMapLink(place.lat, place.lng)}`);
  return lines.join("\n");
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
      if (isValidLiveReportType(nextType)) {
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
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      return { ok: true, action: "location_invalid" };
    }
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

  // 2b. Telegram Voice Note (.ogg) -> Gemini Multimodal Audio Transcription & Parser
  if (message.voice) {
    const voice = message.voice;
    if (
      (typeof voice.file_size === "number" &&
        voice.file_size > MAX_VOICE_AUDIO_BYTES) ||
      (typeof voice.duration === "number" && voice.duration > 35)
    ) {
      const tooLongText =
        "🎙 Note vocale trop longue (max 30s / 4 Mo). / المقطع الصوتي طويل بزاف.";
      await callTelegramApi(
        "sendMessage",
        { chat_id: chatId, text: tooLongText },
        skipApi,
      );
      return { ok: true, action: "voice_too_large", replyText: tooLongText };
    }

    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (!token) {
      return { ok: true, action: "voice_missing_bot_token" };
    }

    try {
      const metaRes = await fetch(
        `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(voice.file_id)}`,
        { signal: AbortSignal.timeout(5000) },
      );
      if (!metaRes.ok) {
        return { ok: true, action: "voice_download_failed" };
      }
      const metaJson = (await metaRes.json()) as {
        ok?: boolean;
        result?: { file_path?: string };
      };
      const filePath = metaJson.result?.file_path;
      if (!metaJson.ok || !filePath) {
        return { ok: true, action: "voice_download_failed" };
      }

      const audioRes = await fetch(
        `https://api.telegram.org/file/bot${token}/${filePath}`,
        { signal: AbortSignal.timeout(8000) },
      );
      if (!audioRes.ok) {
        return { ok: true, action: "voice_download_failed" };
      }
      const buf = Buffer.from(await audioRes.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > MAX_VOICE_AUDIO_BYTES) {
        return { ok: true, action: "voice_too_large" };
      }

      const { parsed, transcript, geocodedResults } =
        await parseVoiceAndGeocodeReport({
          audioBase64: buf.toString("base64"),
          mimeType: voice.mime_type || "audio/ogg",
        });

      if (transcript && isQuestionIntent(transcript)) {
        const liveReports = await repo.listActive("live");
        const checkReply = await handleRoadCheckQuery(transcript, liveReports);
        const replyText = `🎙 "${transcript}"\n\n${checkReply}`;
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
          action: "voice_road_check_replied",
          replyText,
        };
      }

      const matchedPlace = geocodedResults[0];
      if (!matchedPlace) {
        const notFoundText = `🎙 "${transcript}"\n\n${languageFallbackNotFound(parsed.locationQuery)}`;
        await callTelegramApi(
          "sendMessage",
          { chat_id: chatId, text: notFoundText },
          skipApi,
        );
        return {
          ok: true,
          action: "voice_location_not_found",
          replyText: notFoundText,
        };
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

      const replyText = `🎙 "${transcript}"\n\n${buildConfirmationMessage(created)}`;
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
        action: "voice_report_created",
        report: created,
        replyText,
      };
    } catch {
      const failText =
        "🎙 Impossible d'analyser cette note vocale pour le moment. Réessayez en texte ou localisation.";
      await callTelegramApi(
        "sendMessage",
        { chat_id: chatId, text: failText },
        skipApi,
      );
      return { ok: true, action: "voice_parse_failed", replyText: failText };
    }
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

  // 5. Question / Road-Check Mode (/check or natural Darija/French question)
  if (command === "check" || (!command && isQuestionIntent(text))) {
    const liveReports = await repo.listActive("live");
    const checkReply = await handleRoadCheckQuery(
      command === "check" ? rest : text,
      liveReports,
    );
    await callTelegramApi(
      "sendMessage",
      {
        chat_id: chatId,
        text: checkReply,
        disable_web_page_preview: true,
      },
      skipApi,
    );
    return { ok: true, action: "road_check_replied", replyText: checkReply };
  }

  // 6. Text alert parsing (/report, /radar, /barrage, or natural Darija/French)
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
      const notFoundText = languageFallbackNotFound(parsed.locationQuery);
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
