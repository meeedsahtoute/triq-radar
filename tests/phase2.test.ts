import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as getRouteApi } from "@/app/api/route/route";
import { POST as postParseReportApi } from "@/app/api/parse-report/route";
import { GET as getWeatherApi } from "@/app/api/weather/route";
import { buildEmpiricalAmbushZones } from "@/lib/ambushService";
import {
  fetchLufopMoroccoRadars,
  mergeAndTagRadars,
} from "@/lib/fixedRadarsService";
import {
  classifyWeatherCondition,
  fetchRouteWeatherSummary,
  sampleRouteCoordinates,
} from "@/lib/weatherService";
import { fetchWazeLiveFeed, normalizeWazeAlerts } from "@/lib/wazeService";
import type { AmbushZone, FixedRadar, LiveReport } from "@/types/triq";

describe("Phase 2: Open-Meteo Route Weather", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("classifies fog, heavy rain, crosswind, and clear conditions accurately", () => {
    expect(
      classifyWeatherCondition({ weatherCode: 45, windSpeedKmh: 10 }),
    ).toBe("fog");
    expect(
      classifyWeatherCondition({
        weatherCode: 3,
        windSpeedKmh: 12,
        visibilityMeters: 650,
      }),
    ).toBe("fog");
    expect(
      classifyWeatherCondition({ weatherCode: 65, windSpeedKmh: 18 }),
    ).toBe("heavy_rain");
    expect(
      classifyWeatherCondition({ weatherCode: 95, windSpeedKmh: 20 }),
    ).toBe("heavy_rain");
    expect(
      classifyWeatherCondition({ weatherCode: 2, windSpeedKmh: 48 }),
    ).toBe("crosswind");
    expect(
      classifyWeatherCondition({
        weatherCode: 1,
        windSpeedKmh: 14,
        visibilityMeters: 10000,
      }),
    ).toBe("clear");
  });

  it("samples evenly spaced points along a polyline preserving start and end", () => {
    const polyline = Array.from({ length: 21 }, (_, idx) => ({
      lat: 35.0 + idx * 0.01,
      lng: -3.0 - idx * 0.02,
    }));
    const sampled = sampleRouteCoordinates(polyline, 5);
    expect(sampled).toHaveLength(5);
    expect(sampled[0]).toEqual(polyline[0]);
    expect(sampled[4]).toEqual(polyline[20]);
  });

  it("aggregates multi-point Open-Meteo weather hazards and handles upstream failure gracefully", async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify([
          {
            current: {
              temperature_2m: 14.2,
              weather_code: 45,
              wind_speed_10m: 12,
              visibility: 400,
            },
          },
          {
            current: {
              temperature_2m: 19.8,
              weather_code: 2,
              wind_speed_10m: 51,
              visibility: 8000,
            },
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const summary = await fetchRouteWeatherSummary([
      { lat: 35.1234, lng: -3.4567 },
      { lat: 35.2345, lng: -3.8901 },
    ]);

    expect(summary.status).toBe("ok");
    expect(summary.overallHazard).toBe("fog");
    expect(summary.hazards).toEqual(["fog", "crosswind"]);
    expect(summary.minTempC).toBe(14);
    expect(summary.maxTempC).toBe(20);
    expect(summary.maxWindKmh).toBe(51);
    expect(summary.minVisibilityMeters).toBe(400);

    // Distinct coordinates trigger fresh fetch; verify 503 returns clean unavailable state
    globalThis.fetch = vi.fn(
      async () => new Response("Error", { status: 503 }),
    ) as typeof fetch;

    const unavailable = await fetchRouteWeatherSummary([
      { lat: 33.9911, lng: -6.8811 },
    ]);
    expect(unavailable.status).toBe("unavailable");
    expect(unavailable.samples).toHaveLength(0);
  });
});

describe("Phase 2: Optional Waze GeoRSS Feed & Graceful Fallback", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("normalizes Waze alerts into read-only waze_live reports", () => {
    const now = 1_770_000_000_000;
    const reports = normalizeWazeAlerts(
      [
        {
          uuid: "abc-1",
          type: "POLICE",
          subtype: "POLICE_HIDING",
          street: "N16 Rocade",
          city: "Nador",
          location: { x: -2.93, y: 35.17 },
          nThumbsUp: 4,
          pubMillis: now - 120_000,
        },
        {
          uuid: "abc-2",
          type: "POLICE",
          street: "Avenue Mohammed V",
          location: { x: -2.95, y: 35.15 },
        },
        {
          uuid: "abc-3",
          type: "ACCIDENT",
          city: "Berkane",
          location: { x: -2.32, y: 34.92 },
        },
        {
          uuid: "abc-4",
          type: "JAM",
          street: "Boulevard Hassan II",
          location: { x: -1.91, y: 34.68 },
        },
        {
          uuid: "invalid",
          type: "HAZARD",
          location: {},
        },
      ],
      now,
    );

    expect(reports).toHaveLength(4);
    expect(reports[0]).toMatchObject({
      id: "waze-abc-1",
      type: "mobile_radar",
      source: "waze_live",
      confirmations: 5,
      isDemo: false,
    });
    expect(reports[1]?.type).toBe("checkpoint");
    expect(reports[2]?.type).toBe("hazard");
    expect(reports[3]?.type).toBe("traffic");
  });

  it("degrades cleanly to status unavailable on 403 and reCAPTCHA HTML without throwing", async () => {
    globalThis.fetch = vi.fn(
      async () => new Response("Forbidden", { status: 403 }),
    ) as typeof fetch;

    const blocked403 = await fetchWazeLiveFeed({
      bottom: 33.11,
      top: 34.11,
      left: -6.11,
      right: -5.11,
    });
    expect(blocked403).toEqual({ reports: [], status: "unavailable" });

    globalThis.fetch = vi.fn(
      async () =>
        new Response("<html><title>reCAPTCHA verification</title></html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }),
    ) as typeof fetch;

    const captchaHtml = await fetchWazeLiveFeed({
      bottom: 33.22,
      top: 34.22,
      left: -6.22,
      right: -5.22,
    });
    expect(captchaHtml).toEqual({ reports: [], status: "unavailable" });
  });
});

describe("Phase 2: Lufop Speed Camera Adapter & Deduplication", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("deduplicates Lufop cameras within 500m of OSM cameras and deduplicates curated markers", () => {
    const osmRadars: FixedRadar[] = [
      {
        id: "osm-1",
        lat: 35.19668,
        lng: -3.91982,
        name: "Radar Fixe OSM",
        road: "N16",
        city: "Al Hoceima",
        speedLimit: 60,
        source: "osm",
      },
    ];

    const lufopRadars: FixedRadar[] = [
      // Duplicate within ~180m of osm-1 -> should be dropped in favor of osm_verified
      {
        id: "lufop-dup",
        lat: 35.1982,
        lng: -3.9201,
        name: "Radar Lufop Proche",
        road: "N16",
        city: "Al Hoceima",
        speedLimit: 60,
        source: "lufop",
      },
      // Distinct Lufop radar ~10km away on N2 Selouane area -> should persist as lufop_verified
      {
        id: "lufop-distinct",
        lat: 35.095,
        lng: -2.935,
        name: "Radar Tourelle Selouane",
        road: "N2",
        city: "Selouane",
        speedLimit: 80,
        radarKind: "tourelle",
        bidirectional: true,
        source: "lufop",
      },
    ];

    const merged = mergeAndTagRadars(osmRadars, lufopRadars);
    expect(merged.some((r) => r.id === "osm-1")).toBe(true);
    expect(merged.some((r) => r.id === "lufop-dup")).toBe(false);
    const lufopKept = merged.find((r) => r.id === "lufop-distinct");
    expect(lufopKept?.verificationStatus).toBe("lufop_verified");
    expect(lufopKept?.source).toBe("lufop");
  });

  it("fetches and normalizes Lufop Morocco JSON payload while ignoring out-of-bounds coordinates", async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify([
          {
            id: 7001,
            latitude: 33.9716,
            longitude: -6.8498,
            vitesse: 80,
            nom: "Radar Tourelle Hay Riad",
            route: "A1",
            ville: "Rabat",
            type: "tourelle",
          },
          {
            id: 9999,
            latitude: 48.8566,
            longitude: 2.3522,
            nom: "Paris Out of Bounds",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const result = await fetchLufopMoroccoRadars("dummy-lufop-key", 5000);
    expect(result).toHaveLength(1);
    expect(result?.[0]).toMatchObject({
      id: "lufop-7001",
      speedLimit: 80,
      radarKind: "tourelle",
      bidirectional: true,
      verificationStatus: "lufop_verified",
      source: "lufop",
    });
  });
});

describe("Phase 2: Empirical Ambush Heatmap Telemetry Blending", () => {
  it("upgrades matching baseline hotspots to historical_telemetry and discovers emergent clusters", () => {
    const baselineZones: AmbushZone[] = [
      {
        id: "base-selouane",
        nameFr: "Sortie Selouane",
        nameDar: "خرجة سلوان",
        roadName: "N2",
        city: "Selouane",
        lat: 35.07,
        lng: -2.94,
        radiusMeters: 400,
        typicalType: "mobile_radar",
        probabilities: { all: 55, morning: 60, afternoon: 50, night: 20 },
        peakWindow: "09:00–13:00",
        descriptionFr: "Sortie N2",
        descriptionDar: "خرجة N2",
      },
    ];

    // Morning UTC+1 -> 09:00 UTC is 10:00 Morocco local time (morning window)
    const tMorning = Date.UTC(2026, 5, 10, 9, 0, 0);
    const reports: LiveReport[] = [
      // 3 real reports within ~300m of base-selouane
      {
        id: "r1",
        type: "mobile_radar",
        lat: 35.0705,
        lng: -2.9404,
        locationLabel: "Selouane N2",
        note: "Radar",
        source: "web",
        createdAt: tMorning,
        expiresAt: tMorning + 2_700_000,
        confirmations: 2,
        goneVotes: 0,
        isDemo: false,
      },
      {
        id: "r2",
        type: "mobile_radar",
        lat: 35.071,
        lng: -2.9398,
        locationLabel: "Selouane N2",
        note: "Radar",
        source: "telegram",
        createdAt: tMorning + 3_600_000,
        expiresAt: tMorning + 6_300_000,
        confirmations: 1,
        goneVotes: 0,
        isDemo: false,
      },
      // Demo item MUST be ignored in empirical telemetry
      {
        id: "demo-ignored",
        type: "mobile_radar",
        lat: 35.5,
        lng: -3.5,
        locationLabel: "Demo Spot",
        note: "Demo",
        source: "web",
        createdAt: tMorning,
        expiresAt: tMorning + 2_700_000,
        confirmations: 1,
        goneVotes: 0,
        isDemo: true,
      },
      // 2 real checkpoint reports in an unmapped corridor -> emergent zone
      {
        id: "r3",
        type: "checkpoint",
        lat: 35.184,
        lng: -3.508,
        locationLabel: "Tazaghine N16",
        note: "Barrage",
        source: "telegram",
        createdAt: tMorning,
        expiresAt: tMorning + 2_700_000,
        confirmations: 1,
        goneVotes: 0,
        isDemo: false,
      },
      {
        id: "r4",
        type: "checkpoint",
        lat: 35.1845,
        lng: -3.5075,
        locationLabel: "Tazaghine N16",
        note: "Barrage",
        source: "web",
        createdAt: tMorning + 1_800_000,
        expiresAt: tMorning + 4_500_000,
        confirmations: 1,
        goneVotes: 0,
        isDemo: false,
      },
    ];

    const result = buildEmpiricalAmbushZones(reports, baselineZones);
    const upgraded = result.find((z) => z.id === "base-selouane");
    const emergent = result.find((z) => z.id.startsWith("telemetry-"));
    const demoSpot = result.find((z) => z.city === "Demo Spot");

    expect(upgraded?.dataOrigin).toBe("historical_telemetry");
    expect(upgraded?.sampleCount).toBe(2);
    expect(upgraded?.peakWindow).toBe("07:00–12:00");

    expect(emergent).toBeDefined();
    expect(emergent?.dataOrigin).toBe("historical_telemetry");
    expect(emergent?.typicalType).toBe("checkpoint");
    expect(emergent?.sampleCount).toBe(2);

    expect(demoSpot).toBeUndefined();
  });
});

describe("API Route Validation Guards", () => {
  it("rejects oversized or empty /api/parse-report payloads and invalid route/weather coordinates with HTTP 400", async () => {
    const emptyRes = await postParseReportApi(
      new Request("http://localhost/api/parse-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "   " }),
      }),
    );
    expect(emptyRes.status).toBe(400);

    const tooLongRes = await postParseReportApi(
      new Request("http://localhost/api/parse-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "a".repeat(1005) }),
      }),
    );
    expect(tooLongRes.status).toBe(400);

    const badRouteRes = await getRouteApi(
      new Request(
        "http://localhost/api/route?fromLat=999&fromLng=-2.9&toLat=35&toLng=-3",
      ),
    );
    expect(badRouteRes.status).toBe(400);

    const badWeatherRes = await getWeatherApi(
      new Request("http://localhost/api/weather?points=invalid"),
    );
    expect(badWeatherRes.status).toBe(400);
  });
});
