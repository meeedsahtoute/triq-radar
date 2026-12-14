import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeAndTagRadars } from "@/lib/fixedRadarsService";
import { parseAndGeocodeReport } from "@/lib/reportParserService";
import type { FixedRadar } from "@/types/triq";

describe("Fixed Radars OSM Deduplication & Tagging", () => {
  it("marks real OSM radars as osm_verified and deduplicates curated markers within 500m", () => {
    // curated-rif-07 is at (35.19832, -3.92014) -> place OSM point ~184m away
    const osmRadars: FixedRadar[] = [
      {
        id: "osm-node-11704689354",
        lat: 35.1966859,
        lng: -3.9198232,
        name: "Radar Fixe OSM",
        road: "Route Nationale / Autoroute",
        city: "Maroc",
        speedLimit: 60,
        source: "osm",
      },
    ];

    const merged = mergeAndTagRadars(osmRadars);
    const verified = merged.filter((r) => r.verificationStatus === "osm_verified");
    const estimated = merged.filter(
      (r) => r.verificationStatus === "community_estimate",
    );

    expect(verified).toHaveLength(1);
    expect(verified[0]?.id).toBe("osm-node-11704689354");
    expect(verified[0]?.city).toBe("Al Hoceima"); // Enriched from curated-rif-07
    // curated-rif-07 should be deduplicated out of community_estimate list
    expect(estimated.some((r) => r.id === "curated-rif-07")).toBe(false);
    expect(estimated.length).toBeGreaterThan(60);
  });
});

describe("Gemini Parser Array Unwrap & 503 Retry", () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
    vi.restoreAllMocks();
  });

  it("retries once on HTTP 503 and unwraps array JSON responses", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    let geminiCalls = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("generativelanguage.googleapis.com")) {
        geminiCalls += 1;
        if (geminiCalls === 1) {
          return new Response("Service Unavailable", { status: 503 });
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify([
                        {
                          type: "mobile_radar",
                          locationQuery: "Selouane",
                          corridorEndpoints: null,
                          speedLimit: 60,
                          note: "Radar mobile à Selouane",
                          confidence: 0.92,
                        },
                      ]),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      // Nominatim mock fallback
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const result = await parseAndGeocodeReport(
      "كاين رادار متحرك ف الدخلة د سلوان",
    );

    expect(geminiCalls).toBe(2);
    expect(result.usedAi).toBe(true);
    expect(result.parsed.type).toBe("mobile_radar");
    expect(result.parsed.locationQuery).toBe("Selouane");
    expect(result.geocodedResults[0]?.shortName).toBe("Selouane");
  });
});
