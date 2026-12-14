import { NextResponse } from "next/server";
import {
  MAX_VOICE_AUDIO_BYTES,
  normalizeAudioMimeType,
  parseVoiceAndGeocodeReport,
} from "@/lib/reportParserService";

export const maxDuration = 30;

interface JsonVoiceBody {
  audioBase64?: unknown;
  mimeType?: unknown;
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const contentType = request.headers.get("content-type") ?? "";
    let audioBase64 = "";
    let mimeType = "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const audioEntry = formData.get("audio");
      if (!(audioEntry instanceof Blob)) {
        return NextResponse.json(
          { error: "Missing audio file in form field 'audio'" },
          { status: 400 },
        );
      }
      if (audioEntry.size <= 0 || audioEntry.size > MAX_VOICE_AUDIO_BYTES) {
        return NextResponse.json(
          { error: "Audio clip must be between 1 byte and 4MB" },
          { status: 413 },
        );
      }
      const arrayBuf = await audioEntry.arrayBuffer();
      audioBase64 = Buffer.from(arrayBuf).toString("base64");
      const formMime = formData.get("mimeType");
      mimeType =
        audioEntry.type ||
        (typeof formMime === "string" ? formMime : "audio/webm");
    } else {
      const body = (await request.json()) as JsonVoiceBody;
      if (
        typeof body.audioBase64 !== "string" ||
        typeof body.mimeType !== "string"
      ) {
        return NextResponse.json(
          { error: "audioBase64 and mimeType are required" },
          { status: 400 },
        );
      }
      audioBase64 = body.audioBase64;
      mimeType = body.mimeType;
    }

    if (!normalizeAudioMimeType(mimeType)) {
      return NextResponse.json(
        { error: "Unsupported audio mime type" },
        { status: 400 },
      );
    }

    const result = await parseVoiceAndGeocodeReport({
      audioBase64,
      mimeType,
    });
    return NextResponse.json(result);
  } catch (err) {
    const code = err instanceof Error ? err.message : "VOICE_PARSE_ERROR";
    if (code === "UNSUPPORTED_AUDIO_MIME") {
      return NextResponse.json(
        { error: "Unsupported audio mime type" },
        { status: 400 },
      );
    }
    if (code === "INVALID_AUDIO_SIZE") {
      return NextResponse.json(
        { error: "Audio exceeds 4MB limit" },
        { status: 413 },
      );
    }
    if (code === "GEMINI_UNAVAILABLE") {
      return NextResponse.json(
        { error: "Gemini API key not configured for voice transcription" },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "Unable to parse voice note" },
      { status: 502 },
    );
  }
}
