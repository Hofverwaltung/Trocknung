export type CsvReading = {
  recordedAt: string;
  energyKwh: number;
  deltaKwh: number;
  powerKw: number | null;
  currentL1: number | null;
  currentL2: number | null;
  currentL3: number | null;
  voltageL1n: number | null;
  voltageL2n: number | null;
  voltageL3n: number | null;
  frequencyHz: number | null;
  source: string;
};

function cell(value: string | number | null): string {
  if (value == null) return "";
  const text = typeof value === "number" ? String(value).replace(".", ",") : value;
  if (/[;"\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function readingsToCsv(rows: CsvReading[], formatTime: (iso: string) => string): string {
  const header = [
    "Zeitpunkt",
    "Zaehlerstand_kWh",
    "Verbrauch_kWh",
    "Leistung_kW",
    "Strom_L1_A",
    "Strom_L2_A",
    "Strom_L3_A",
    "Spannung_L1N_V",
    "Spannung_L2N_V",
    "Spannung_L3N_V",
    "Frequenz_Hz",
    "Quelle",
  ];
  const lines = [header.join(";")];
  for (const row of rows) {
    lines.push(
      [
        cell(formatTime(row.recordedAt)),
        cell(row.energyKwh),
        cell(row.deltaKwh),
        cell(row.powerKw),
        cell(row.currentL1),
        cell(row.currentL2),
        cell(row.currentL3),
        cell(row.voltageL1n),
        cell(row.voltageL2n),
        cell(row.voltageL3n),
        cell(row.frequencyHz),
        cell(row.source),
      ].join(";"),
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
