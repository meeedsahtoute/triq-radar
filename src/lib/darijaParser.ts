import { MOROCCO_PLACES } from "@/data/moroccoPlaces";
import type { LiveReportType, ParsedDarijaReport } from "@/types/triq";

interface KeywordRule {
  type: LiveReportType;
  weight: number;
  patterns: RegExp[];
}

const KEYWORD_RULES: KeywordRule[] = [
  {
    type: "mobile_radar",
    weight: 3,
    patterns: [
      /\bradar(?:s)?\b/i,
      /\bmtehr+e?k\b/i,
      /\bmotahar+ik\b/i,
      /\blaser\b/i,
      /\bjumelles?\b/i,
      /\bkiflash\b/i,
      /\bflash\b/i,
      /\bmokhfi\b/i,
      /رادار/u,
      /متحرك/u,
      /ليزر/u,
      /مخفي/u,
    ],
  },
  {
    type: "checkpoint",
    weight: 3,
    patterns: [
      /\bbar+age\b/i,
      /\bpolice\b/i,
      /\bbolis\b/i,
      /\bgendarme(?:rie)?\b/i,
      /\bjdar?miya\b/i,
      /\bdarak\b/i,
      /\bcontr[ôo]le\b/i,
      /\btaftich\b/i,
      /\bwraq\b/i,
      /براج/u,
      /بوليس/u,
      /جدارمية/u,
      /الدرك/u,
      /درك/u,
      /تفتيش/u,
    ],
  },
  {
    type: "traffic",
    weight: 2.5,
    patterns: [
      /\bzahma\b/i,
      /\bza7ma\b/i,
      /\bembouteillage\b/i,
      /\bbouchon\b/i,
      /\bbloqu[ée]e?\b/i,
      /\bmbloki\b/i,
      /\bsirkulasyon\b/i,
      /\bcirculation\b/i,
      /\bralenti\b/i,
      /\bwaqfa\b/i,
      /زحمة/u,
      /ازدحام/u,
      /مبلوكي/u,
      /واقفة/u,
    ],
  },
  {
    type: "hazard",
    weight: 2.5,
    patterns: [
      /\baccident\b/i,
      /\bksida\b/i,
      /\bkassida\b/i,
      /\btravaux\b/i,
      /\bachghal\b/i,
      /\bdanger\b/i,
      /\bkhatar\b/i,
      /\bpanne\b/i,
      /\bhofra\b/i,
      /\btrou\b/i,
      /\bbrouillard\b/i,
      /كسيدة/u,
      /حادثة/u,
      /اشغال/u,
      /خطر/u,
      /حفرة/u,
      /ضباب/u,
    ],
  },
];

const SPATIAL_PREPOSITION_REGEX =
  /(?:\b(?:f|fi|à|a|au|aux|sur|vers|jiha|jihat|dakhla\s+(?:d|dyal|de)|dkhla\s+(?:d|dyal)|khrouj\s+(?:d|dyal|de)|entr[ée]e\s+(?:de|d')?|sortie\s+(?:de|d')?|pr[èe]s\s+(?:de|d')?|qbel|qbal|avant|ba3d|b3d|apr[èe]s|hda|hdah|triq|route\s+(?:de|d')?|autoroute|rocade)\b|(?:فـ?|في|جهة|الداخلة\s+د|الدخلة\s+د|قبل|بعد|حدا|طريق))/i;

const NOISE_WORDS = new Set([
  "kayn",
  "kayna",
  "kain",
  "kaina",
  "كاين",
  "كاينة",
  "il",
  "y",
  "a",
  "un",
  "une",
  "des",
  "le",
  "la",
  "les",
  "du",
  "de",
  "d",
  "dyal",
  "dial",
  "f",
  "fi",
  "ف",
  "في",
  "au",
  "aux",
  "sur",
  "vers",
  "avec",
  "attention",
  "reddo",
  "rdou",
  "bal",
  "balkom",
  "radar",
  "radars",
  "mtehrrek",
  "motaharrik",
  "mobile",
  "laser",
  "barrage",
  "barage",
  "police",
  "gendarme",
  "gendarmerie",
  "darak",
  "jdarmiya",
  "zahma",
  "za7ma",
  "embouteillage",
  "bouchon",
  "accident",
  "ksida",
  "travaux",
  "danger",
  "dakhla",
  "dkhla",
  "khrouj",
  "entree",
  "entrée",
  "sortie",
  "jiha",
  "jihat",
  "qbel",
  "qbal",
  "avant",
  "ba3d",
  "b3d",
  "apres",
  "après",
  "hda",
  "hdah",
  "pres",
  "près",
  "triq",
  "route",
  "rond-point",
  "rond",
  "point",
  "rondpoint",
  "raha",
  "rah",
  "bzaf",
  "bezzaf",
  "kbira",
  "kbir",
  "رادار",
  "متحرك",
  "براج",
  "بوليس",
  "جدارمية",
  "زحمة",
  "ازدحام",
  "كسيدة",
  "طريق",
  "الدخلة",
  "الداخلة",
  "جهة",
  "قبل",
  "بعد",
  "حدا",
  "د",
]);

function normalizeText(input: string): string {
  return input.trim().replace(/\s+/g, " ");
}

function extractSpeedLimit(text: string): number | undefined {
  const contextual = text.match(
    /(?:limit[ée]?\s*(?:à|a)?|vitesse|radar|radars|سرعة|محدد\s*ف?|رادار)\s*[:=]?\s*(40|50|60|70|80|90|100|110|120)\b/i,
  );
  if (contextual) {
    return Number(contextual[1]);
  }
  const explicitUnit = text.match(
    /\b(40|50|60|70|80|90|100|110|120)\s*(?:km\/h|kmh|km)\b/i,
  );
  if (explicitUnit) {
    return Number(explicitUnit[1]);
  }
  return undefined;
}

