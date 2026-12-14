import type { VehicleClass } from "@/types/triq";

export const NARSA_PORTAL_URL = "https://infractionsroutieres.narsa.gov.ma";

export type OverspeedTier = "minor" | "moderate" | "major" | "delit";

export interface MoroccoFineEstimate {
  tier: OverspeedTier;
  excessKmh: number;
  fineMinDh: number;
  fineMaxDh: number;
  pointsLost: number;
  licenseSuspension: boolean;
  labelFr: string;
  labelDar: string;
}

/**
 * Applies Moroccan Code de la Route (Loi 52-05) speed caps for heavy trucks
 * while preserving posted limits for passenger vehicles and motorcycles.
 */
export function adjustSpeedLimitForVehicle(
  baseLimitKmh: number | undefined,
  vehicleClass: VehicleClass,
): number | undefined {
  if (typeof baseLimitKmh !== "number" || !Number.isFinite(baseLimitKmh)) {
    return undefined;
  }
  if (vehicleClass !== "truck") {
    return baseLimitKmh;
  }
  if (baseLimitKmh >= 110) return 90;
  if (baseLimitKmh >= 95) return 80;
  return baseLimitKmh;
}

/**
 * Estimates Moroccan Code de la Route 52-05 fine bracket & license point loss
 * based on speed over the applicable limit.
 */
export function calculateMoroccoOverspeedPenalty(
  speedKmh: number,
  limitKmh: number,
): MoroccoFineEstimate | null {
  if (!Number.isFinite(speedKmh) || !Number.isFinite(limitKmh) || limitKmh <= 0) {
    return null;
  }
  const excessKmh = Math.round(speedKmh - limitKmh);
  if (excessKmh <= 0) {
    return null;
  }

  if (excessKmh < 20) {
    return {
      tier: "minor",
      excessKmh,
      fineMinDh: 150,
      fineMaxDh: 300,
      pointsLost: 0,
      licenseSuspension: false,
      labelFr: "150–300 DH · 0 pt",
      labelDar: "150–300 درهم · 0 نقطة",
    };
  }

  if (excessKmh <= 29) {
    return {
      tier: "moderate",
      excessKmh,
      fineMinDh: 300,
      fineMaxDh: 500,
      pointsLost: 2,
      licenseSuspension: false,
      labelFr: "300–500 DH · -2 pts",
      labelDar: "300–500 درهم · -2 نقط",
    };
  }

  if (excessKmh <= 49) {
    return {
      tier: "major",
      excessKmh,
      fineMinDh: 400,
      fineMaxDh: 700,
      pointsLost: 4,
      licenseSuspension: false,
      labelFr: "400–700 DH · -4 pts",
      labelDar: "400–700 درهم · -4 نقط",
    };
  }

  return {
    tier: "delit",
    excessKmh,
    fineMinDh: 4000,
    fineMaxDh: 8000,
    pointsLost: 6,
    licenseSuspension: true,
    labelFr: "Délit 4,000–8,000 DH · -6 pts + retrait permis",
    labelDar: "جنحة 4,000–8,000 درهم · -6 نقط + سحب الرخصة",
  };
}
