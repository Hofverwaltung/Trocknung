import { berlinWallToUtc } from "./time";

export type ParsedWeighingNote = {
  direction: "eingang" | "ausgang";
  article_name: string;
  article_number: string | null;
  net_weight_t: number;
  occurred_at: string;
  first_weighing_at: string | null;
  first_weight_t: number | null;
  second_weighing_at: string | null;
  second_weight_t: number | null;
  belegnummer: string | null;
  vorgangs_nr: string | null;
  dokument_id: string | null;
  customer_supplier: string | null;
  carrier: string | null;
  vehicle: string | null;
  field_name: string | null;
  contract_nr: string | null;
  info_text: string | null;
  source_filename: string | null;
  source_path: string | null;
};

function clean(value: string | undefined | null): string | null {
  const text = (value ?? "").replace(/\s+/g, " ").trim();
  return text ? text : null;
}

function parseGermanNumber(value: string): number | null {
  const match = value.replace(/\s/g, "").replace(",", ".").match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseBerlinStamp(value: string): Date | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  return berlinWallToUtc(
    Number(match[3]),
    Number(match[2]),
    Number(match[1]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6] ?? "0"),
  );
}

function firstMatch(text: string, pattern: RegExp): string | null {
  const match = pattern.exec(text);
  return match ? clean(match[1]) : null;
}

function blockAfter(text: string, label: string, stopLabels: string[]): string {
  const start = text.search(new RegExp(`${label}\\s*:`, "i"));
  if (start < 0) return "";
  const from = text.slice(start).replace(new RegExp(`^${label}\\s*:`, "i"), "");
  let end = from.length;
  for (const stop of stopLabels) {
    const index = from.search(new RegExp(`\\n\\s*${stop}\\s*:`, "i"));
    if (index >= 0 && index < end) end = index;
  }
  return from.slice(0, end);
}

function partyName(block: string): string | null {
  const lines = block
    .split("\n")
    .map((line) => line.replace(/^\s*(Nummer|Name|Strasse|PLZ\/Ort)\s*:\s*/i, "").trim())
    .filter((line) => line && !/^(Nummer|Name|Strasse|PLZ\/Ort)\s*:?\s*$/i.test(line));
  const nameLines: string[] = [];
  let inName = false;
  for (const raw of block.split("\n")) {
    if (/^\s*Name\s*:/i.test(raw)) {
      inName = true;
      const value = raw.replace(/^\s*Name\s*:\s*/i, "").trim();
      if (value) nameLines.push(value);
      continue;
    }
    if (inName) {
      if (/^\s*(Strasse|PLZ\/Ort|Spediteur|Fahrzeug|Nummer)\s*:/i.test(raw) || /^\s*$/.test(raw)) break;
      if (raw.trim()) nameLines.push(raw.trim());
    }
  }
  if (nameLines.length) return nameLines.join(" / ");
  return clean(lines[0] ?? "");
}

export function parseWebWaageText(
  text: string,
  source?: { filename?: string | null; path?: string | null },
): ParsedWeighingNote {
  const direction = /Wiegeschein\s+Ausgang/i.test(text)
    ? "ausgang"
    : /Wiegeschein\s+Eingang/i.test(text)
      ? "eingang"
      : null;
  if (!direction) throw new Error("Richtung fehlt: Wiegeschein Eingang oder Ausgang.");

  const articleNumber = firstMatch(text, /Artikel:\s*([0-9A-Za-z._-]+)/i);
  const articleName =
    text
      .split("\n")
      .map((line) => line.trim())
      .find((line, index, lines) => {
        const previous = lines[index - 1] ?? "";
        return Boolean(articleNumber) && previous.includes(`Artikel:`) && line !== articleNumber && !/^(Nummer|Name|Strasse|PLZ)/i.test(line);
      }) ??
    firstMatch(text, /Artikel:\s*[0-9A-Za-z._-]+\s+([A-Za-zÄÖÜäöüß][^\n]*)/i);
  if (!articleName) throw new Error("Artikel fehlt.");

  const net = parseGermanNumber(firstMatch(text, /Netto:\s*([0-9.,]+)\s*t/i) ?? "");
  if (net == null) throw new Error("Netto-Gewicht fehlt.");

  const occurred =
    parseBerlinStamp(firstMatch(text, /Vorgang Datum\/Uhrzeit:\s*([0-9.:\s]+)/i) ?? "") ??
    parseBerlinStamp(firstMatch(text, /1\.\s*Wägung:\s*([0-9.:\s]+)/i) ?? "");
  if (!occurred) throw new Error("Vorgangszeit fehlt.");

  const firstAt = parseBerlinStamp(firstMatch(text, /1\.\s*Wägung:\s*([0-9.:\s]+)/i) ?? "");
  const secondAt = parseBerlinStamp(firstMatch(text, /2\.\s*Wägung:\s*([0-9.:\s]+)/i) ?? "");
  const firstWeight = parseGermanNumber(firstMatch(text, /1\.\s*Wägung:.*?([0-9.,]+)\s*t/i) ?? "");
  const secondWeight = parseGermanNumber(firstMatch(text, /2\.\s*Wägung:.*?([0-9.,]+)\s*t/i) ?? "");

  const customerBlock = blockAfter(text, "Kunde/Lieferant", ["Spediteur", "Fahrzeug", "1. Wägung"]);
  const carrierBlock = blockAfter(text, "Spediteur", ["1. Wägung", "2. Wägung", "Netto"]);

  return {
    direction,
    article_name: articleName,
    article_number: articleNumber,
    net_weight_t: net,
    occurred_at: occurred.toISOString(),
    first_weighing_at: firstAt?.toISOString() ?? null,
    first_weight_t: firstWeight,
    second_weighing_at: secondAt?.toISOString() ?? null,
    second_weight_t: secondWeight,
    belegnummer: firstMatch(text, /Belegnummer:\s*([0-9A-Za-z._-]+)/i),
    vorgangs_nr: firstMatch(text, /Vorgangs Nr\.:\s*([0-9A-Za-z._-]+)/i),
    dokument_id: firstMatch(text, /Dokument ID:\s*([0-9A-Za-z._-]+)/i),
    customer_supplier: partyName(customerBlock),
    carrier: partyName(carrierBlock),
    vehicle: firstMatch(text, /Fahrzeug:\s*([^\n]+)/i),
    field_name: firstMatch(text, /Schlag:\s*([^\n]+)/i),
    contract_nr: firstMatch(text, /Kontrakt Nr\.:\s*([^\n]+)/i),
    info_text: firstMatch(text, /Infotext:\s*([^\n]+)/i),
    source_filename: clean(source?.filename),
    source_path: clean(source?.path),
  };
}
