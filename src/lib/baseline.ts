import { costEur, round3 } from "./energy";

export type PowerSample = {
  at: Date;
  powerKw: number | null;
};

export type BaselineCorrection = {
  baseline_power_kw: number;
  baseline_reading_count: number;
  baseline_energy_kwh: number;
  net_energy_kwh: number;
  net_estimated_cost_eur: number | null;
};

export function idleReadingsBeforeEvent(
  readings: PowerSample[],
  eventStart: Date,
  previousEventEnd: Date | null,
  minKw: number,
): PowerSample[] {
  return readings.filter((reading) => {
    if (reading.powerKw == null || reading.powerKw >= minKw) return false;
    if (reading.at.getTime() >= eventStart.getTime()) return false;
    if (previousEventEnd && reading.at.getTime() <= previousEventEnd.getTime()) return false;
    return true;
  });
}

export function correctEventEnergy(
  idle: PowerSample[],
  durationMinutes: number,
  grossEnergyKwh: number,
  priceEurPerKwh: number | null,
): BaselineCorrection {
  const count = idle.length;
  const baselinePower = count === 0 ? 0 : idle.reduce((sum, reading) => sum + (reading.powerKw ?? 0), 0) / count;
  const baselineEnergy = round3(baselinePower * (Math.max(0, durationMinutes) / 60));
  const netEnergy = round3(Math.max(0, grossEnergyKwh - baselineEnergy));
  return {
    baseline_power_kw: round3(baselinePower),
    baseline_reading_count: count,
    baseline_energy_kwh: baselineEnergy,
    net_energy_kwh: netEnergy,
    net_estimated_cost_eur: costEur(netEnergy, priceEurPerKwh),
  };
}

export function correctionForWindow(
  readings: PowerSample[],
  eventStart: Date,
  previousEventEnd: Date | null,
  durationMinutes: number,
  grossEnergyKwh: number,
  minKw: number,
  priceEurPerKwh: number | null,
): BaselineCorrection {
  return correctEventEnergy(
    idleReadingsBeforeEvent(readings, eventStart, previousEventEnd, minKw),
    durationMinutes,
    grossEnergyKwh,
    priceEurPerKwh,
  );
}
