import type { Language } from "@/types/triq";

export function formatCountdown(expiresAt: number, nowMs: number): string {
  if (nowMs <= 0) return "--:--";
  const diffSec = Math.max(0, Math.floor((expiresAt - nowMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatTimeAgo(
  createdAt: number,
  nowMs: number,
  language: Language,
): string {
  if (nowMs <= 0) return "";
  const diffMin = Math.max(0, Math.floor((nowMs - createdAt) / 60_000));
  if (language === "dar") {
    if (diffMin < 1) return "دابا نيت";
    if (diffMin < 60) return `منذ ${diffMin} د`;
    const hours = Math.floor(diffMin / 60);
    return `منذ ${hours} س`;
  }
  if (diffMin < 1) return "À l'instant";
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const hours = Math.floor(diffMin / 60);
  return `Il y a ${hours} h`;
}

export function formatDurationMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, "0")}`;
}
