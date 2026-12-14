import {
  extractCorridorEndpoints,
  parseDarijaReport,
} from "@/lib/darijaParser";
import { searchMoroccoPlaces } from "@/lib/geocodeService";
import { isValidLiveReportType, LIVE_REPORT_TYPES } from "@/lib/reportTypes";
import type {
  GeocodedPlace,
  LiveReportType,
  ParsedDarijaReport,
} from "@/types/triq";

export const MAX_VOICE_AUDIO_BYTES = 4 * 1024 * 1024;

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/mpeg",
  "audio/wav",
  "audio/aac",
]);

interface GeminiParsedShape {
  type?: unknown;
  locationQuery?: unknown;
  corridorEndpoints?: unknown;
  roadName?: unknown;
  speedLimit?: unknown;
  note?: unknown;
  description?: unknown;
  transcript?: unknown;
  confidence?: unknown;
}

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    type: {
      type: "STRING",
      enum: [...LIVE_REPORT_TYPES],
    },
    locationQuery: { type: "STRING" },
    corridorEndpoints: {
      type: "ARRAY",
      items: { type: "STRING" },
      nullable: true,
    },
    roadName: { type: "STRING", nullable: true },
    speedLimit: { type: "INTEGER", nullable: true },
    note: { type: "STRING" },
    description: { type: "STRING", nullable: true },
    transcript: { type: "STRING", nullable: true },
    confidence: { type: "NUMBER" },
  },
  required: ["type", "locationQuery", "note", "confidence"],
};

export function normalizeAudioMimeType(rawMime: string | undefined | null): string | null {
  if (!rawMime) return null;
  const base = rawMime.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "audio/oga") return "audio/ogg";
  if (base === "video/webm") return "audio/webm";
  if (base === "video/mp4") return "audio/mp4";
  if (base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  return ALLOWED_AUDIO_MIME_TYPES.has(base) ? base : null;
}

async function callGeminiOnce(
  parts: GeminiPart[],
  apiKey: string,
  timeoutMs: number,
): Promise<{ status: number; rawJson: string | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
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

async function callGeminiWithRetry(
  parts: GeminiPart[],
  apiKey: string,
  timeoutMs: number = 6500,
): Promise<string | null> {
  let attempt = await callGeminiOnce(parts, apiKey, timeoutMs);
  if (attempt.status === 503 || attempt.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    attempt = await callGeminiOnce(parts, apiKey, timeoutMs);
  }

  if (!attempt.rawJson) {
    if (attempt.status !== 200) {
      console.warn(
        `[TriqRadar] Gemini parse API returned HTTP ${attempt.status}`,
      );
    }
    return null;
  }
  return attempt.rawJson;
}

function normalizeGeminiJsonToReport(
  rawJson: string,
  fallbackText: string,
): ParsedDarijaReport | null {
  const rawParsed: unknown = JSON.parse(rawJson);
  const candidate = Array.isArray(rawParsed) ? rawParsed[0] : rawParsed;
  if (!candidate || typeof candidate !== "object") {
    return null;
  }

  const parsed = candidate as GeminiParsedShape;
  if (!isValidLiveReportType(parsed.type)) {
    return null;
  }

  const transcript =
    typeof parsed.transcript === "string" && parsed.transcript.trim()
      ? parsed.transcript.trim()
      : undefined;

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
    corridorEndpoints = extractCorridorEndpoints(transcript ?? fallbackText);
  }

  const roadName =
    typeof parsed.roadName === "string" && parsed.roadName.trim()
      ? parsed.roadName.trim()
      : undefined;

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

  const descriptionText =
    typeof parsed.description === "string" && parsed.description.trim()
      ? parsed.description.trim()
      : typeof parsed.note === "string" && parsed.note.trim()
        ? parsed.note.trim()
        : transcript || fallbackText;

  return {
    type: parsed.type as LiveReportType,
    locationQuery: corridorEndpoints
      ? `${corridorEndpoints[0]} ↔ ${corridorEndpoints[1]}`
      : locationQuery,
    rawLocationPhrase: locationQuery,
    ...(typeof speedLimit === "number" ? { speedLimit } : {}),
    ...(roadName ? { roadName } : {}),
    ...(transcript ? { transcript } : {}),
    note: descriptionText,
    confidence: Math.round(confidence * 100) / 100,
    matchedKeywords: ["gemini-3.5-flash-lite"],
    ...(corridorEndpoints ? { corridorEndpoints } : {}),
  };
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

async function geocodeAndClampParsed(parsedInput: ParsedDarijaReport): Promise<{
  parsed: ParsedDarijaReport;
  geocodedResults: GeocodedPlace[];
}> {
  let geocodedResults: GeocodedPlace[] = [];

  if (parsedInput.corridorEndpoints) {
    geocodedResults = await resolveCorridorMidpoint(parsedInput.corridorEndpoints);
  } else if (parsedInput.locationQuery) {
    geocodedResults = await searchMoroccoPlaces(parsedInput.locationQuery);
    if (geocodedResults.length === 0 && parsedInput.roadName) {
      geocodedResults = await searchMoroccoPlaces(
        `${parsedInput.locationQuery} ${parsedInput.roadName}`,
      );
    }
  }

  let parsed = parsedInput;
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

  return { parsed, geocodedResults };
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
    const prompt = `You are a strict Moroccan road-safety report parser. Extract ONE JSON object from this Moroccan Darija, Arabic, or French driver report:
"${inputText}"

Rules:
1. "type": strictly one of "mobile_radar", "tourelle", "autonomous", "red_light", "unmarked_car", "average_speed", "checkpoint", "traffic", "hazard".
2. If the report specifies a road segment BETWEEN two towns (e.g. "mabin tazaghine w hoceima", "entre Nador et Oujda"):
   - set "corridorEndpoints": ["Town A", "Town B"]
   - set "locationQuery": "Town A ↔ Town B"
   - set "confidence" <= 0.60.
3. If the location is nonsensical, gibberish, or unrecognizable (e.g. "douar xyz998877fake"):
   - set "confidence" <= 0.25 and do NOT invent a real city name.
4. Otherwise set "corridorEndpoints": null, "locationQuery": concise Moroccan city/town/road/neighborhood for Nominatim (e.g. "Selouane", "Berkane", "Maarif Casablanca"), and "confidence" between 0.70 and 0.98.
5. "roadName": road code/name if mentioned (e.g. "N16", "A2", "Rocade"), or null.
6. "speedLimit": integer (40..120) or null.
7. "note": concise summary preserving context.`;

    try {
      const rawJson = await callGeminiWithRetry([{ text: prompt }], geminiApiKey);
      if (rawJson) {
        parsed = normalizeGeminiJsonToReport(rawJson, inputText);
        if (parsed) usedAi = true;
      }
    } catch (err) {
      console.warn("[TriqRadar] Gemini text parse error:", err);
    }
  }

  if (!parsed) {
    parsed = parseDarijaReport(inputText);
  }

  const geo = await geocodeAndClampParsed(parsed);
  return {
    parsed: geo.parsed,
    geocodedResults: geo.geocodedResults,
    usedAi,
  };
}

