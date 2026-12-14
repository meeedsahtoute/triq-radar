"use client";

import {
  Camera,
  Database,
  ExternalLink,
  Flame,
  Radar,
  ShieldCheck,
  X,
} from "lucide-react";
import type { Translations } from "@/lib/i18n";
import { NARSA_PORTAL_URL } from "@/lib/moroccoFines";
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
    <div className="fixed inset-0 z-[1050] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div
        dir={language === "dar" ? "rtl" : "ltr"}
        className="w-full max-w-lg rounded-2xl border border-white/12 bg-[#111114] p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/[0.06] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-zinc-900 text-blue-400">
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold text-zinc-100">
                {t.infoTitle}
              </h2>
              <p className="text-[11px] text-zinc-500">{t.tagline}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancelBtn}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="mt-4 space-y-3.5 text-[12px] leading-relaxed text-zinc-300">
          <div className="rounded-xl border border-white/[0.07] bg-zinc-900/60 p-3.5">
            <div className="mb-1 text-[12px] font-semibold text-zinc-100">
              {t.disclaimerHeading}
            </div>
            <p className="text-zinc-400">{t.disclaimerBody}</p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-zinc-900/50 p-2.5">
              <Camera
                className="h-4 w-4 shrink-0 text-zinc-300"
                strokeWidth={1.75}
              />
              <div>
                <div className="text-[11px] font-medium text-zinc-100">
                  {t.layerFixed}
                </div>
                <div className="tabular-nums text-[10px] text-zinc-500">
                  {fixedRadarCount} pts
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-zinc-900/50 p-2.5">
              <Radar
                className="h-4 w-4 shrink-0 text-red-400"
                strokeWidth={1.75}
              />
              <div>
                <div className="text-[11px] font-medium text-zinc-100">
                  {t.layerLive}
                </div>
                <div className="text-[10px] text-zinc-500">TTL 45 min</div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-zinc-900/50 p-2.5">
              <Flame
                className="h-4 w-4 shrink-0 text-amber-400"
                strokeWidth={1.75}
              />
              <div>
                <div className="text-[11px] font-medium text-zinc-100">
                  {t.layerAmbush}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {t.ambushEstimationTag}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-zinc-950/70 p-3 text-[11px] text-zinc-400">
            <Database
              className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500"
              strokeWidth={1.75}
            />
            <div>
              <div className="font-medium text-zinc-300">
                {(fixedRadarStatus.includes("osm") ||
                  fixedRadarStatus.includes("overpass")) &&
                fixedRadarStatus.includes("lufop")
                  ? `${t.fixedRadarSourceOsm} · ${t.fixedRadarSourceLufop}`
                  : fixedRadarStatus.includes("osm") ||
                      fixedRadarStatus.includes("overpass")
                    ? t.fixedRadarSourceOsm
                    : fixedRadarStatus.includes("lufop")
                      ? t.fixedRadarSourceLufop
                      : t.fixedRadarSourceCurated}
              </div>
              <p className="mt-1">{t.architectureNote}</p>
            </div>
          </div>

          <a
            href={NARSA_PORTAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-900/80 px-3.5 py-2.5 text-[12px] font-medium text-zinc-200 transition hover:border-blue-500/40 hover:bg-zinc-900"
          >
            <span>
              {t.narsaPortalLink} · {t.fineEstimateLabel}
            </span>
            <ExternalLink
              className="h-3.5 w-3.5 text-blue-400"
              strokeWidth={1.75}
            />
          </a>
        </div>
      </div>
    </div>
  );
}
