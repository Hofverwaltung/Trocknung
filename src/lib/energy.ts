export type EnergyInput = {
  energy_kwh?: unknown;
  energy_wh?: unknown;
};

export function finiteNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Cumulative meter reading in kWh. energy_kwh wins; otherwise energy_wh / 1000. */
export function resolveEnergyKwh(input: EnergyInput): { energyKwh: number; energyWh: number | null } | null {
  const kwh = finiteNumber(input.energy_kwh);
  const wh = finiteNumber(input.energy_wh);
  if (kwh != null) {
    if (kwh < 0) return null;
    const energyWh = wh != null && wh >= 0 ? Math.round(wh) : Math.round(kwh * 1000);
    return { energyKwh: round3(kwh), energyWh };
  }
  if (wh != null) {
    if (wh < 0) return null;
    return { energyKwh: round3(wh / 1000), energyWh: Math.round(wh) };
  }
  return null;
}

/**
 * Consumption since the previous valid cumulative reading.
 * A smaller value is treated as a meter reset and never yields a negative delta.
 */
export function consumptionDelta(previousKwh: number | null, currentKwh: number): number {
  if (previousKwh == null) return 0;
  if (currentKwh < previousKwh) return 0;
  return round3(currentKwh - previousKwh);
}

export function priceToEur(value: number, unit: "eur" | "ct"): number {
  return unit === "ct" ? value / 100 : value;
}

export function costEur(kwh: number, priceEurPerKwh: number | null): number | null {
  if (priceEurPerKwh == null || !Number.isFinite(priceEurPerKwh)) return null;
  return Math.round(kwh * priceEurPerKwh * 100) / 100;
}
