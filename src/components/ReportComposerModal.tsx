"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CarFront,
  Loader2,
  MapPin,
  Radar,
  Send,
  Shield,
  X,
} from "lucide-react";
import type { Translations } from "@/lib/i18n";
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

function AlertChoiceGlyph({ type }: { type: LiveReportType }) {
  switch (type) {
    case "mobile_radar":
      return <Radar className="h-4 w-4" strokeWidth={1.75} />;
    case "checkpoint":
      return <Shield className="h-4 w-4" strokeWidth={1.75} />;
    case "traffic":
      return <CarFront className="h-4 w-4" strokeWidth={1.75} />;
    case "hazard":
      return <AlertTriangle className="h-4 w-4" strokeWidth={1.75} />;
  }
}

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
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/65 p-3 backdrop-blur-sm sm:items-center">
      <div
        dir={language === "dar" ? "rtl" : "ltr"}
        className="w-full max-w-md rounded-2xl border border-white/12 bg-[#111114] p-4 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-blue-400" strokeWidth={1.75} />
            <h2 className="text-[14px] font-semibold text-zinc-100">
              {t.reportModalTitle}
            </h2>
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

        <form onSubmit={handleFormSubmit} className="mt-3.5 space-y-3.5">
          <div className="grid grid-cols-2 gap-2">
            {(
              ["mobile_radar", "checkpoint", "traffic", "hazard"] as const
            ).map((kind) => {
              const selected = type === kind;
              const isDanger = kind === "mobile_radar";
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setType(kind)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-start text-[12px] font-medium transition ${
                    selected
                      ? isDanger
                        ? "border-red-500/45 bg-red-500/12 text-red-200"
                        : "border-amber-500/45 bg-amber-500/12 text-amber-200"
                      : "border-white/[0.08] bg-zinc-900/70 text-zinc-300 hover:border-white/20 hover:bg-zinc-900"
                  }`}
                >
                  <span
                    className={
                      selected
                        ? isDanger
                          ? "text-red-400"
                          : "text-amber-400"
                        : "text-zinc-400"
                    }
                  >
                    <AlertChoiceGlyph type={kind} />
                  </span>
                  <span className="truncate">{t.alertTypes[kind]}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <label htmlFor="report-location-label">
                {t.reportLocationLabel}
              </label>
              <span className="font-mono tabular-nums text-[10px] text-zinc-500">
                {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
              </span>
            </div>
            <input
              id="report-location-label"
              type="text"
              value={locationLabel}
              onChange={(e) => setLocationLabel(e.target.value)}
              placeholder="Selouane, N16, Rocade..."
              className="w-full rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-2 text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500/60 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11px] text-zinc-400">
              {t.reportSpeedLimitLabel}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SPEED_OPTIONS.map((limit) => {
                const active = speedLimit === limit;
                return (
                  <button
                    key={limit}
                    type="button"
                    onClick={() =>
                      setSpeedLimit(active ? undefined : limit)
                    }
                    className={`tabular-nums rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? "border-blue-500/45 bg-blue-500/15 text-blue-300"
                        : "border-white/[0.08] bg-zinc-900 text-zinc-400 hover:border-white/20 hover:text-zinc-200"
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
              className="block text-[11px] text-zinc-400"
            >
              {t.reportNoteLabel}
            </label>
            <textarea
              id="report-note-input"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t.reportNotePlaceholder}
              className="w-full resize-none rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-2 text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:border-blue-500/60 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-[12px] font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-zinc-100"
            >
              {t.cancelBtn}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex flex-[2] items-center justify-center gap-1.5 rounded-xl bg-blue-500 px-3 py-2 text-[12px] font-medium text-white transition hover:bg-blue-600 disabled:opacity-50"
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
