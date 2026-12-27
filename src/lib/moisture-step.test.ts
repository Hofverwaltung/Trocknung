import { describe, expect, it } from "vitest";
import { HOLD_DELAY_MS, HOLD_INTERVAL_MS, clampMoisture, formatMoisture, stepMoisture } from "./moisture-step";

describe("moisture stepper", () => {
  it("geht in Zehntelschritten ohne Gleitkommafehler", () => {
    let value = 14.5;
    for (let i = 0; i < 10; i += 1) value = stepMoisture(value, 0.1);
    expect(value).toBe(15.5);
    expect(formatMoisture(value)).toBe("15,5");
    expect(stepMoisture(14.5, 0.1)).toBe(14.6);
    expect(stepMoisture(14.6, -0.1)).toBe(14.5);
  });

  it("begrenzt auf 5,0 bis 40,0", () => {
    expect(stepMoisture(5, -0.1)).toBe(5);
    expect(stepMoisture(40, 1)).toBe(40);
    expect(clampMoisture(14.600000000000001)).toBe(14.6);
    expect(formatMoisture(4.2)).toBe("5,0");
  });

  it("wartet lange genug vor dem ersten 1-Prozent-Schritt", () => {
    expect(HOLD_DELAY_MS).toBe(650);
    expect(HOLD_INTERVAL_MS).toBe(480);
  });
});
