import { randomUUID } from "node:crypto";
import { sql } from "./db";
import { finiteNumber } from "./energy";
import { HttpError } from "./http";
import { num } from "./format";
import { parseIso, parseWhen } from "./time";

import { samplesNear, type MoistureSample } from "./moisture-ui";

export type { MoistureSample };
export { samplesNear };

type Row = Record<string, unknown>;

const COLUMNS = `id, sampled_at, sampling_point, moisture_percent, article_name, hectoliter_weight, note, created_at, updated_at`;

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}

function text(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== "string" && typeof value !== "number") throw new HttpError(400, "Ein Textfeld ist ungültig.");
  const trimmed = String(value).trim();
  return trimmed ? trimmed : null;
}

export function parseDecimal(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return finiteNumber(value);
  const normalized = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function mapSample(row: Row): MoistureSample {
  return {
    id: String(row.id),
    sampled_at: iso(row.sampled_at),
    sampling_point: String(row.sampling_point),
    moisture_percent: Number(row.moisture_percent),
    article_name: text(row.article_name),
    hectoliter_weight: num(row.hectoliter_weight),
    note: text(row.note),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function parseSampledAt(value: unknown, fallbackNow = true): Date {
  if (value == null || value === "") {
    if (fallbackNow) return new Date();
    throw new HttpError(400, "sampled_at ist erforderlich.");
  }
  if (typeof value !== "string") throw new HttpError(400, "sampled_at ist ungültig.");
  const parsed = parseWhen(value) ?? parseIso(value);
  if (!parsed) throw new HttpError(400, "sampled_at ist kein gültiger Zeitstempel.");
  return parsed;
}

function parseMoisture(value: unknown): number {
  const parsed = parseDecimal(value);
  if (parsed == null) throw new HttpError(400, "moisture_percent ist erforderlich.");
  if (parsed < 0 || parsed > 50) throw new HttpError(400, "moisture_percent muss zwischen 0 und 50 liegen.");
  return Math.round(parsed * 100) / 100;
}

function parseOptionalNumber(value: unknown, label: string, min: number, max: number): number | null {
  if (value == null || value === "") return null;
  const parsed = parseDecimal(value);
  if (parsed == null) throw new HttpError(400, `${label} ist ungültig.`);
  if (parsed < min || parsed > max) throw new HttpError(400, `${label} liegt außerhalb des gültigen Bereichs.`);
  return Math.round(parsed * 100) / 100;
}

export function parseMoistureBody(body: Record<string, unknown>, partial = false) {
  const out: {
    sampled_at?: Date;
    sampling_point?: string;
    moisture_percent?: number;
    article_name?: string | null;
    hectoliter_weight?: number | null;
    note?: string | null;
  } = {};
  if (!partial || body.sampled_at != null) out.sampled_at = parseSampledAt(body.sampled_at, !partial);
  if (!partial || body.sampling_point != null) {
    const point = text(body.sampling_point);
    if (!point) throw new HttpError(400, "sampling_point ist erforderlich.");
    if (point.length > 80) throw new HttpError(400, "sampling_point ist zu lang.");
    out.sampling_point = point;
  }
  if (!partial || body.moisture_percent != null) out.moisture_percent = parseMoisture(body.moisture_percent);
  if (!partial || "article_name" in body) out.article_name = text(body.article_name);
  if (!partial || "hectoliter_weight" in body) {
    out.hectoliter_weight = parseOptionalNumber(body.hectoliter_weight, "hectoliter_weight", 0, 120);
  }
  if (!partial || "note" in body) {
    const note = text(body.note);
    if (note && note.length > 240) throw new HttpError(400, "note ist zu lang.");
    out.note = note;
  }
  return out;
}

export async function listMoistureSamples(options: {
  from?: Date | null;
  to?: Date | null;
  sampling_point?: string | null;
  limit?: number;
}): Promise<MoistureSample[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (options.from) {
    params.push(options.from.toISOString());
    clauses.push(`sampled_at >= $${params.length}`);
  }
  if (options.to) {
    params.push(options.to.toISOString());
    clauses.push(`sampled_at < $${params.length}`);
  }
  if (options.sampling_point) {
    params.push(options.sampling_point);
    clauses.push(`sampling_point = $${params.length}`);
  }
  const where = clauses.length ? `where ${clauses.join(" and ")}` : "";
  const limit = Math.min(500, Math.max(1, options.limit ?? 100));
  params.push(limit);
  const rows = await sql<Row>(
    `select ${COLUMNS} from moisture_samples ${where} order by sampled_at desc, created_at desc limit $${params.length}`,
    params,
  );
  return rows.map(mapSample);
}

export async function getMoistureSample(id: string): Promise<MoistureSample | null> {
  const rows = await sql<Row>(`select ${COLUMNS} from moisture_samples where id = $1`, [id]);
  return rows[0] ? mapSample(rows[0]) : null;
}

export async function createMoistureSample(body: Record<string, unknown>): Promise<MoistureSample> {
  const parsed = parseMoistureBody(body, false);
  const id = randomUUID();
  const now = new Date().toISOString();
  await sql(
    `insert into moisture_samples (
       id, sampled_at, sampling_point, moisture_percent, article_name, hectoliter_weight, note, created_at, updated_at
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      id,
      parsed.sampled_at!.toISOString(),
      parsed.sampling_point,
      parsed.moisture_percent,
      parsed.article_name ?? null,
      parsed.hectoliter_weight ?? null,
      parsed.note ?? null,
      now,
      now,
    ],
  );
  const saved = await getMoistureSample(id);
  if (!saved) throw new HttpError(500, "Messung konnte nicht gespeichert werden.");
  return saved;
}

export async function updateMoistureSample(id: string, body: Record<string, unknown>): Promise<MoistureSample> {
  const current = await getMoistureSample(id);
  if (!current) throw new HttpError(404, "Messung wurde nicht gefunden.");
  const patch = parseMoistureBody(body, true);
  await sql(
    `update moisture_samples set
       sampled_at=$2, sampling_point=$3, moisture_percent=$4, article_name=$5,
       hectoliter_weight=$6, note=$7, updated_at=$8
     where id=$1`,
    [
      id,
      (patch.sampled_at ?? new Date(current.sampled_at)).toISOString(),
      patch.sampling_point ?? current.sampling_point,
      patch.moisture_percent ?? current.moisture_percent,
      "article_name" in patch ? (patch.article_name ?? null) : current.article_name,
      "hectoliter_weight" in patch ? (patch.hectoliter_weight ?? null) : current.hectoliter_weight,
      "note" in patch ? (patch.note ?? null) : current.note,
      new Date().toISOString(),
    ],
  );
  const saved = await getMoistureSample(id);
  if (!saved) throw new HttpError(404, "Messung wurde nicht gefunden.");
  return saved;
}

export async function deleteMoistureSample(id: string): Promise<void> {
  const current = await getMoistureSample(id);
  if (!current) throw new HttpError(404, "Messung wurde nicht gefunden.");
  await sql("delete from moisture_samples where id = $1", [id]);
}

export function moistureToCsv(rows: MoistureSample[], formatTime: (iso: string) => string): string {
  const cell = (value: string | number | null) => {
    if (value == null) return "";
    const textValue = typeof value === "number" ? String(value).replace(".", ",") : value;
    if (/[;"\n]/.test(textValue)) return `"${textValue.replace(/"/g, '""')}"`;
    return textValue;
  };
  const lines = ["Zeitpunkt;Probenahmepunkt;Feuchte_Prozent;Fruchtart;HL_Gewicht;Notiz"];
  for (const row of rows) {
    lines.push(
      [
        cell(formatTime(row.sampled_at)),
        cell(row.sampling_point),
        cell(row.moisture_percent),
        cell(row.article_name),
        cell(row.hectoliter_weight),
        cell(row.note),
      ].join(";"),
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
