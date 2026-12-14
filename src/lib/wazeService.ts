import type { LiveReport, LiveReportType } from "@/types/triq";

export interface WazeRawAlert {
  uuid?: string;
  type?: string;
  subtype?: string;
  street?: string;
  city?: string;
  reportDescription?: string;
  pubMillis?: number;
  nThumbsUp?: number;
  location?: { x?: number; y?: number };
}

export interface WazeFeedResult {
  reports: LiveReport[];
  status: "ok" | "unavailable";
}

interface WazeBBox {
  bottom: number;
  top: number;
  left: number;
  right: number;
}

const DEFAULT_MOROCCO_NORTH_BBOX: WazeBBox = {
  bottom: 33.0,
  top: 35.95,
  left: -7.8,
  right: -1.0,
};

const WAZE_CACHE = new Map<
  string,
  { expiresAt: number; result: WazeFeedResult }
>();
const CACHE_TTL_MS = 3 * 60 * 1000;
const WAZE_REPORT_TTL_MS = 45 * 60 * 1000;

function mapWazeAlertType(
  rawType: string | undefined,
  subtype: string | undefined,
): LiveReportType | null {
  const upperType = (rawType ?? "").toUpperCase();
  const upperSubtype = (subtype ?? "").toUpperCase();

  if (upperType === "POLICE") {
    if (
      upperSubtype.includes("HIDING") ||
      upperSubtype.includes("RADAR") ||
      upperSubtype.includes("SPEED")
    ) {
      return "mobile_radar";
    }
    return "checkpoint";
  }

  if (
    upperType === "ACCIDENT" ||
    upperType === "HAZARD" ||
    upperType === "ROAD_CLOSED"
  ) {
    return "hazard";
  }

  if (upperType === "JAM") {
    return "traffic";
  }

  return null;
}

export function normalizeWazeAlerts(
  alerts: WazeRawAlert[],
  nowMs: number = Date.now(),
): LiveReport[] {
  const normalized: LiveReport[] = [];
  const seen = new Set<string>();

  for (const alert of alerts) {
    const lat = alert.location?.y;
    const lng = alert.location?.x;
    if (
      typeof lat !== "number" ||
      typeof lng !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng)
    ) {
      continue;
    }

    const mappedType = mapWazeAlertType(alert.type, alert.subtype);
    if (!mappedType) continue;

    const id = alert.uuid
      ? `waze-${alert.uuid}`
      : `waze-${lat.toFixed(4)}-${lng.toFixed(4)}-${mappedType}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const createdAt =
      typeof alert.pubMillis === "number" && Number.isFinite(alert.pubMillis)
        ? alert.pubMillis
        : nowMs;

    const locationLabel =
      alert.street?.trim() ||
      alert.city?.trim() ||
      `${lat.toFixed(3)}, ${lng.toFixed(3)}`;

    const note =
      alert.reportDescription?.trim() ||
      [alert.type, alert.subtype, alert.city].filter(Boolean).join(" · ") ||
      locationLabel;

    normalized.push({
      id,
      type: mappedType,
      lat,
      lng,
      locationLabel,
      note,
      source: "waze_live",
      createdAt,
      expiresAt: Math.max(nowMs, createdAt) + WAZE_REPORT_TTL_MS,
      confirmations: Math.max(1, (alert.nThumbsUp ?? 0) + 1),
      goneVotes: 0,
      isDemo: false,
    });
  }

  return normalized.slice(0, 80);
}

function clampMoroccoBBox(raw?: Partial<WazeBBox>): WazeBBox {
  const bottom = Math.max(
    27.0,
    Math.min(35.8, raw?.bottom ?? DEFAULT_MOROCCO_NORTH_BBOX.bottom),
  );
  const top = Math.max(
    bottom + 0.1,
    Math.min(36.2, raw?.top ?? DEFAULT_MOROCCO_NORTH_BBOX.top),
  );
  const left = Math.max(
    -13.5,
    Math.min(-1.1, raw?.left ?? DEFAULT_MOROCCO_NORTH_BBOX.left),
  );
  const right = Math.max(
    left + 0.1,
    Math.min(-0.5, raw?.right ?? DEFAULT_MOROCCO_NORTH_BBOX.right),
  );
  return { bottom, top, left, right };
}

export async function fetchWazeLiveFeed(
  rawBBox?: Partial<WazeBBox>,
  nowMs: number = Date.now(),
): Promise<WazeFeedResult> {
  const bbox = clampMoroccoBBox(rawBBox);
  const key = `${bbox.bottom.toFixed(2)},${bbox.top.toFixed(2)},${bbox.left.toFixed(2)},${bbox.right.toFixed(2)}`;
  const cached = WAZE_CACHE.get(key);
  if (cached && cached.expiresAt > nowMs) {
    return cached.result;
  }

  try {
    const url = `https://www.waze.com/live-map/api/georss?top=${bbox.top}&bottom=${bbox.bottom}&left=${bbox.left}&right=${bbox.right}&env=row&types=alerts,jams`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);

    const response = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "application/json, text/plain, */*",
        Referer: "https://www.waze.com/live-map",
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (
      !response.ok ||
      response.status === 403 ||
      response.status === 429
    ) {
      return { reports: [], status: "unavailable" };
    }

    const text = await response.text();
    const trimmed = text.trim();
    if (
      !trimmed.startsWith("{") ||
      /captcha|recaptcha|access denied|cloudflare/i.test(trimmed.slice(0, 400))
    ) {
      return { reports: [], status: "unavailable" };
    }

    const parsed = JSON.parse(trimmed) as { alerts?: WazeRawAlert[] };
    if (!Array.isArray(parsed.alerts)) {
      return { reports: [], status: "unavailable" };
    }

    const reports = normalizeWazeAlerts(parsed.alerts, nowMs);
    const result: WazeFeedResult = { reports, status: "ok" };
    WAZE_CACHE.set(key, { expiresAt: nowMs + CACHE_TTL_MS, result });
    return result;
  } catch {
    return { reports: [], status: "unavailable" };
  }
}
