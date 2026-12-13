"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CarFront,
  MapPin,
  Radar,
  Shield,
  X,
} from "lucide-react";
import type { Translations } from "@/lib/i18n";
import type { LatLng, LiveReportType } from "@/types/triq";

interface ReportComposerModalProps {
  open: boolean;
  coords: LatLng | null;
  initialLabel?: string;
  initialType?: LiveReportType;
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
}

const REPORT_TYPES: Array<{
  type: LiveReportType;
  icon: typeof Radar;
  accent: string;
}> = [
  {
    type: "mobile_radar",
    icon: Radar,
    accent:
      "border-red-500/40 bg-red-500/15 text-red-300 data-[active=true]:border-red-400 data-[active=true]:bg-red-500/25 data-[active=true]:text-white",
  },
  {
    type: "checkpoint",
    icon: Shield,
    accent:
      "border-amber-500/40 bg-amber-500/15 text-amber-300 data-[active=true]:border-amber-400 data-[active=true]:bg-amber-500/25 data-[active=true]:text-white",
  },
  {
    type: "traffic",
    icon: CarFront,
    accent:
      "border-orange-500/40 bg-orange-500/15 text-orange-300 data-[active=true]:border-orange-400 data-[active=true]:bg-orange-500/25 data-[active=true]:text-white",
  },
  {
    type: "hazard",
    icon: AlertTriangle,
    accent:
      "border-yellow-500/40 bg-yellow-500/15 text-yellow-300 data-[active=true]:border-yellow-400 data-[active=true]:bg-yellow-500/25 data-[active=true]:text-white",
  },
];

const SPEED_OPTIONS = [40, 60, 80, 100, 120];

export function ReportComposerModal({
  open,
  coords,
  initialLabel = "",
  initialType = "mobile_radar",
  onClose,
  onSubmit,
  t,
}: ReportComposerModalProps) {
  const [type, setType] = useState<LiveReportType>(initialType);
  const [locationLabel, setLocationLabel] = useState<string>(initialLabel);
  const [speedLimit, setSpeedLimit] = useState<number | undefined>(undefined);
  const [note, setNote] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  if (!open || !coords) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!coords || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit({
        type,
        lat: coords.lat,
        lng: coords.lng,
        locationLabel:
          locationLabel.trim() ||
          `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`,
        speedLimit,
        note: note.trim() || t.alertTypes[type],
      });
      setNote("");
      setSpeedLimit(undefined);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[1150] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0D121E]/95 p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              {t.reportModalTitle}
            </h3>
            <p className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-cyan-300">
              <MapPin className="h-3 w-3" />
              {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label={t.cancelBtn}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {REPORT_TYPES.map((item) => {
            const Icon = item.icon;
            const active = type === item.type;
            return (
              <button
                key={item.type}
                type="button"
                data-active={active}
                onClick={() => setType(item.type)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition ${item.accent}`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="leading-tight">{t.alertTypes[item.type]}</span>
              </button>
            );
          })}
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-400 mb-1">
            {t.reportLocationLabel}
          </label>
          <input
            type="text"
            value={locationLabel}
            onChange={(e) => setLocationLabel(e.target.value)}
            placeholder="Ex: Entrée Selouane • Rond-point N2"
            className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none"
          />
        </div>

        {type === "mobile_radar" && (
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1.5">
              {t.reportSpeedLimitLabel}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {SPEED_OPTIONS.map((spd) => {
                const selected = speedLimit === spd;
                return (
                  <button
                    key={spd}
                    type="button"
                    onClick={() =>
                      setSpeedLimit(selected ? undefined : spd)
                    }
                    className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition ${
                      selected
                        ? "border-red-400 bg-red-500/25 text-white"
                        : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    {spd} km/h
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-medium text-slate-400 mb-1">
            {t.reportNoteLabel}
          </label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t.reportNotePlaceholder}
            className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none resize-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-white/5"
          >
            {t.cancelBtn}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-red-500 hover:bg-red-400 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-red-500/25 transition"
          >
            {submitting ? "..." : t.publishReportBtn}
          </button>
        </div>
      </form>
    </div>
  );
}
