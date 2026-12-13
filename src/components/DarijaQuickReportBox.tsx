"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  CheckCircle2,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import type { Translations } from "@/lib/i18n";
import type {
  GeocodedPlace,
  Language,
  ParsedDarijaReport,
} from "@/types/triq";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

export interface DarijaPreviewState {
  parsed: ParsedDarijaReport;
  place: GeocodedPlace | null;
  usedAi: boolean;
}

interface DarijaQuickReportBoxProps {
  t: Translations;
  language: Language;
  onParseDarija: (text: string) => Promise<void>;
  parsingDarija: boolean;
  darijaPreview: DarijaPreviewState | null;
  onConfirmDarijaPreview: () => Promise<void>;
  onDismissDarijaPreview: () => void;
}

export function DarijaQuickReportBox({
  t,
  language,
  onParseDarija,
  parsingDarija,
  darijaPreview,
  onConfirmDarijaPreview,
  onDismissDarijaPreview,
}: DarijaQuickReportBoxProps) {
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [publishingPreview, setPublishingPreview] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const speechSupported = useSyncExternalStore(
    () => () => {},
    () =>
      typeof window !== "undefined" &&
      Boolean(
        (window as WindowWithSpeech).SpeechRecognition ||
          (window as WindowWithSpeech).webkitSpeechRecognition,
      ),
    () => false,
  );

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  function toggleVoice() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const win = window as WindowWithSpeech;
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.lang = language === "dar" ? "ar-MA" : "fr-MA";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? "";
      if (transcript.trim()) {
        setText(transcript.trim());
        void onParseDarija(transcript.trim());
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || parsingDarija) return;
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
              listening ? t.darijaListening : t.darijaBarPlaceholder
            }
            className="w-full resize-none rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-2.5 text-[13px] text-zinc-100 placeholder:text-zinc-500 transition focus:border-blue-500/60 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="flex items-center gap-2">
          {speechSupported && (
            <button
              type="button"
              onClick={toggleVoice}
              title={t.darijaListening}
              aria-label={t.darijaListening}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                listening
                  ? "border-red-500/50 bg-red-500/15 text-red-400"
                  : "border-white/10 bg-zinc-900 text-zinc-400 hover:border-white/20 hover:text-zinc-100"
              }`}
            >
              {listening ? (
                <MicOff className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Mic className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>
          )}

          <button
            type="submit"
            disabled={!text.trim() || parsingDarija}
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
      </form>

      {darijaPreview && (
        <div className="space-y-2.5 rounded-xl border border-white/12 bg-zinc-900/95 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                    darijaPreview.parsed.type === "mobile_radar"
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
