const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatTonnes(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return `${formatNumber(value, digits)} t`;
}

export function formatKwh(value: number | null | undefined, digits = 3): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return `${formatNumber(value, digits)} kWh`;
}

export function formatKw(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return `${formatNumber(value, 3)} kW`;
}

export function formatBaselinePower(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  if (Math.abs(value) < 1) return `${formatNumber(value * 1000, 0)} W`;
  return `${formatNumber(value, 3)} kW`;
}

export function formatKwhPerTonne(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return `${formatNumber(value, 3)} kWh/t`;
}

export function formatEurPerTonne(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return `${formatNumber(value, 3)} €/t`;
}

export function formatEUR(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return euro.format(value);
}

export function formatAmp(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return `${formatNumber(value, 2)} A`;
}

export function formatVolt(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return `${formatNumber(value, 1)} V`;
}

export function formatHz(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "–";
  return `${formatNumber(value, 2)} Hz`;
}

export function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}