function findBestMoroccoPlaceFromPhrase(
  phrase: string,
): { placeName: string; index: number; isAnchorTarget: boolean } | null {
  const lower = phrase.toLowerCase();
  const anchorMatch = lower.match(
    /(?:qbel|avant|ba3d|apr[èe]s|dakhla\s+(?:d|dyal|de)|dkhla\s+(?:d|dyal)|entr[ée]e\s+(?:de|d')?|sortie\s+(?:de|d')?|pr[èe]s\s+(?:de|d')?|hda|قبل|بعد|الدخلة\s+د|الداخلة\s+د)\s+([^\s,;]+(?:\s+[^\s,;]+)?)/i,
  );

  if (anchorMatch) {
    const anchorTarget = anchorMatch[1].toLowerCase();
    for (const place of MOROCCO_PLACES) {
      for (const alias of place.aliases) {
        if (anchorTarget.includes(alias)) {
          return {
            placeName: place.shortName,
            index: lower.indexOf(alias),
            isAnchorTarget: true,
          };
        }
      }
    }
  }

  // Otherwise scan all known Moroccan places in the phrase; prefer the most specific/latest match
  let best: { placeName: string; index: number; isAnchorTarget: boolean } | null =
    null;

  for (const place of MOROCCO_PLACES) {
    for (const alias of place.aliases) {
      const idx = lower.indexOf(alias);
      if (idx === -1) continue;
      // Ensure word boundary for short ASCII aliases
      const isAscii = /^[a-z0-9\s'-]+$/i.test(alias);
      if (isAscii) {
        const before = idx === 0 ? " " : lower[idx - 1];
        const after =
          idx + alias.length >= lower.length ? " " : lower[idx + alias.length];
        if (/[a-z0-9]/i.test(before) || /[a-z0-9]/i.test(after)) {
          continue;
        }
      }
      if (!best || idx >= best.index) {
        best = {
          placeName: place.shortName,
          index: idx,
          isAnchorTarget: false,
        };
      }
    }
  }

  return best;
}

function cleanLocationTokens(phrase: string): string {
  const cleaned = phrase
    .replace(/[.,!?;:()"']/g, " ")
    .replace(/\b(?:d'|l')\b/gi, " ")
    .replace(/\b(?:d'|l')([a-z\u0600-\u06FF]+)/gi, "$1")
    .split(/\s+/)
    .filter((token) => {
      const lower = token.toLowerCase();
      if (!lower) return false;
      if (/^\d+$/.test(lower)) return false;
      return !NOISE_WORDS.has(lower);
    });

  return cleaned.join(" ").trim();
}

export function parseDarijaReport(rawInput: string): ParsedDarijaReport {
  const text = normalizeText(rawInput);
  if (!text) {
    return {
      type: "mobile_radar",
      locationQuery: "",
      rawLocationPhrase: "",
      note: "",
      confidence: 0,
      matchedKeywords: [],
    };
  }

  const scores: Record<LiveReportType, number> = {
    mobile_radar: 0,
    checkpoint: 0,
    traffic: 0,
    hazard: 0,
  };
  const matchedKeywords: string[] = [];

  for (const rule of KEYWORD_RULES) {
    for (const pattern of rule.patterns) {
      const match = text.match(pattern);
      if (match) {
        scores[rule.type] += rule.weight;
        matchedKeywords.push(match[0]);
      }
    }
  }

  let bestType: LiveReportType = "mobile_radar";
  let bestScore = -1;
  for (const [type, score] of Object.entries(scores) as Array<
    [LiveReportType, number]
  >) {
    if (score > bestScore) {
      bestScore = score;
      bestType = type;
    }
  }

  const speedLimit = extractSpeedLimit(text);

  // Extract raw location phrase starting from the first spatial preposition
  const prepMatch = SPATIAL_PREPOSITION_REGEX.exec(text);
  let rawLocationPhrase = "";
  if (prepMatch) {
    rawLocationPhrase = text
      .slice(prepMatch.index + prepMatch[0].length)
      .replace(/^[\s:,-]+/, "")
      .trim();
    // Keep the preposition context if it starts with triq/route/autoroute/rocade
    if (/^(?:triq|route|autoroute|rocade|طريق)/i.test(prepMatch[0])) {
      rawLocationPhrase = `${prepMatch[0]} ${rawLocationPhrase}`.trim();
    } else if (
      /^(?:dakhla|dkhla|khrouj|entr[ée]e|sortie|الداخلة|الدخلة)/i.test(
        prepMatch[0],
      )
    ) {
      rawLocationPhrase = `${prepMatch[0]} ${rawLocationPhrase}`.trim();
    }
  } else {
    rawLocationPhrase = text;
  }

  const knownPlace =
    findBestMoroccoPlaceFromPhrase(rawLocationPhrase) ??
    findBestMoroccoPlaceFromPhrase(text);

  const cleanedPhrase = cleanLocationTokens(rawLocationPhrase);
  const locationQuery =
    knownPlace?.placeName || cleanedPhrase || cleanLocationTokens(text);

  let confidence = 0.35;
  if (bestScore > 0) confidence += 0.35;
  if (knownPlace) confidence += 0.2;
  else if (cleanedPhrase.length >= 3) confidence += 0.12;
  if (prepMatch) confidence += 0.08;
  confidence = Math.min(0.98, Math.round(confidence * 100) / 100);

  return {
    type: bestType,
    locationQuery,
    rawLocationPhrase: rawLocationPhrase || text,
    ...(typeof speedLimit === "number" ? { speedLimit } : {}),
    note: text,
    confidence,
    matchedKeywords,
  };
}
