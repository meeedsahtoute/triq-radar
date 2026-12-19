"use client";

import { useState } from "react";
import { Clock, MapPin, PlusCircle, Radar, ThumbsDown, ThumbsUp } from "lucide-react";
import { ReportTypeIcon } from "@/components/ReportTypeIcon";
import { formatCountdown, formatTimeAgo } from "@/lib/format";
import type { Translations } from "@/lib/i18n";
import { isRadarEnforcementType } from "@/lib/reportTypes";
import type { Language, LiveReport } from "@/types/triq";

interface LiveAlertsListProps {
  reports: LiveReport[];
  t: Translations;
  language: Language;
  nowMs: number;
  onSelectReport: (report: LiveReport) => void;
  onVoteReport: (id: string, action: "confirm" | "gone") => Promise<void>;
  onSwitchToReportTab: () => void;
}

export function LiveAlertsList({
  reports,
  t,
  language,
  nowMs,
  onSelectReport,
  onVoteReport,
  onSwitchToReportTab,
}: LiveAlertsListProps) {
  const [votingId, setVotingId] = useState<string | null>(null);

  async function handleVote(id: string, action: "confirm" | "gone") {
    if (votingId) return;
    setVotingId(id);
    try {
      await onVoteReport(id, action);
    } finally {
      setVotingId(null);
    }
  }

  if (reports.length === 0) {
    return (
      <div className="triq-card flex flex-col items-center justify-center px-5 py-9 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-elevated text-ink-muted">
          <Radar className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div className="text-[13px] font-semibold text-ink">
          {t.liveAlertsEmptyTitle}
        </div>
        <p className="mt-1 max-w-[260px] text-[12px] leading-relaxed text-ink-secondary">
          {t.liveAlertsEmptyHint}
        </p>
        <button
          type="button"
          onClick={onSwitchToReportTab}
          className="triq-btn-secondary triq-focus mt-4 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-medium"
        >
          <PlusCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>{t.reportAlertBtn}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {reports.map((report) => {
        const isDanger = isRadarEnforcementType(report.type);
        return (
          <div
            key={report.id}
            className="triq-card triq-card-interactive p-3"
          >
            <button
              type="button"
              onClick={() => onSelectReport(report)}
              className="triq-focus w-full rounded-lg text-start"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2.5">
                  <div
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                      isDanger
                        ? "border-red-500/30 bg-red-500/15 text-red-400"
                        : "border-amber-500/30 bg-amber-500/15 text-amber-400"
                    }`}
                  >
                    <ReportTypeIcon type={report.type} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wider ${
                          isDanger ? "text-red-400" : "text-amber-400"
                        }`}
                      >
                        {t.alertTypes[report.type]}
                      </span>
                      {report.source === "telegram" && (
                        <span className="rounded border border-white/10 bg-elevated px-1.5 py-0.5 text-[10px] text-ink-secondary">
                          {t.viaTelegramTag}
                        </span>
                      )}
                      {report.source === "waze_live" && (
                        <span className="rounded border border-sky-500/35 bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">
                          {t.viaWazeTag}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 text-[13px] font-medium text-ink">
                      <MapPin
                        className="h-3 w-3 shrink-0 text-ink-muted"
                        strokeWidth={1.75}
                      />
                      <span className="truncate">{report.locationLabel}</span>
                    </div>
                  </div>
                </div>

                <span className="inline-flex shrink-0 items-center gap-1 rounded border border-white/10 bg-elevated px-1.5 py-0.5 tabular-nums text-[11px] font-medium text-ink-secondary">
                  <Clock className="h-3 w-3 text-ink-secondary" strokeWidth={1.75} />
                  {formatCountdown(report.expiresAt, nowMs)}
                </span>
              </div>

              {report.note && (
                <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-ink-secondary">
                  {report.note}
                </p>
              )}
            </button>

            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
              <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                <span>{formatTimeAgo(report.createdAt, nowMs, language)}</span>
                {typeof report.speedLimit === "number" && (
                  <span
                    dir="ltr"
                    className="tabular-nums rounded border border-white/10 bg-elevated px-1.5 py-0.5 text-[10px] font-semibold text-ink-secondary"
                  >
                    {report.speedLimit} km/h
                  </span>
                )}
              </div>

              {report.source === "waze_live" ? (
                <span className="text-[10px] text-ink-muted">
                  {t.wazeReadOnlyNote}
                </span>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={votingId === report.id}
                    onClick={() => handleVote(report.id, "confirm")}
                    className="triq-focus inline-flex min-h-7 items-center gap-1 rounded-lg border border-white/10 bg-elevated px-2 py-1 text-[11px] font-medium text-ink-secondary transition hover:border-white/20 hover:bg-white/[0.07] disabled:opacity-50"
                  >
                    <ThumbsUp
                      className="h-3 w-3 text-emerald-400"
                      strokeWidth={1.75}
                    />
                    <span className="tabular-nums">{report.confirmations}</span>
                  </button>
                  <button
                    type="button"
                    disabled={votingId === report.id}
                    onClick={() => handleVote(report.id, "gone")}
                    className="triq-focus inline-flex min-h-7 items-center gap-1 rounded-lg border border-white/10 bg-elevated px-2 py-1 text-[11px] font-medium text-ink-secondary transition hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50"
                  >
                    <ThumbsDown className="h-3 w-3" strokeWidth={1.75} />
                    <span className="tabular-nums">{report.goneVotes}/3</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
