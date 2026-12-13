"use client";

import { Info, ShieldAlert, X } from "lucide-react";
import type { Translations } from "@/lib/i18n";
import type { Language } from "@/types/triq";

interface InfoModalProps {
  open: boolean;
  onClose: () => void;
  t: Translations;
  language: Language;
  fixedRadarStatus: string;
  fixedRadarCount: number;
}

export function InfoModal({
  open,
  onClose,
  t,
  language,
  fixedRadarStatus,
  fixedRadarCount,
}: InfoModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.infoTitle}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0E131F]/95 p-6 shadow-2xl text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300">
              <Info className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-white">
                {t.infoTitle}
              </h2>
              <p className="text-xs text-slate-400">{t.tagline}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm leading-relaxed text-slate-300">
          <div className="rounded-xl border border-amber-400/20 bg-amber-500/10 p-3.5">
            <div className="flex items-center gap-2 font-medium text-amber-300 mb-1">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{t.disclaimerHeading}</span>
            </div>
            <p className="text-xs text-slate-200/90 leading-relaxed">
              {t.disclaimerBody}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2 text-xs">
            <p className="text-slate-200 font-medium">{t.architectureNote}</p>
            <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px] text-slate-400">
              <span className="rounded-md bg-white/5 px-2 py-1 border border-white/10">
                Radars: {fixedRadarCount}
              </span>
              <span className="rounded-md bg-white/5 px-2 py-1 border border-white/10">
                Feed: {fixedRadarStatus}
              </span>
              <span className="rounded-md bg-white/5 px-2 py-1 border border-white/10">
                Buffer: 200m X-Ray
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500 shadow-[0_0_10px_#ef4444]" />
              <span>{t.alertTypes.mobile_radar}</span>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400 shadow-[0_0_10px_#f59e0b]" />
              <span>{t.alertTypes.checkpoint}</span>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2">
              <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
              <span>{t.alertTypes.traffic}</span>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-400" />
              <span>{t.layerFixed}</span>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 text-center pt-1">
            {language === "dar"
              ? "سوق بأمان واحترم قانون السير • TriqRadar Morocco"
              : "Conduisez prudemment et respectez le Code de la Route • TriqRadar Maroc"}
          </p>
        </div>
      </div>
    </div>
  );
}
