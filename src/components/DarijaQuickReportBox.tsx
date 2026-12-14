"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  CheckCircle2,
  Loader2,
  MapPin,
  Mic,
  Send,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import type { Translations } from "@/lib/i18n";
import { isRadarEnforcementType } from "@/lib/reportTypes";
import type {
  GeocodedPlace,
  Language,
  ParsedDarijaReport,
} from "@/types/triq";

export interface DarijaPreviewState {
  parsed: ParsedDarijaReport;
  place: GeocodedPlace | null;
  usedAi: boolean;
}

interface DarijaQuickReportBoxProps {
  t: Translations;
  language: Language;
  onParseDarija: (text: string) => Promise<void>;
  onParseVoice?: (audioBlob: Blob) => Promise<void>;
  parsingDarija: boolean;
  parsingVoice?: boolean;
  darijaPreview: DarijaPreviewState | null;
  onConfirmDarijaPreview: () => Promise<void>;
  onDismissDarijaPreview: () => void;
}

const MAX_RECORD_SECONDS = 30;

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function DarijaQuickReportBox({
  t,
  onParseDarija,
  onParseVoice,
  parsingDarija,
  parsingVoice = false,
  darijaPreview,
  onConfirmDarijaPreview,
  onDismissDarijaPreview,
}: DarijaQuickReportBoxProps) {
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [publishingPreview, setPublishingPreview] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const recorderSupported = useSyncExternalStore(
    () => () => {},
    () =>
      typeof window !== "undefined" &&
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined",
    () => false,
  );

  useEffect(() => {
    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function stopRecordingCleanup() {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    setRecording(false);
  }

  async function toggleVoiceRecording() {
    setVoiceError(null);

    if (recording) {
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      return;
    }

    if (!recorderSupported || !onParseVoice) {
      setVoiceError(t.voiceUnsupported);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredMime = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ].find((mime) => MediaRecorder.isTypeSupported(mime));

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        stopRecordingCleanup();
        if (blob.size > 0) {
          void onParseVoice(blob);
        }
      };

      setRecordSeconds(0);
      setRecording(true);
      recorder.start(250);

      timerIntervalRef.current = setInterval(() => {
        setRecordSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORD_SECONDS && recorder.state !== "inactive") {
            recorder.stop();
          }
          return next;
        });
      }, 1000);
    } catch {
      stopRecordingCleanup();
      setVoiceError(t.voiceUnsupported);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || parsingDarija || parsingVoice) return;
    await onParseDarija(text.trim());
  }

  async function handleConfirmPreview() {
    if (publishingPreview) return;
    setPublishingPreview(true);
    try {
      await onConfirmDarijaPreview();
      setText("");
    } finally {
      setPublishingPreview(false);
    }
  }

  const confidencePct = darijaPreview
    ? Math.round(darijaPreview.parsed.confidence * 100)
    : 0;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
          <Sparkles className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.75} />
          {t.quickReportSectionTitle}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2">
        <div className="relative">
          <textarea
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              parsingVoice
                ? t.voiceTranscribing
                : recording
                  ? t.darijaListening
                  : t.darijaBarPlaceholder
            }
            className="w-full resize-none rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-2.5 text-[13px] text-zinc-100 placeholder:text-zinc-500 transition focus:border-blue-500/60 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="flex items-center gap-2">
          {recorderSupported && onParseVoice && (
            <button
              type="button"
              disabled={parsingVoice}
              onClick={toggleVoiceRecording}
              aria-label={recording ? t.voiceRecordStop : t.voiceRecordStart}
              title={recording ? t.voiceRecordStop : t.voiceRecordStart}
              className={`flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:opacity-50 ${
                recording
                  ? "border-red-500/50 bg-red-500/15 text-red-300"
                  : "border-white/10 bg-zinc-900 text-zinc-300 hover:border-white/20 hover:text-zinc-100"
              }`}
            >
              {parsingVoice ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-blue-400"
                  strokeWidth={1.75}
                />
              ) : recording ? (
                <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.75} />
              ) : (
                <Mic className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              <span className="tabular-nums">
                {parsingVoice
                  ? t.voiceTranscribing
                  : recording
                    ? formatTimer(recordSeconds)
                    : t.voiceRecordStart}
              </span>
            </button>
          )}

          <button
            type="submit"
            disabled={!text.trim() || parsingDarija || parsingVoice}
            className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-zinc-100 px-3 text-[12px] font-medium text-zinc-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          >
            {parsingDarija ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
            ) : (
              <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
            <span>{t.darijaBarButton}</span>
          </button>
        </div>

        {voiceError && (
          <div className="text-[11px] text-amber-400">{voiceError}</div>
        )}
      </form>

      {darijaPreview && (
        <div className="space-y-2.5 rounded-xl border border-white/12 bg-zinc-900/95 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                    isRadarEnforcementType(darijaPreview.parsed.type)
                      ? "border-red-500/30 bg-red-500/15 text-red-300"
                      : "border-amber-500/30 bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {t.alertTypes[darijaPreview.parsed.type]}
                </span>
                <span className="tabular-nums rounded border border-white/10 bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                  {t.darijaConfidence}: {confidencePct}%
                </span>
                <span className="rounded border border-white/10 bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                  {darijaPreview.usedAi ? "Gemini AI" : "Parser"}
                </span>
              </div>

              {darijaPreview.parsed.transcript && (
                <div className="rounded-lg border border-white/[0.06] bg-zinc-950/80 px-2.5 py-1.5 text-[11px] text-zinc-300">
                  <span className="text-zinc-500">
                    {t.voiceTranscriptLabel}:{" "}
                  </span>
                  <span>&ldquo;{darijaPreview.parsed.transcript}&rdquo;</span>
                </div>
              )}

              <div className="flex items-center gap-1.5 text-[12px] font-medium text-zinc-100">
                <MapPin
                  className="h-3.5 w-3.5 shrink-0 text-blue-400"
                  strokeWidth={1.75}
                />
                <span className="truncate">
                  {darijaPreview.place?.shortName ??
                    darijaPreview.parsed.locationQuery}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onDismissDarijaPreview}
              aria-label={t.darijaCancelBtn}
              className="rounded-md p-1 text-zinc-500 transition hover:bg-white/5 hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={publishingPreview}
              onClick={handleConfirmPreview}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-500 px-3 py-1.5 text-[12px] font-medium text-white transition hover:bg-blue-600 disabled:opacity-50"
            >
              {publishingPreview ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              <span>{t.darijaPublishBtn}</span>
            </button>
            <button
              type="button"
              onClick={onDismissDarijaPreview}
              className="rounded-lg border border-white/10 bg-zinc-800/80 px-2.5 py-1.5 text-[12px] text-zinc-300 transition hover:bg-zinc-800 hover:text-zinc-100"
            >
              {t.darijaCancelBtn}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
