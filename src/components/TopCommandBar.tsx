"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  CheckCircle2,
  Clock,
  Flame,
  Info,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Navigation,
  Radio,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import type { Translations } from "@/lib/i18n";
import type {
  DataMode,
  GeocodedPlace,
  Language,
  ParsedDarijaReport,
  TimeOfDayFilter,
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

interface TopCommandBarProps {
  t: Translations;
  language: Language;
  onToggleLanguage: () => void;
  showFixed: boolean;
  onToggleFixed: () => void;
  showLive: boolean;
  onToggleLive: () => void;
  showAmbush: boolean;
  onToggleAmbush: () => void;
  timeFilter: TimeOfDayFilter;
  onChangeTimeFilter: (filter: TimeOfDayFilter) => void;
  dataMode: DataMode;
  onToggleDataMode: () => void;
  onResetDemo: () => void;
  onOpenInfo: () => void;
  onParseDarija: (text: string) => Promise<void>;
  parsingDarija: boolean;
  darijaPreview: DarijaPreviewState | null;
  onConfirmDarijaPreview: () => Promise<void>;
  onDismissDarijaPreview: () => void;
  coPilotActive: boolean;
  onToggleCoPilot: () => void;
}

export function TopCommandBar({
  t,
  language,
  onToggleLanguage,
  showFixed,
  onToggleFixed,
  showLive,
  onToggleLive,
  showAmbush,
  onToggleAmbush,
  timeFilter,
  onChangeTimeFilter,
  dataMode,
  onToggleDataMode,
  onResetDemo,
  onOpenInfo,
  onParseDarija,
  parsingDarija,
  darijaPreview,
  onConfirmDarijaPreview,
  onDismissDarijaPreview,
  coPilotActive,
  onToggleCoPilot,
}: TopCommandBarProps) {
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

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-[900] p-2.5 sm:p-3.5">
      <div className="pointer-events-auto mx-auto flex max-w-[1600px] flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0B0E16]/85 px-3 py-2 backdrop-blur-xl shadow-2xl">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/25 to-emerald-500/20 border border-cyan-400/35 text-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.18)]">
              <Radio className="h-4.5 w-4.5" />
              <span className="absolute -right-1 -top-1 rounded bg-red-500 px-1 py-px font-mono text-[8px] font-bold tracking-wider text-white">
                MA
              </span>
            </div>
            <div className="hidden sm:block leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold tracking-tight text-white">
                  {t.appName}
                </span>
                <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-emerald-300">
                  LIVE
                </span>
              </div>
              <p className="text-[10px] text-slate-400">{t.tagline}</p>
            </div>
          </div>

          {/* Darija / French Quick Report Command Bar */}
          <form
            onSubmit={handleSubmit}
            className="order-3 lg:order-2 flex w-full lg:w-auto lg:flex-1 lg:max-w-xs xl:max-w-lg items-center gap-1.5 rounded-xl border border-white/10 bg-black/45 px-2.5 py-1.5 focus-within:border-cyan-400/50 transition"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t.darijaBarPlaceholder}
              className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
            {speechSupported && (
              <button
                type="button"
                onClick={toggleVoice}
                title={listening ? t.darijaListening : "Voice report"}
                className={`rounded-lg p-1.5 transition ${
                  listening
                    ? "bg-red-500/25 text-red-300 animate-pulse"
                    : "text-slate-400 hover:bg-white/10 hover:text-white"
                }`}
              >
                {listening ? (
                  <MicOff className="h-3.5 w-3.5" />
                ) : (
                  <Mic className="h-3.5 w-3.5" />
                )}
              </button>
            )}
            <button
              type="submit"
              disabled={!text.trim() || parsingDarija}
              className="flex shrink-0 items-center gap-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/35 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 disabled:opacity-40 transition"
            >
              {parsingDarija ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Send className="h-3 w-3" />
              )}
              <span>{t.darijaBarButton}</span>
            </button>
          </form>

          {/* Controls & Layer Toggles */}
          <div className="order-2 lg:order-3 flex flex-wrap items-center gap-1.5">
            {/* Layer toggles */}
            <button
              type="button"
              onClick={onToggleFixed}
              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                showFixed
                  ? "border-indigo-400/45 bg-indigo-500/20 text-indigo-200"
                  : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-indigo-400" />
              <span className="hidden sm:inline">{t.layerFixed}</span>
            </button>

            <button
              type="button"
              onClick={onToggleLive}
              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                showLive
                  ? "border-red-400/45 bg-red-500/20 text-red-200"
                  : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-red-500" />
              <span className="hidden sm:inline">{t.layerLive}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAmbush}
              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                showAmbush
                  ? "border-amber-400/45 bg-amber-500/20 text-amber-200"
                  : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200"
              }`}
            >
              <Flame className="h-3 w-3 text-amber-400" />
              <span className="hidden sm:inline">{t.layerAmbush}</span>
            </button>

            {/* Time of Day selector when Ambush layer or always visible compact */}
            <div className="hidden md:flex items-center gap-1 rounded-lg border border-white/10 bg-black/35 px-1.5 py-0.5">
              <Clock className="h-3 w-3 text-amber-400/80" />
              <select
                value={timeFilter}
                onChange={(e) =>
                  onChangeTimeFilter(e.target.value as TimeOfDayFilter)
                }
                aria-label="Time of Day Filter"
                className="bg-transparent text-[11px] text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="all" className="bg-[#0B0E16]">
                  {t.timeFilters.all}
                </option>
                <option value="morning" className="bg-[#0B0E16]">
                  {t.timeFilters.morning}
                </option>
                <option value="afternoon" className="bg-[#0B0E16]">
                  {t.timeFilters.afternoon}
                </option>
                <option value="night" className="bg-[#0B0E16]">
                  {t.timeFilters.night}
                </option>
              </select>
            </div>

            {/* Demo vs Live Mode */}
            <div className="flex items-center rounded-lg border border-white/10 bg-black/35 p-0.5">
              <button
                type="button"
                onClick={onToggleDataMode}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  dataMode === "demo"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-cyan-500/20 text-cyan-300"
                }`}
              >
                {dataMode === "demo" ? t.demoModeLabel : t.liveOnlyLabel}
              </button>
              {dataMode === "demo" && (
                <button
                  type="button"
                  onClick={onResetDemo}
                  title={t.resetDemoBtn}
                  className="rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white transition"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Co-Pilot Audio Toggle */}
            <button
              type="button"
              onClick={onToggleCoPilot}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                coPilotActive
                  ? "border-cyan-400 bg-cyan-500/25 text-white shadow-[0_0_16px_rgba(34,211,238,0.3)]"
                  : "border-cyan-400/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200"
              }`}
            >
              <Navigation className="h-3 w-3" />
              <span>{t.copilotButton}</span>
            </button>

            {/* Language Switcher */}
            <button
              type="button"
              onClick={onToggleLanguage}
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-100 transition"
            >
              <Languages className="h-3.5 w-3.5 text-cyan-300" />
              <span>{language === "dar" ? "دارجة" : "FR"}</span>
            </button>

            {/* Info / Legal */}
            <button
              type="button"
              onClick={onOpenInfo}
              title={t.infoTitle}
              aria-label={t.infoTitle}
              className="rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/10 p-1.5 text-slate-300 transition"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Mobile Time-of-Day Filter Bar when Ambush active */}
        {showAmbush && (
          <div className="flex md:hidden items-center gap-1 overflow-x-auto rounded-xl border border-amber-400/20 bg-[#0B0E16]/85 px-2.5 py-1.5 backdrop-blur-md">
            <Flame className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            {(["all", "morning", "afternoon", "night"] as TimeOfDayFilter[]).map(
              (slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => onChangeTimeFilter(slot)}
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                    timeFilter === slot
                      ? "bg-amber-500/25 text-amber-200 border border-amber-400/40"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {t.timeFilters[slot]}
                </button>
              ),
            )}
          </div>
        )}

        {/* Darija Quick-Report 1-Click Confirm Preview */}
        {darijaPreview && (
          <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-400/35 bg-[#0D1424]/95 px-4 py-2.5 backdrop-blur-xl shadow-2xl">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
              <div className="text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-white">
                    {t.darijaPreviewTitle}
                  </span>
                  <span className="rounded-md bg-red-500/20 border border-red-400/40 px-2 py-0.5 font-medium text-red-200">
                    {t.alertTypes[darijaPreview.parsed.type]}
                  </span>
                  {darijaPreview.parsed.speedLimit && (
                    <span className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[11px] text-amber-300">
                      {darijaPreview.parsed.speedLimit} km/h
                    </span>
                  )}
                  <span className="font-mono text-[10px] text-cyan-300">
                    {t.darijaConfidence}:{" "}
                    {Math.round(darijaPreview.parsed.confidence * 100)}%
                    {darijaPreview.usedAi ? " • Gemini" : " • Darija Engine"}
                  </span>
                </div>
                <p className="mt-1 text-slate-300">
                  <span className="font-semibold text-emerald-300">
                    {darijaPreview.place
                      ? darijaPreview.place.displayName
                      : darijaPreview.parsed.locationQuery ||
                        "Position non géocodée"}
                  </span>{" "}
                  — <span className="text-slate-400">{darijaPreview.parsed.note}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDismissDarijaPreview}
                className="flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/10"
              >
                <X className="h-3 w-3" />
                {t.darijaCancelBtn}
              </button>
              <button
                type="button"
                disabled={!darijaPreview.place || publishingPreview}
                onClick={handleConfirmPreview}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 px-3 py-1.5 text-[11px] font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {publishingPreview ? "..." : t.darijaPublishBtn}
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
