export const MOISTURE_MIN = 5;
export const MOISTURE_MAX = 40;
export const MOISTURE_DEFAULT = 14.5;
export const HOLD_DELAY_MS = 650;
export const HOLD_INTERVAL_MS = 480;

export function tenths(value: number): number {
  return Math.round(value * 10);
}

export function fromTenths(value: number): number {
  return value / 10;
}

export function clampMoisture(value: number): number {
  const rounded = fromTenths(tenths(value));
  return Math.min(MOISTURE_MAX, Math.max(MOISTURE_MIN, rounded));
}

export function stepMoisture(current: number, delta: number): number {
  return clampMoisture(fromTenths(tenths(current) + tenths(delta)));
}

export function formatMoisture(value: number): string {
  return clampMoisture(value).toFixed(1).replace(".", ",");
}
