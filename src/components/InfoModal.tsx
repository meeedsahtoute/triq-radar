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
    <div className="fixed inset-0 z-[1050] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div
        dir={language === "dar" ? "rtl" : "ltr"}
        role="dialog"
        aria-modal="true"
        aria-label={t.infoTitle}
        className="triq-scroll max-h-[calc(100dvh-32px)] w-full max-w-lg overflow-y-auto rounded-[20px] border border-white/[0.12] bg-elevated p-5 shadow-[0_24px_64px_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-center justify-between border-b border-white/[0.06] pb-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-accent-ink">
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight text-ink">
                {t.infoTitle}
              </h2>
              <p className="mt-0.5 text-[11px] text-ink-muted">{t.tagline}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancelBtn}
            className="triq-focus rounded-lg p-2 text-ink-muted transition hover:bg-white/[0.06] hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-[12px] leading-relaxed text-ink-secondary">
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-4">
            <div className="mb-1.5 text-[12px] font-semibold text-ink">
              {t.disclaimerHeading}
            </div>
            <p className="text-ink-secondary">{t.disclaimerBody}</p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
              <Camera
                className="h-4 w-4 shrink-0 text-ink-secondary"
                strokeWidth={1.75}
              />
              <div>
                <div className="text-[11px] font-medium text-ink">
                  {t.layerFixed}
                </div>
                <div className="tabular-nums text-[10px] text-ink-muted">
                  {fixedRadarCount} pts
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
              <Radar
                className="h-4 w-4 shrink-0 text-red-400"
                strokeWidth={1.75}
              />
              <div>
                <div className="text-[11px] font-medium text-ink">
                  {t.layerLive}
                </div>
                <div className="text-[10px] text-ink-muted">TTL 45 min</div>
              </div>
            </div>
            <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
              <Flame
                className="h-4 w-4 shrink-0 text-amber-400"
                strokeWidth={1.75}
              />
              <div>
                <div className="text-[11px] font-medium text-ink">
                  {t.layerAmbush}
                </div>
                <div className="text-[10px] text-ink-muted">
                  {t.ambushEstimationTag}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3.5 text-[11px] text-ink-secondary">
            <Database
              className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted"
              strokeWidth={1.75}
            />
            <div>
              <div className="font-medium text-ink-secondary">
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
            className="triq-focus flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-[12px] font-medium text-ink-secondary transition hover:border-white/20 hover:bg-white/[0.06] hover:text-ink"
          >
            <span>
              {t.narsaPortalLink} · {t.fineEstimateLabel}
            </span>
            <ExternalLink
              className="h-3.5 w-3.5 text-accent-ink"
              strokeWidth={1.75}
            />
          </a>
        </div>
      </div>
    </div>
  );
}
