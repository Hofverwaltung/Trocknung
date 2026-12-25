import { describe, expect, it } from "vitest";
import { consumptionDelta, resolveEnergyKwh } from "./energy";
import { readingsToCsv } from "./csv";
import { berlinDayKey, berlinWallToUtc, startOfBerlinWeek } from "./time";

describe("energy", () => {
  it("berechnet kWh aus Wh", () => {
    expect(resolveEnergyKwh({ energy_wh: 12345678 })).toEqual({ energyKwh: 12345.678, energyWh: 12345678 });
  });

  it("liefert kein negatives Delta bei Zählerrücksetzung", () => {
    expect(consumptionDelta(100, 140.5)).toBe(40.5);
    expect(consumptionDelta(140.5, 12)).toBe(0);
    expect(consumptionDelta(null, 12)).toBe(0);
  });
});

describe("csv", () => {
  it("schreibt Semikolon und deutsche Kopfzeile", () => {
    const csv = readingsToCsv(
      [
        {
          recordedAt: "2026-12-25T12:00:00.000Z",
          energyKwh: 10.5,
          deltaKwh: 1.25,
          powerKw: 3.2,
          currentL1: 1,
          currentL2: 1,
          currentL3: 1,
          voltageL1n: 230,
          voltageL2n: 230,
          voltageL3n: 230,
          frequencyHz: 50,
          source: "automatisch",
        },
      ],
      () => "25.12.2026, 13:00:00",
    );
    expect(csv.startsWith("\uFEFFZeitpunkt;Zaehlerstand_kWh")).toBe(true);
    expect(csv).toContain("10,5;1,25;3,2");
    expect(csv).toContain("automatisch");
  });
});

describe("berlin", () => {
  it("ordnet einen Wintertag der Berliner Woche ab Montag zu", () => {
    const noon = berlinWallToUtc(2026, 12, 25, 12, 0, 0);
    expect(berlinDayKey(noon)).toBe("2026-12-25");
    expect(berlinDayKey(startOfBerlinWeek(noon))).toBe("2026-12-21");
  });
});
