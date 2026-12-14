import { pointToPolylineStats } from "@/lib/geo";
import type { LatLng, VehicleClass } from "@/types/triq";

export interface AdmTollSection {
  id: string;
  highwayCode: string;
  nameFr: string;
  nameDar: string;
  checkpoints: LatLng[];
  class1Dh: number;
  class2Dh: number;
  class3Dh: number;
}

export interface RouteTollEstimate {
  corridors: Array<{
    id: string;
    highwayCode: string;
    nameFr: string;
    nameDar: string;
    class1Dh: number;
    class2Dh: number;
    class3Dh: number;
  }>;
  totalClass1Dh: number;
  totalClass2Dh: number;
  totalClass3Dh: number;
  selectedClassDh: number;
  selectedClassLabel: "Cl.1" | "Cl.2" | "Cl.3";
}

// Indicative Autoroutes du Maroc (ADM) closed/open-ticket section tariffs (MAD)
const ADM_TOLL_SECTIONS: AdmTollSection[] = [
  {
    id: "a1-casa-rabat",
    highwayCode: "A1",
    nameFr: "Casablanca – Rabat",
    nameDar: "الدار البيضاء – الرباط",
    checkpoints: [
      { lat: 33.635, lng: -7.42 }, // Ain Harrouda / Mohammedia
      { lat: 33.765, lng: -7.17 }, // Bouznika
      { lat: 33.91, lng: -6.92 }, // Skhirat / Temara
    ],
    class1Dh: 25,
    class2Dh: 38,
    class3Dh: 52,
  },
  {
    id: "a1-casa-eljadida",
    highwayCode: "A1",
    nameFr: "Casablanca – El Jadida",
    nameDar: "الدار البيضاء – الجديدة",
    checkpoints: [
      { lat: 33.47, lng: -7.83 }, // Bir Jdid
      { lat: 33.36, lng: -8.17 }, // Azemmour
      { lat: 33.24, lng: -8.42 }, // El Jadida Est
    ],
    class1Dh: 31,
    class2Dh: 47,
    class3Dh: 66,
  },
  {
    id: "a2-rabat-fes",
    highwayCode: "A2",
    nameFr: "Rabat – Meknès – Fès",
    nameDar: "الرباط – مكناس – فاس",
    checkpoints: [
      { lat: 33.86, lng: -6.28 }, // Sidi Allal El Bahraoui / Tiflet
      { lat: 33.84, lng: -5.85 }, // Khemisset
      { lat: 33.91, lng: -5.45 }, // Meknes
      { lat: 33.98, lng: -4.98 }, // Fes Ouest
    ],
    class1Dh: 66,
    class2Dh: 101,
    class3Dh: 138,
  },
  {
    id: "a2-fes-oujda",
    highwayCode: "A2",
    nameFr: "Fès – Taza – Oujda",
    nameDar: "فاس – تازة – وجدة",
    checkpoints: [
      { lat: 34.08, lng: -4.52 }, // Oued Amlil
      { lat: 34.23, lng: -4.01 }, // Taza
      { lat: 34.42, lng: -3.28 }, // Guercif / Taourirt
      { lat: 34.67, lng: -2.05 }, // Oujda Ouest
    ],
    class1Dh: 107,
    class2Dh: 162,
    class3Dh: 215,
  },
  {
    id: "a3-casa-marrakech",
    highwayCode: "A3",
    nameFr: "Casablanca – Settat – Marrakech",
    nameDar: "الدار البيضاء – سطات – مراكش",
    checkpoints: [
      { lat: 33.26, lng: -7.58 }, // Berrechid
      { lat: 32.97, lng: -7.62 }, // Settat
      { lat: 32.24, lng: -7.95 }, // Ben Guerir
      { lat: 31.74, lng: -8.02 }, // Marrakech Palme
    ],
    class1Dh: 78,
    class2Dh: 118,
    class3Dh: 158,
  },
  {
    id: "a3-marrakech-agadir",
    highwayCode: "A3",
    nameFr: "Marrakech – Agadir",
    nameDar: "مراكش – أكادير",
    checkpoints: [
      { lat: 31.56, lng: -8.56 }, // Chichaoua
      { lat: 31.02, lng: -8.84 }, // Imintanoute
      { lat: 30.69, lng: -9.17 }, // Argana
      { lat: 30.44, lng: -9.38 }, // Amskroud / Agadir
    ],
    class1Dh: 75,
    class2Dh: 114,
    class3Dh: 152,
  },
  {
    id: "a5-tanger-rabat",
    highwayCode: "A5",
    nameFr: "Tanger – Kénitra – Rabat",
    nameDar: "طنجة – القنيطرة – الرباط",
    checkpoints: [
      { lat: 35.48, lng: -5.99 }, // Asilah
      { lat: 35.15, lng: -6.12 }, // Larache
      { lat: 34.72, lng: -6.28 }, // Moulay Bousselham
      { lat: 34.25, lng: -6.52 }, // Kenitra
    ],
    class1Dh: 90,
    class2Dh: 136,
    class3Dh: 184,
  },
  {
    id: "a7-tetouan-fnideq",
    highwayCode: "A7",
    nameFr: "Tétouan – M'diq – Fnideq",
    nameDar: "تطوان – المضيق – الفنيدق",
    checkpoints: [
      { lat: 35.67, lng: -5.33 }, // M'diq
      { lat: 35.81, lng: -5.36 }, // Fnideq
    ],
    class1Dh: 10,
    class2Dh: 15,
    class3Dh: 20,
  },
];

const CHECKPOINT_CORRIDOR_METERS = 1800;

/**
 * Estimates indicative ADM Autoroute tolls when an OSRM polyline runs through
 * at least 2 checkpoints on an ADM highway corridor (preventing false hits on
 * single road crossings).
 */
export function estimateRouteAdmTolls(
  polyline: LatLng[],
  vehicleClass: VehicleClass = "car",
): RouteTollEstimate | null {
  if (polyline.length < 2) return null;

  const matchedCorridors: RouteTollEstimate["corridors"] = [];

  for (const section of ADM_TOLL_SECTIONS) {
    let matchedHits = 0;
    for (const cp of section.checkpoints) {
      const match = pointToPolylineStats(cp, polyline);
      if (match && match.distanceMeters <= CHECKPOINT_CORRIDOR_METERS) {
        matchedHits += 1;
      }
    }

    if (matchedHits >= 2) {
      matchedCorridors.push({
        id: section.id,
        highwayCode: section.highwayCode,
        nameFr: section.nameFr,
        nameDar: section.nameDar,
        class1Dh: section.class1Dh,
        class2Dh: section.class2Dh,
        class3Dh: section.class3Dh,
      });
    }
  }

  if (matchedCorridors.length === 0) {
    return null;
  }

  const totalClass1Dh = matchedCorridors.reduce(
    (sum, c) => sum + c.class1Dh,
    0,
  );
  const totalClass2Dh = matchedCorridors.reduce(
    (sum, c) => sum + c.class2Dh,
    0,
  );
  const totalClass3Dh = matchedCorridors.reduce(
    (sum, c) => sum + c.class3Dh,
    0,
  );

  const selectedClassLabel = vehicleClass === "truck" ? "Cl.3" : "Cl.1";
  const selectedClassDh =
    vehicleClass === "truck" ? totalClass3Dh : totalClass1Dh;

  return {
    corridors: matchedCorridors,
    totalClass1Dh,
    totalClass2Dh,
    totalClass3Dh,
    selectedClassDh,
    selectedClassLabel,
  };
}
