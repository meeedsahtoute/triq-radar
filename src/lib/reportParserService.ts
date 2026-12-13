import { parseDarijaReport } from "@/lib/darijaParser";
import { searchMoroccoPlaces } from "@/lib/geocodeService";
import type {
  GeocodedPlace,
  LiveReportType,
  ParsedDarijaReport,
} from "@/types/triq";

interface GeminiParsedShape {
  type?: unknown;
  locationQuery?: unknown;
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

async function parseWithGemini(
  text: string,
  apiKey: string,
): Promise<ParsedDarijaReport | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    const prompt = `You are a Moroccan road-safety report parser. Extract structured JSON from this Moroccan Darija, Arabic, or French driver report:
"${text}"

Return strictly a JSON object with keys:
- "type": one of "mobile_radar", "checkpoint", "traffic", "hazard"
- "locationQuery": concise Moroccan city, town, road, or neighborhood name suitable for Nominatim geocoding in Morocco (e.g. "Selouane", "Berkane", "Maarif Casablanca")
- "speedLimit": optional integer (e.g. 60, 80, 100, 120) or null
- "note": short clean summary preserving key road context
- "confidence": number between 0 and 1`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.1,
          },
        }),
        signal: controller.signal,
      },
    );
    clearTimeout(timer);

    if (!response.ok) return null;
    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawJson = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) return null;

    const parsed = JSON.parse(rawJson) as GeminiParsedShape;
    if (
      typeof parsed.type !== "string" ||
      !VALID_TYPES.has(parsed.type as LiveReportType) ||
      typeof parsed.locationQuery !== "string" ||
      !parsed.locationQuery.trim()
    ) {
      return null;
    }

    const speedLimit =
      typeof parsed.speedLimit === "number" &&
      Number.isFinite(parsed.speedLimit) &&
      parsed.speedLimit >= 20 &&
      parsed.speedLimit <= 140
        ? Math.round(parsed.speedLimit)
        : undefined;

    const confidence =
      typeof parsed.confidence === "number" && Number.isFinite(parsed.confidence)
        ? Math.min(1, Math.max(0, parsed.confidence))
        : 0.9;

    return {
      type: parsed.type as LiveReportType,
      locationQuery: parsed.locationQuery.trim(),
      rawLocationPhrase: parsed.locationQuery.trim(),
      ...(typeof speedLimit === "number" ? { speedLimit } : {}),
      note:
        typeof parsed.note === "string" && parsed.note.trim()
          ? parsed.note.trim()
          : text,
      confidence,
      matchedKeywords: ["gemini-ai"],
    };
  } catch {
    return null;
  }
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

  const geocodedResults = parsed.locationQuery
    ? await searchMoroccoPlaces(parsed.locationQuery)
    : [];

  return {
    parsed,
    geocodedResults,
    usedAi,
  };
}
