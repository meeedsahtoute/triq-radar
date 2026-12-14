import {
  extractCorridorEndpoints,
  parseDarijaReport,
} from "@/lib/darijaParser";
import { searchMoroccoPlaces } from "@/lib/geocodeService";
import type {
  GeocodedPlace,
  LiveReportType,
  ParsedDarijaReport,
} from "@/types/triq";

interface GeminiParsedShape {
  type?: unknown;
  locationQuery?: unknown;
  corridorEndpoints?: unknown;
  speedLimit?: unknown;
  note?: unknown;
  confidence?: unknown;
}

const VALID_TYPES = new Set<LiveReportType>([
  "mobile_radar",
  "checkpoint",
  "traffic",
  "hazard",
]);

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    type: {
      type: "STRING",
      enum: ["mobile_radar", "checkpoint", "traffic", "hazard"],
    },
    locationQuery: { type: "STRING" },
    corridorEndpoints: {
      type: "ARRAY",
      items: { type: "STRING" },
      nullable: true,
    },
    speedLimit: { type: "INTEGER", nullable: true },
    note: { type: "STRING" },
    confidence: { type: "NUMBER" },
  },
  required: ["type", "locationQuery", "note", "confidence"],
};

async function callGeminiOnce(
  prompt: string,
  apiKey: string,
): Promise<{ status: number; rawJson: string | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: GEMINI_RESPONSE_SCHEMA,
            temperature: 0.1,
          },
        }),
        signal: controller.signal,
      },
    );

    if (!response.ok) {
      return { status: response.status, rawJson: null };
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    return {
      status: response.status,
      rawJson: payload.candidates?.[0]?.content?.parts?.[0]?.text ?? null,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function parseWithGemini(
  text: string,
  apiKey: string,
): Promise<ParsedDarijaReport | null> {
  try {
    const prompt = `You are a strict Moroccan road-safety report parser. Extract ONE JSON object from this Moroccan Darija, Arabic, or French driver report:
"${text}"

Rules:
1. "type": strictly one of "mobile_radar", "checkpoint", "traffic", "hazard".
2. If the report specifies a road segment BETWEEN two towns (e.g. "mabin tazaghine w hoceima", "entre Nador et Oujda"):
   - set "corridorEndpoints": ["Town A", "Town B"]
   - set "locationQuery": "Town A ↔ Town B"
   - set "confidence" <= 0.60 (never snap to only one endpoint with high confidence).
3. If the location is nonsensical, gibberish, or unrecognizable (e.g. "douar xyz998877fake"):
   - set "confidence" <= 0.25 and do NOT invent a real city name.
4. Otherwise set "corridorEndpoints": null, "locationQuery": concise Moroccan city/town/road/neighborhood for Nominatim (e.g. "Selouane", "Berkane", "Maarif Casablanca"), and "confidence" between 0.70 and 0.98.
5. "speedLimit": integer (40..120) or null.
6. "note": concise summary preserving context.`;

    let attempt = await callGeminiOnce(prompt, apiKey);
    if (attempt.status === 503 || attempt.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      attempt = await callGeminiOnce(prompt, apiKey);
    }

    if (!attempt.rawJson) {
      if (attempt.status !== 200) {
        console.warn(
          `[TriqRadar] Gemini parse API returned HTTP ${attempt.status}`,
        );
      }
      return null;
    }

    const rawParsed: unknown = JSON.parse(attempt.rawJson);
    const candidate = Array.isArray(rawParsed) ? rawParsed[0] : rawParsed;
    if (!candidate || typeof candidate !== "object") {
      return null;
    }

    const parsed = candidate as GeminiParsedShape;
    if (
      typeof parsed.type !== "string" ||
      !VALID_TYPES.has(parsed.type as LiveReportType)
    ) {
      return null;
    }

    let corridorEndpoints: [string, string] | undefined;
    if (
      Array.isArray(parsed.corridorEndpoints) &&
      parsed.corridorEndpoints.length === 2 &&
      typeof parsed.corridorEndpoints[0] === "string" &&
      typeof parsed.corridorEndpoints[1] === "string" &&
      parsed.corridorEndpoints[0].trim() &&
      parsed.corridorEndpoints[1].trim()
    ) {
      corridorEndpoints = [
        parsed.corridorEndpoints[0].trim(),
        parsed.corridorEndpoints[1].trim(),
      ];
    } else {
      corridorEndpoints = extractCorridorEndpoints(text);
    }

    const locationQuery =
      typeof parsed.locationQuery === "string" && parsed.locationQuery.trim()
        ? parsed.locationQuery.trim()
        : corridorEndpoints
          ? `${corridorEndpoints[0]} ↔ ${corridorEndpoints[1]}`
          : "";

    const speedLimit =
      typeof parsed.speedLimit === "number" &&
      Number.isFinite(parsed.speedLimit) &&
      parsed.speedLimit >= 20 &&
      parsed.speedLimit <= 140
        ? Math.round(parsed.speedLimit)
        : undefined;

    let confidence =
      typeof parsed.confidence === "number" && Number.isFinite(parsed.confidence)
        ? Math.min(1, Math.max(0, parsed.confidence))
        : 0.85;

    if (corridorEndpoints) {
      confidence = Math.min(confidence, 0.58);
    }

    return {
      type: parsed.type as LiveReportType,
      locationQuery: corridorEndpoints
        ? `${corridorEndpoints[0]} ↔ ${corridorEndpoints[1]}`
        : locationQuery,
      rawLocationPhrase: locationQuery,
      ...(typeof speedLimit === "number" ? { speedLimit } : {}),
      note:
        typeof parsed.note === "string" && parsed.note.trim()
          ? parsed.note.trim()
          : text,
      confidence: Math.round(confidence * 100) / 100,
      matchedKeywords: ["gemini-3.5-flash-lite"],
      ...(corridorEndpoints ? { corridorEndpoints } : {}),
    };
  } catch (err) {
    console.warn("[TriqRadar] Gemini parse error:", err);
    return null;
  }
}

async function resolveCorridorMidpoint(
  endpoints: [string, string],
): Promise<GeocodedPlace[]> {
  const [fromQuery, toQuery] = endpoints;
  const [fromList, toList] = await Promise.all([
    searchMoroccoPlaces(fromQuery),
    searchMoroccoPlaces(toQuery),
  ]);
  const from = fromList[0];
  const to = toList[0];
  if (!from || !to) {
    return from ? [from] : to ? [to] : [];
  }

  let midLat = (from.lat + to.lat) / 2;
  let midLng = (from.lng + to.lng) / 2;

  // Try real OSRM road midpoint when available
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const osrmRes = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`,
      { signal: controller.signal },
    );
    clearTimeout(timer);
    if (osrmRes.ok) {
      const osrmJson = (await osrmRes.json()) as {
        code?: string;
        routes?: Array<{ geometry?: { coordinates?: Array<[number, number]> } }>;
      };
      const pts = osrmJson.routes?.[0]?.geometry?.coordinates;
      if (pts && pts.length > 2) {
        const midPt = pts[Math.floor(pts.length / 2)];
        midLng = midPt[0];
        midLat = midPt[1];
      }
    }
  } catch {
    // Keep geometric midpoint fallback
  }

  return [
    {
      id: `corridor-${from.id}-${to.id}`,
      shortName: `Axe ${from.shortName} ↔ ${to.shortName} (approx.)`,
      displayName: `Point médian estimé entre ${from.shortName} et ${to.shortName}, Maroc`,
      lat: Math.round(midLat * 100000) / 100000,
      lng: Math.round(midLng * 100000) / 100000,
      source: "local",
    },
  ];
}

export async function parseAndGeocodeReport(rawText: string): Promise<{
  parsed: ParsedDarijaReport;
  geocodedResults: GeocodedPlace[];
  usedAi: boolean;
}> {
  const inputText = rawText.trim().slice(0, 400);
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();

  let parsed: ParsedDarijaReport | null = null;
  let usedAi = false;

  if (geminiApiKey) {
    parsed = await parseWithGemini(inputText, geminiApiKey);
    if (parsed) {
      usedAi = true;
    }
  }

  if (!parsed) {
    parsed = parseDarijaReport(inputText);
  }

  const geocodedResults = parsed.corridorEndpoints
    ? await resolveCorridorMidpoint(parsed.corridorEndpoints)
    : parsed.locationQuery
      ? await searchMoroccoPlaces(parsed.locationQuery)
      : [];

  if (geocodedResults.length === 0) {
    parsed = {
      ...parsed,
      confidence: Math.min(parsed.confidence, 0.3),
    };
  } else if (parsed.corridorEndpoints) {
    parsed = {
      ...parsed,
      confidence: Math.min(parsed.confidence, 0.6),
    };
  }

  return {
    parsed,
    geocodedResults,
    usedAi,
  };
}
