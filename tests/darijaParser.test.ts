import { describe, expect, it } from "vitest";
import { parseDarijaReport } from "@/lib/darijaParser";

describe("Darija / French quick-report parser", () => {
  it("parses Darija mobile radar reports with location phrase extraction", () => {
    const result = parseDarijaReport(
      "kayn radar mtehrrek f dakhla d selouane jiha rond-point",
    );

    expect(result.type).toBe("mobile_radar");
    expect(result.locationQuery).toBe("Selouane");
    expect(result.confidence).toBeGreaterThanOrEqual(0.8);
    expect(result.matchedKeywords.length).toBeGreaterThan(0);
  });

  it("parses Darija police checkpoint reports between cities", () => {
    const result = parseDarijaReport(
      "barrage police f triq oujda qbel berkane",
    );

    expect(result.type).toBe("checkpoint");
    expect(result.locationQuery).toBe("Berkane");
    expect(result.confidence).toBeGreaterThanOrEqual(0.8);
  });

  it("parses traffic congestion in Darija and French", () => {
    const result = parseDarijaReport(
      "zahma kbira f dakhla d casablanca",
    );
    expect(result.type).toBe("traffic");
    expect(result.locationQuery).toBe("Casablanca");

    const frResult = parseDarijaReport(
      "gros embouteillage sur rocade de Rabat",
    );
    expect(frResult.type).toBe("traffic");
    expect(frResult.locationQuery).toBe("Rabat");
  });

  it("parses hazards and accidents", () => {
    const result = parseDarijaReport(
      "kayna ksida f autoroute rabat kenitra",
    );
    expect(result.type).toBe("hazard");
    expect(result.matchedKeywords.some((k) => /ksida/i.test(k))).toBe(true);
  });

  it("extracts speed limits and handles Arabic-script Darija", () => {
    const result = parseDarijaReport(
      "رادار متحرك ف الدخلة د سلوان محدد ف 60",
    );
    expect(result.type).toBe("mobile_radar");
    expect(result.locationQuery).toBe("Selouane");
    expect(result.speedLimit).toBe(60);
  });

  it("extracts French gendarmerie checkpoint with speed limit", () => {
    const result = parseDarijaReport(
      "contrôle de gendarmerie à l'entrée de Tanger vitesse 80",
    );
    expect(result.type).toBe("checkpoint");
    expect(result.locationQuery).toBe("Tangier");
    expect(result.speedLimit).toBe(80);
  });

  it("retains custom neighborhood names when not in city lookup table", () => {
    const result = parseDarijaReport(
      "kayn radar f Boulevard Zerktouni Maarif",
    );
    expect(result.type).toBe("mobile_radar");
    expect(result.locationQuery).toContain("Boulevard Zerktouni Maarif");
  });
});
