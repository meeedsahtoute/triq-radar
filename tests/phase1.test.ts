import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { evaluateCoPilotStep } from "@/lib/copilot";
import {
  adjustSpeedLimitForVehicle,
  calculateMoroccoOverspeedPenalty,
} from "@/lib/moroccoFines";
import { estimateRouteAdmTolls } from "@/lib/moroccoTolls";
import {
  MAX_VOICE_AUDIO_BYTES,
  normalizeAudioMimeType,
  parseVoiceAndGeocodeReport,
} from "@/lib/reportParserService";
import { handleTelegramUpdate } from "@/lib/telegram";
import type { CoPilotHazard } from "@/types/triq";

describe("Morocco Code 52-05 Fines & Vehicle Class Limits", () => {
  it("adjusts speed limits for heavy trucks while keeping car/moto limits", () => {
    expect(adjustSpeedLimitForVehicle(120, "car")).toBe(120);
    expect(adjustSpeedLimitForVehicle(120, "moto")).toBe(120);
    expect(adjustSpeedLimitForVehicle(120, "truck")).toBe(90);
    expect(adjustSpeedLimitForVehicle(100, "truck")).toBe(80);
    expect(adjustSpeedLimitForVehicle(60, "truck")).toBe(60);
  });

  it("calculates exact Code 52-05 overspeed fine brackets and point losses", () => {
    expect(calculateMoroccoOverspeedPenalty(80, 80)).toBeNull();
    expect(calculateMoroccoOverspeedPenalty(75, 80)).toBeNull();

    const minor = calculateMoroccoOverspeedPenalty(95, 80);
    expect(minor?.tier).toBe("minor");
    expect(minor?.fineMinDh).toBe(150);
    expect(minor?.fineMaxDh).toBe(300);
    expect(minor?.pointsLost).toBe(0);

    const moderate = calculateMoroccoOverspeedPenalty(105, 80);
    expect(moderate?.tier).toBe("moderate");
    expect(moderate?.fineMinDh).toBe(300);
    expect(moderate?.fineMaxDh).toBe(500);
    expect(moderate?.pointsLost).toBe(2);

    const major = calculateMoroccoOverspeedPenalty(115, 80);
    expect(major?.tier).toBe("major");
    expect(major?.fineMinDh).toBe(400);
    expect(major?.fineMaxDh).toBe(700);
    expect(major?.pointsLost).toBe(4);

    const delit = calculateMoroccoOverspeedPenalty(132, 80);
    expect(delit?.tier).toBe("delit");
    expect(delit?.fineMinDh).toBe(4000);
    expect(delit?.fineMaxDh).toBe(8000);
    expect(delit?.pointsLost).toBe(6);
    expect(delit?.licenseSuspension).toBe(true);
  });
});

describe("ADM Autoroute Toll Estimator", () => {
  it("detects A1 Casablanca-Rabat tolls and avoids false hits on N16 coastal roads", () => {
    const a1Polyline = [
      { lat: 33.58, lng: -7.58 },
      { lat: 33.635, lng: -7.42 },
      { lat: 33.765, lng: -7.17 },
      { lat: 33.91, lng: -6.92 },
      { lat: 34.01, lng: -6.84 },
    ];
    const carToll = estimateRouteAdmTolls(a1Polyline, "car");
    expect(carToll).not.toBeNull();
    expect(carToll?.totalClass1Dh).toBe(25);
    expect(carToll?.selectedClassDh).toBe(25);
    expect(carToll?.selectedClassLabel).toBe("Cl.1");

    const truckToll = estimateRouteAdmTolls(a1Polyline, "truck");
    expect(truckToll?.selectedClassDh).toBe(52);
    expect(truckToll?.selectedClassLabel).toBe("Cl.3");

    const n16Polyline = [
      { lat: 35.168, lng: -2.933 },
      { lat: 35.211, lng: -3.261 },
      { lat: 35.194, lng: -3.51 },
      { lat: 35.251, lng: -3.937 },
    ];
    expect(estimateRouteAdmTolls(n16Polyline, "car")).toBeNull();
  });
});

