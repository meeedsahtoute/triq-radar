"use client";

import { useState } from "react";
import { Loader2, MapPin, Send, X } from "lucide-react";
import { ReportTypeIcon } from "@/components/ReportTypeIcon";
import type { Translations } from "@/lib/i18n";
import { isRadarEnforcementType, LIVE_REPORT_TYPES } from "@/lib/reportTypes";
import type { Language, LatLng, LiveReportType } from "@/types/triq";

interface ReportComposerModalProps {
  open: boolean;
  coords: LatLng | null;
  onClose: () => void;
  onSubmit: (payload: {
    type: LiveReportType;
    lat: number;
    lng: number;
    locationLabel: string;
    speedLimit?: number;
    note: string;
  }) => Promise<void>;
  t: Translations;
  language?: Language;
}

const SPEED_OPTIONS = [60, 80, 100, 120] as const;

export function ReportComposerModal({
  open,
  coords,
  onClose,
  onSubmit,
  t,
  language = "fr",
}: ReportComposerModalProps) {
  const [type, setType] = useState<LiveReportType>("mobile_radar");
  const [locationLabel, setLocationLabel] = useState("");
  const [speedLimit, setSpeedLimit] = useState<number | undefined>(undefined);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!open || !coords) return null;

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await onSubmit({
        type,
        lat: coords!.lat,
        lng: coords!.lng,
        locationLabel:
          locationLabel.trim() ||
          `${coords!.lat.toFixed(4)}, ${coords!.lng.toFixed(4)}`,
        speedLimit,
        note: note.trim() || t.alertTypes[type],
      });
      setLocationLabel("");
      setSpeedLimit(undefined);
      setNote("");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center">
      <div
        dir={language === "dar" ? "rtl" : "ltr"}
        role="dialog"
        aria-modal="true"
        aria-label={t.reportModalTitle}
        className="w-full max-w-md overflow-y-auto rounded-[20px] border border-white/[0.12] bg-elevated p-4 shadow-[0_24px_64px_rgba(0,0,0,0.6)] sm:max-h-[90dvh] sm:p-5"
      >
        <div className="flex items-center justify-between border-b border-white/[0.06] pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-accent-ink">
              <MapPin className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <h2 className="text-[15px] font-semibold tracking-tight text-ink">
              {t.reportModalTitle}
            </h2>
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

        <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {LIVE_REPORT_TYPES.map((kind) => {
              const selected = type === kind;
              const isDanger = isRadarEnforcementType(kind);
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setType(kind)}
                  className={`triq-focus flex min-h-11 items-center gap-2 rounded-xl border px-2.5 py-2 text-start text-[11px] font-medium transition ${
                    selected
                      ? isDanger
                        ? "border-red-500/45 bg-red-500/15 text-red-200"
                        : "border-amber-500/45 bg-amber-500/15 text-amber-200"
                      : "border-white/[0.08] bg-white/[0.03] text-ink-secondary hover:border-white/20 hover:bg-white/[0.06]"
                  }`}
                >
                  <span
                    className={`shrink-0 ${
                      selected
                        ? isDanger
                          ? "text-red-400"
                          : "text-amber-400"
                        : "text-ink-secondary"
                    }`}
                  >
                    <ReportTypeIcon type={kind} className="h-3.5 w-3.5" />
                  </span>
                  <span className="line-clamp-2 leading-tight">
                    {t.alertTypes[kind]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-ink-secondary">
              <label htmlFor="report-location-label">
                {t.reportLocationLabel}
              </label>
              <span
                dir="ltr"
                className="font-mono tabular-nums text-[10px] text-ink-muted"
              >
                {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
              </span>
            </div>
            <input
              id="report-location-label"
              type="text"
              value={locationLabel}
              onChange={(e) => setLocationLabel(e.target.value)}
              placeholder="Selouane, N16, Rocade..."
              className="triq-field w-full rounded-xl px-3 py-2.5 text-[13px] text-ink placeholder:text-ink-muted"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11px] text-ink-secondary">
              {t.reportSpeedLimitLabel}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SPEED_OPTIONS.map((limit) => {
                const active = speedLimit === limit;
                return (
                  <button
                    key={limit}
                    type="button"
                    dir="ltr"
                    onClick={() => setSpeedLimit(active ? undefined : limit)}
                    className={`triq-focus tabular-nums inline-flex min-h-8 items-center rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                      active
                        ? "border-accent/45 bg-accent-soft text-accent-ink"
                        : "border-white/[0.08] bg-white/[0.03] text-ink-secondary hover:border-white/20 hover:text-ink"
                    }`}
                  >
                    {limit} km/h
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="report-note-input"
              className="block text-[11px] text-ink-secondary"
            >
              {t.reportNoteLabel}
            </label>
            <textarea
              id="report-note-input"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t.reportNotePlaceholder}
              className="triq-field w-full resize-none rounded-xl px-3 py-2.5 text-[13px] text-ink placeholder:text-ink-muted"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="triq-btn-secondary triq-focus min-h-10 flex-1 rounded-xl px-3 py-2.5 text-[12px] font-medium"
            >
              {t.cancelBtn}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="triq-btn-primary triq-focus flex min-h-10 flex-[2] items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-[12px] font-semibold disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
              ) : (
                <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              <span>{t.publishReportBtn}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
