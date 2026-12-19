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
        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
          <Sparkles className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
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
            className="triq-field w-full resize-none rounded-xl px-3 py-2.5 pe-12 pb-6 text-[13px] text-ink placeholder:text-ink-muted"
          />
          <span
            dir="ltr"
            className="pointer-events-none absolute bottom-2.5 end-3 font-mono tabular-nums text-[10px] text-ink-muted"
          >
            {text.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {recorderSupported && onParseVoice && (
            <button
              type="button"
              disabled={parsingVoice}
              onClick={toggleVoiceRecording}
              aria-label={recording ? t.voiceRecordStop : t.voiceRecordStart}
              title={recording ? t.voiceRecordStop : t.voiceRecordStart}
              className={`triq-focus flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-[12px] font-medium transition disabled:opacity-50 ${
                recording
                  ? "border-red-500/50 bg-red-500/15 text-red-300"
                  : "triq-btn-secondary"
              }`}
            >
              {parsingVoice ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-accent-ink"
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
            className="triq-btn-secondary triq-focus flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-[12px] font-medium disabled:cursor-not-allowed disabled:opacity-45"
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
        <div className="triq-card space-y-3 p-3.5">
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
                <span className="tabular-nums rounded border border-white/10 bg-elevated px-1.5 py-0.5 text-[10px] text-ink-secondary">
                  {t.darijaConfidence}: {confidencePct}%
                </span>
                <span className="rounded border border-white/10 bg-elevated px-1.5 py-0.5 text-[10px] text-ink-secondary">
                  {darijaPreview.usedAi ? "Gemini AI" : "Parser"}
                </span>
              </div>

              {darijaPreview.parsed.transcript && (
                <div className="rounded-lg border border-white/[0.06] bg-elevated px-2.5 py-1.5 text-[11px] text-ink-secondary">
                  <span className="text-ink-muted">
                    {t.voiceTranscriptLabel}:{" "}
                  </span>
                  <span>&ldquo;{darijaPreview.parsed.transcript}&rdquo;</span>
                </div>
              )}

              <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
                <MapPin
                  className="h-3.5 w-3.5 shrink-0 text-accent-ink"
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
              className="rounded-md p-1 text-ink-muted transition hover:bg-white/[0.05] hover:text-ink"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={publishingPreview}
              onClick={handleConfirmPreview}
              className="triq-btn-primary triq-focus flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-semibold disabled:opacity-50"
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
              className="triq-btn-secondary triq-focus min-h-9 rounded-xl px-3 py-2 text-[12px] font-medium"
            >
              {t.darijaCancelBtn}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
