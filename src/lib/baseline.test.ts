import { describe, expect, it } from "vitest";
import { correctionForWindow, idleReadingsBeforeEvent } from "./baseline";

const readings = [
  { at: new Date("2026-12-25T09:00:00.000Z"), powerKw: 0.2 },
  { at: new Date("2026-12-25T09:30:00.000Z"), powerKw: 0.4 },
  { at: new Date("2026-12-25T10:00:00.000Z"), powerKw: 12 },
  { at: new Date("2026-12-25T10:30:00.000Z"), powerKw: 11 },
  { at: new Date("2026-12-25T11:00:00.000Z"), powerKw: 0.3 },
  { at: new Date("2026-12-25T11:20:00.000Z"), powerKw: 0.5 },
  { at: new Date("2026-12-25T12:00:00.000Z"), powerKw: 10 },
];

describe("baseline correction", () => {
  it("mittelt die Ruheleistung seit Aufzeichnungsbeginn vor dem ersten Ereignis", () => {
    const idle = idleReadingsBeforeEvent(readings, new Date("2026-12-25T10:00:00.000Z"), null, 1);
    expect(idle).toHaveLength(2);
    const correction = correctionForWindow(
      readings,
      new Date("2026-12-25T10:00:00.000Z"),
      null,
      30,
      6,
      1,
      0.247,
    );
    expect(correction.baseline_reading_count).toBe(2);
    expect(correction.baseline_power_kw).toBe(0.3);
    expect(correction.baseline_energy_kwh).toBe(0.15);
    expect(correction.net_energy_kwh).toBe(5.85);
  });

  it("nutzt nur die Ruhephase zwischen zwei Ereignissen", () => {
    const idle = idleReadingsBeforeEvent(
      readings,
      new Date("2026-12-25T12:00:00.000Z"),
      new Date("2026-12-25T10:30:00.000Z"),
      1,
    );
    expect(idle.map((item) => item.powerKw)).toEqual([0.3, 0.5]);
    const correction = correctionForWindow(
      readings,
      new Date("2026-12-25T12:00:00.000Z"),
      new Date("2026-12-25T10:30:00.000Z"),
      60,
      10,
      1,
      0.247,
    );
    expect(correction.baseline_power_kw).toBe(0.4);
    expect(correction.baseline_energy_kwh).toBe(0.4);
    expect(correction.net_energy_kwh).toBe(9.6);
  });

  it("fällt ohne Ruhe-Messwerte auf 0 zurück", () => {
    const correction = correctionForWindow(
      [{ at: new Date("2026-12-25T10:00:00.000Z"), powerKw: 12 }],
      new Date("2026-12-25T10:00:00.000Z"),
      null,
      30,
      6,
      1,
      0.247,
    );
    expect(correction.baseline_reading_count).toBe(0);
    expect(correction.baseline_power_kw).toBe(0);
    expect(correction.baseline_energy_kwh).toBe(0);
    expect(correction.net_energy_kwh).toBe(6);
  });
});