export async function parseVoiceAndGeocodeReport(input: {
  audioBase64: string;
  mimeType: string;
}): Promise<{
  parsed: ParsedDarijaReport;
  transcript: string;
  geocodedResults: GeocodedPlace[];
  usedAi: boolean;
}> {
  const cleanMime = normalizeAudioMimeType(input.mimeType);
  if (!cleanMime) {
    throw new Error("UNSUPPORTED_AUDIO_MIME");
  }

  const cleanBase64 = input.audioBase64.replace(/\s+/g, "");
  const decodedBytes = Buffer.byteLength(cleanBase64, "base64");
  if (!cleanBase64 || decodedBytes <= 0 || decodedBytes > MAX_VOICE_AUDIO_BYTES) {
    throw new Error("INVALID_AUDIO_SIZE");
  }

  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
  if (!geminiApiKey) {
    throw new Error("GEMINI_UNAVAILABLE");
  }

  const voicePrompt = `Listen carefully to this short Moroccan driver voice note (Darija, Arabic, or French).
1. Transcribe accurately what the driver said in "transcript".
2. Extract ONE JSON object with:
   - "type": strictly one of "mobile_radar", "tourelle", "autonomous", "red_light", "unmarked_car", "average_speed", "checkpoint", "traffic", "hazard".
   - "locationQuery": concise Moroccan city/town/road/neighborhood for Nominatim (or "Town A ↔ Town B" if between two towns).
   - "corridorEndpoints": ["Town A", "Town B"] when describing between two cities, otherwise null.
   - "roadName": highway/road identifier if spoken (e.g. "N16", "A2", "Rocade"), or null.
   - "speedLimit": integer (40..120) or null.
   - "note": short structured summary in Darija/French.
   - "description": concise context description.
   - "confidence": 0.0 to 1.0 (cap <= 0.25 if location is unrecognizable or unclear; <= 0.60 for between-two-town corridors).`;

  const rawJson = await callGeminiWithRetry(
    [
      {
        inlineData: {
          mimeType: cleanMime,
          data: cleanBase64,
        },
      },
      { text: voicePrompt },
    ],
    geminiApiKey,
    12_000,
  );

  if (!rawJson) {
    throw new Error("GEMINI_VOICE_FAILED");
  }

  let parsed = normalizeGeminiJsonToReport(rawJson, "");
  if (!parsed) {
    throw new Error("GEMINI_VOICE_INVALID_JSON");
  }

  const transcript = parsed.transcript ?? parsed.note;

  // Enrich with deterministic Darija keyword/place extractor if locationQuery is sparse
  if (!parsed.locationQuery && transcript) {
    const fallbackFromTranscript = parseDarijaReport(transcript);
    parsed = {
      ...parsed,
      locationQuery: fallbackFromTranscript.locationQuery,
      rawLocationPhrase: fallbackFromTranscript.rawLocationPhrase,
      corridorEndpoints:
        parsed.corridorEndpoints ?? fallbackFromTranscript.corridorEndpoints,
    };
  }

  const geo = await geocodeAndClampParsed(parsed);
  return {
    parsed: geo.parsed,
    transcript,
    geocodedResults: geo.geocodedResults,
    usedAi: true,
  };
}