describe("CoPilot Directional Filter & Truck Speed Adaptation", () => {
  it("skips opposite-facing one-way fixed cameras while alerting on bidirectional tourelle cameras", () => {
    // Driver moving North (heading 0 deg) approaching hazard 350m ahead North
    const driverPos = { lat: 35.0, lng: -3.0 };
    const hazardPos = { lat: 35.0031, lng: -3.0 };

    const oneWayOpposite: CoPilotHazard = {
      id: "fixed-oneway-south",
      kind: "fixed_radar",
      radarKind: "standard",
      bidirectional: false,
      bearingDeg: 180, // Facing Southbound traffic, driver going Northbound (180° delta)
      label: "One-way Southbound",
      lat: hazardPos.lat,
      lng: hazardPos.lng,
      speedLimit: 120,
    };

    const tourelleBidirectional: CoPilotHazard = {
      id: "fixed-tourelle-bidir",
      kind: "fixed_radar",
      radarKind: "tourelle",
      bidirectional: true,
      bearingDeg: 180,
      label: "Tourelle Bidirectionnelle",
      lat: hazardPos.lat,
      lng: hazardPos.lng,
      speedLimit: 120,
    };

    const stepOppositeOnly = evaluateCoPilotStep({
      position: driverPos,
      headingDeg: 0,
      speedKmh: 95,
      vehicleClass: "truck",
      hazards: [oneWayOpposite],
      prevDistancesMeters: {},
      cooldowns: {},
      nowMs: 1_700_000_000_000,
    });
    expect(stepOppositeOnly.triggeredAlert).toBeNull();

    const stepBidirectional = evaluateCoPilotStep({
      position: driverPos,
      headingDeg: 0,
      speedKmh: 95,
      vehicleClass: "truck", // 120 km/h becomes 90 km/h cap for trucks -> 95 km/h overspeeds!
      hazards: [tourelleBidirectional],
      prevDistancesMeters: {},
      cooldowns: {},
      nowMs: 1_700_000_000_000,
    });
    expect(stepBidirectional.triggeredAlert?.hazard.id).toBe(
      "fixed-tourelle-bidir",
    );
    expect(stepBidirectional.triggeredAlert?.hazard.speedLimit).toBe(90);
    expect(stepBidirectional.triggeredAlert?.isOverspeed).toBe(true);
  });
});

describe("Gemini Audio Voice Parser & Telegram Voice Handler", () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };
  let tempDir = "";

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env = { ...originalEnv };
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
      tempDir = "";
    }
    vi.restoreAllMocks();
  });

  it("normalizes audio MIME codecs and validates size limits", async () => {
    expect(normalizeAudioMimeType("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(normalizeAudioMimeType("audio/oga")).toBe("audio/ogg");
    expect(normalizeAudioMimeType("image/png")).toBeNull();

    const bigBase64 = Buffer.alloc(MAX_VOICE_AUDIO_BYTES + 64).toString(
      "base64",
    );
    await expect(
      parseVoiceAndGeocodeReport({
        audioBase64: bigBase64,
        mimeType: "audio/webm",
      }),
    ).rejects.toThrow("INVALID_AUDIO_SIZE");
  });

  it("transcribes and publishes a Telegram voice note alert end-to-end", async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "triq-voice-test-"));
    process.env.TRIQ_DATA_DIR = tempDir;
    delete process.env.SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.TELEGRAM_BOT_TOKEN = "test-bot-token";

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/getFile")) {
        return new Response(
          JSON.stringify({
            ok: true,
            result: { file_path: "voice/sample_note.ogg" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/file/bot")) {
        return new Response(Buffer.from("OggS_fake_audio_bytes"), {
          status: 200,
          headers: { "Content-Type": "audio/ogg" },
        });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        type: "tourelle",
                        locationQuery: "Selouane",
                        corridorEndpoints: null,
                        roadName: "N2",
                        speedLimit: 60,
                        note: "Radar tourelle à l'entrée de Selouane",
                        transcript: "kayn radar tourelle f dakhla d selouane",
                        confidence: 0.93,
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const result = await handleTelegramUpdate(
      {
        update_id: 500,
        message: {
          message_id: 501,
          chat: { id: 888, type: "private" },
          voice: {
            file_id: "voice-file-123",
            duration: 6,
            mime_type: "audio/ogg",
            file_size: 4096,
          },
        },
      },
      { skipOutboundTelegramApi: true },
    );

    expect(result.action).toBe("voice_report_created");
    expect(result.report?.type).toBe("tourelle");
    expect(result.report?.source).toBe("telegram");
    expect(result.report?.locationLabel).toBe("Selouane");
    expect(result.replyText).toContain(
      "kayn radar tourelle f dakhla d selouane",
    );
  });
});
