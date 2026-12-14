import type { LiveReportType } from "@/types/triq";

export const LIVE_REPORT_TYPES: readonly LiveReportType[] = [
  "mobile_radar",
  "tourelle",
  "autonomous",
  "red_light",
  "unmarked_car",
  "average_speed",
  "checkpoint",
  "traffic",
  "hazard",
] as const;

const VALID_TYPE_SET = new Set<string>(LIVE_REPORT_TYPES);

export const RADAR_ENFORCEMENT_TYPES = new Set<LiveReportType>([
  "mobile_radar",
  "tourelle",
  "autonomous",
  "red_light",
  "unmarked_car",
  "average_speed",
]);

export function isValidLiveReportType(value: unknown): value is LiveReportType {
  return typeof value === "string" && VALID_TYPE_SET.has(value);
}

export function isRadarEnforcementType(type: LiveReportType): boolean {
  return RADAR_ENFORCEMENT_TYPES.has(type);
}
