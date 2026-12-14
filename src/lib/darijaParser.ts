import { MOROCCO_PLACES } from "@/data/moroccoPlaces";
import type { LiveReportType, ParsedDarijaReport } from "@/types/triq";

interface KeywordRule {
  type: LiveReportType;
  weight: number;
  patterns: RegExp[];
}

const KEYWORD_RULES: KeywordRule[] = [
  {
    type: "tourelle",
    weight: 3.4,
    patterns: [/\btourelle\b/i, /\b2\s*sens\b/i, /توريل/u, /جوج\s*اتجاهات/u],
  },
  {
    type: "autonomous",
    weight: 3.4,
    patterns: [
      /\bautonome\b/i,
      /\bpoliscan\b/i,
      /\bvitronic\b/i,
      /\bremorque\b/i,
      /مستقل/u,
    ],
  },
  {
    type: "red_light",
    weight: 3.4,
    patterns: [
      /\bfeu\s+rouge\b/i,
      /\bred\s+light\b/i,
      /\bdaw\s+(?:l?hmar|7mar)\b/i,
      /ضو\s*حمر/u,
      /الضو\s*الحمر/u,
    ],
  },
  {
    type: "unmarked_car",
    weight: 3.4,
    patterns: [
      /\bvoiture\s+banalis[ée]e\b/i,
      /\bbanalis[ée]e\b/i,
      /\bembarqu[ée]\b/i,
      /\btomobil\s+(?:3adiya|mkhbya)\b/i,
      /سيارة\s*(?:مدنية|مخبية)/u,
    ],
  },
  {
    type: "average_speed",
    weight: 3.4,
    patterns: [
      /\btron[çc]on\b/i,
      /\bvitesse\s+moyenne\b/i,
      /السرعة\s*المتوسطة/u,
    ],
  },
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
  /(?:\b(?:f|fi|à|a|au|aux|sur|vers|jiha|jihat|dakhla\s+(?:d|dyal|de)|dkhla\s+(?:d|dyal)|khrouj\s+(?:d|dyal|de)|entr[ée]e\s+(?:de|d')?|sortie\s+(?:de|d')?|pr[èe]s\s+(?:de|d')?|qbel|qbal|avant|ba3d|b3d|apr[èe]s|hda|hdah|mabin|bin|entre|between|triq|treq|route\s+(?:de|d')?|autoroute|rocade)\b|(?:فـ?|في|جهة|الداخلة\s+د|الدخلة\s+د|قبل|بعد|حدا|مابين|بين|طريق))/i;

const CORRIDOR_REGEX =
  /(?:\b(?:mabin|bin|entre|between)\b|مابين|بين)\s+([^\s,;]+(?:\s+[^\s,;]+){0,3}?)\s+(?:\b(?:w|o|et|and|à|vers)\b|و)\s+([^\s,;?!؟]+(?:\s+[^\s,;?!؟]+){0,2})/i;

const RECOGNIZED_ROAD_HINT_REGEX =
  /\b(?:autoroute|rocade|boulevard|bd|avenue|av|rue|hay|quartier|n\d{1,2}|a\d{1,2}|r\d{3})\b/i;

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
  "mabin",
  "bin",
  "entre",
  "between",
  "w",
  "et",
  "and",
  "triq",
  "treq",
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
  "مابين",
  "بين",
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

export function findOrderedMoroccoPlacesInText(
  phrase: string,
): Array<{ placeName: string; index: number }> {
  const lower = phrase.toLowerCase();
  const hits: Array<{ placeName: string; index: number; len: number }> = [];

  for (const place of MOROCCO_PLACES) {
    for (const alias of place.aliases) {
      const idx = lower.indexOf(alias);
      if (idx === -1) continue;
      const isAscii = /^[a-z0-9\s'-]+$/i.test(alias);
      if (isAscii) {
        const before = idx === 0 ? " " : lower[idx - 1];
        const after =
          idx + alias.length >= lower.length ? " " : lower[idx + alias.length];
        if (/[a-z0-9]/i.test(before) || /[a-z0-9]/i.test(after)) {
          continue;
        }
      }
      hits.push({ placeName: place.shortName, index: idx, len: alias.length });
    }
  }

  // Sort by position in sentence (and longest alias first on tie)
  hits.sort((a, b) => a.index - b.index || b.len - a.len);

  const unique: Array<{ placeName: string; index: number }> = [];
  const seen = new Set<string>();
  for (const h of hits) {
    if (!seen.has(h.placeName)) {
      seen.add(h.placeName);
      unique.push({ placeName: h.placeName, index: h.index });
    }
  }
  return unique;
}

function findBestMoroccoPlaceFromPhrase(
  phrase: string,
): { placeName: string; index: number; isAnchorTarget: boolean } | null {
  const lower = phrase.toLowerCase();
  const anchorMatch = lower.match(
    /(?:qbel|avant|ba3d|apr[èe]s|dakhla\s+(?:d|dyal|de)|dkhla\s+(?:d|dyal)|entr[ée]e\s+(?:de|d')?|sortie\s+(?:de|d')?|pr[èe]s\s+(?:de|d')?|hda|قبل|بعد|الدخلة\s+د|الداخلة\s+د)\s+([^\s,;]+(?:\s+[^\s,;]+)?)/i,
  );

  if (anchorMatch) {
    const anchorHits = findOrderedMoroccoPlacesInText(anchorMatch[1]);
    if (anchorHits.length > 0) {
      return {
        placeName: anchorHits[0].placeName,
        index: lower.indexOf(anchorHits[0].placeName.toLowerCase()),
        isAnchorTarget: true,
      };
    }
  }

  const ordered = findOrderedMoroccoPlacesInText(phrase);
  if (ordered.length === 0) return null;
  const last = ordered[ordered.length - 1];
  return {
    placeName: last.placeName,
    index: last.index,
    isAnchorTarget: false,
  };
}

function cleanLocationTokens(phrase: string): string {
  const cleaned = phrase
    .replace(/[.,!?;:()"'؟]/g, " ")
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

export function extractCorridorEndpoints(
  text: string,
): [string, string] | undefined {
  const corridorMatch = CORRIDOR_REGEX.exec(text);
  if (!corridorMatch) return undefined;

  const leftHits = findOrderedMoroccoPlacesInText(corridorMatch[1]);
  const rightHits = findOrderedMoroccoPlacesInText(corridorMatch[2]);

  const left = leftHits[0]?.placeName || cleanLocationTokens(corridorMatch[1]);
  const right =
    rightHits[0]?.placeName || cleanLocationTokens(corridorMatch[2]);

  if (left && right && left.toLowerCase() !== right.toLowerCase()) {
    return [left, right];
  }
  return undefined;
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
    tourelle: 0,
    autonomous: 0,
    red_light: 0,
    unmarked_car: 0,
    average_speed: 0,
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
    if (/^(?:triq|treq|route|autoroute|rocade|طريق)/i.test(prepMatch[0])) {
      rawLocationPhrase = `${prepMatch[0]} ${rawLocationPhrase}`.trim();
    } else if (
      /^(?:dakhla|dkhla|khrouj|entr[ée]e|sortie|mabin|bin|entre|between|الداخلة|الدخلة|مابين|بين)/i.test(
        prepMatch[0],
      )
    ) {
      rawLocationPhrase = `${prepMatch[0]} ${rawLocationPhrase}`.trim();
    }
  } else {
    rawLocationPhrase = text;
  }

  // Check for ambiguous between-cities corridor ("mabin A w B", "entre A et B")
  const corridorEndpoints =
    extractCorridorEndpoints(rawLocationPhrase) ??
    extractCorridorEndpoints(text);

  if (corridorEndpoints) {
    const [fromName, toName] = corridorEndpoints;
    return {
      type: bestType,
      locationQuery: `${fromName} ↔ ${toName}`,
      rawLocationPhrase: rawLocationPhrase || text,
      ...(typeof speedLimit === "number" ? { speedLimit } : {}),
      note: text,
      confidence: 0.55,
      matchedKeywords,
      corridorEndpoints,
    };
  }

  const knownPlace =
    findBestMoroccoPlaceFromPhrase(rawLocationPhrase) ??
    findBestMoroccoPlaceFromPhrase(text);

  const cleanedPhrase = cleanLocationTokens(rawLocationPhrase);
  const locationQuery =
    knownPlace?.placeName || cleanedPhrase || cleanLocationTokens(text);

  const hasRecognizedRoad = RECOGNIZED_ROAD_HINT_REGEX.test(
    `${rawLocationPhrase} ${text}`,
  );

  let confidence: number;
  if (knownPlace) {
    confidence = 0.55 + (bestScore > 0 ? 0.35 : 0) + (prepMatch ? 0.08 : 0);
  } else if (hasRecognizedRoad && cleanedPhrase.length >= 3) {
    confidence = 0.4 + (bestScore > 0 ? 0.25 : 0);
  } else {
    // Unknown/unverified location phrase -> cap honestly <= 0.30
    confidence = bestScore > 0 ? 0.25 : 0.15;
  }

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
