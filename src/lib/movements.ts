import { randomUUID } from "node:crypto";
import { sql } from "./db";
import { costEur, finiteNumber, round3 } from "./energy";
import { HttpError } from "./http";
import { num } from "./format";
import { parseBerlinStamp } from "./webwaage";
import { parseIso, parseWhen } from "./time";
import { correctionForWindow, type PowerSample } from "./baseline";

type Row = Record<string, unknown>;

export type MatchStatus = "matched" | "unmatched" | "manual";
export type Direction = "eingang" | "ausgang";

export type CropMovement = {
  id: string;
  direction: Direction;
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
  power_event_start: string | null;
  power_event_end: string | null;
  power_event_energy_kwh: number | null;
  power_event_peak_kw: number | null;
  match_status: MatchStatus;
  match_note: string | null;
  created_at: string;
  updated_at: string;
};

export type PowerEvent = {
  event_key: string;
  start_at: string;
  end_at: string;
  duration_minutes: number;
  energy_kwh: number;
  peak_power_kw: number;
  avg_power_kw: number;
  estimated_cost_eur: number | null;
  reading_count: number;
  linked_movements: CropMovement[];
  baseline_power_kw: number;
  baseline_reading_count: number;
  baseline_energy_kwh: number;
  net_energy_kwh: number;
  net_estimated_cost_eur: number | null;
};

const COLUMNS = `id, direction, article_name, article_number, net_weight_t, occurred_at,
  first_weighing_at, first_weight_t, second_weighing_at, second_weight_t, belegnummer, vorgangs_nr,
  dokument_id, customer_supplier, carrier, vehicle, field_name, contract_nr, info_text,
  source_filename, source_path, power_event_start, power_event_end, power_event_energy_kwh,
  power_event_peak_kw, match_status, match_note, created_at, updated_at`;

function iso(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return value.toISOString();
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function text(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== "string" && typeof value !== "number") throw new HttpError(400, "Ein Textfeld ist ungültig.");
  const trimmed = String(value).trim();
  return trimmed ? trimmed : null;
}

function requiredText(value: unknown, label: string): string {
  const parsed = text(value);
  if (!parsed) throw new HttpError(400, `${label} ist erforderlich.`);
  if (parsed.length > 200) throw new HttpError(400, `${label} ist zu lang.`);
  return parsed;
}

function optionalNumber(value: unknown, label: string): number | null {
  if (value == null || value === "") return null;
  const parsed = finiteNumber(typeof value === "string" ? value.replace(",", ".") : value);
  if (parsed == null) throw new HttpError(400, `${label} ist ungültig.`);
  return parsed;
}

function parseOccurred(value: unknown): Date {
  if (typeof value !== "string" || !value.trim()) throw new HttpError(400, "occurred_at ist erforderlich.");
  const parsed = parseWhen(value) ?? parseBerlinStamp(value) ?? parseIso(value);
  if (!parsed) throw new HttpError(400, "occurred_at ist kein gültiger Zeitstempel.");
  return parsed;
}

function parseOptionalWhen(value: unknown, label: string): Date | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string") throw new HttpError(400, `${label} ist ungültig.`);
  const parsed = parseWhen(value) ?? parseBerlinStamp(value) ?? parseIso(value);
  if (!parsed) throw new HttpError(400, `${label} ist kein gültiger Zeitstempel.`);
  return parsed;
}

function mapMovement(row: Row): CropMovement {
  return {
    id: String(row.id),
    direction: row.direction === "ausgang" ? "ausgang" : "eingang",
    article_name: String(row.article_name),
    article_number: text(row.article_number),
    net_weight_t: Number(row.net_weight_t),
    occurred_at: iso(row.occurred_at) ?? "",
    first_weighing_at: iso(row.first_weighing_at),
    first_weight_t: num(row.first_weight_t),
    second_weighing_at: iso(row.second_weighing_at),
    second_weight_t: num(row.second_weight_t),
    belegnummer: text(row.belegnummer),
    vorgangs_nr: text(row.vorgangs_nr),
    dokument_id: text(row.dokument_id),
    customer_supplier: text(row.customer_supplier),
    carrier: text(row.carrier),
    vehicle: text(row.vehicle),
    field_name: text(row.field_name),
    contract_nr: text(row.contract_nr),
    info_text: text(row.info_text),
    source_filename: text(row.source_filename),
    source_path: text(row.source_path),
    power_event_start: iso(row.power_event_start),
    power_event_end: iso(row.power_event_end),
    power_event_energy_kwh: num(row.power_event_energy_kwh),
    power_event_peak_kw: num(row.power_event_peak_kw),
    match_status: row.match_status === "matched" || row.match_status === "manual" ? row.match_status : "unmatched",
    match_note: text(row.match_note),
    created_at: iso(row.created_at) ?? "",
    updated_at: iso(row.updated_at) ?? "",
  };
}

export type MovementInput = {
  direction: Direction;
  article_name: string;
  article_number: string | null;
  net_weight_t: number;
  occurred_at: Date;
  first_weighing_at: Date | null;
  first_weight_t: number | null;
  second_weighing_at: Date | null;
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
  power_event_start: Date | null;
  power_event_end: Date | null;
  power_event_energy_kwh: number | null;
  power_event_peak_kw: number | null;
  match_status: MatchStatus;
  match_note: string | null;
};

export function parseMovementBody(body: Record<string, unknown>, partial = false): Partial<MovementInput> {
  const out: Partial<MovementInput> = {};
  if (!partial || body.direction != null) {
    if (body.direction !== "eingang" && body.direction !== "ausgang") {
      throw new HttpError(400, "direction muss eingang oder ausgang sein.");
    }
    out.direction = body.direction;
  }
  if (!partial || body.article_name != null) out.article_name = requiredText(body.article_name, "article_name");
  if (!partial || "article_number" in body) out.article_number = text(body.article_number);
  if (!partial || body.net_weight_t != null) {
    const weight = optionalNumber(body.net_weight_t, "net_weight_t");
    if (weight == null || weight < 0) throw new HttpError(400, "net_weight_t ist erforderlich.");
    out.net_weight_t = weight;
  }
  if (!partial || body.occurred_at != null) out.occurred_at = parseOccurred(body.occurred_at);
  if (!partial || "first_weighing_at" in body) out.first_weighing_at = parseOptionalWhen(body.first_weighing_at, "first_weighing_at");
  if (!partial || "first_weight_t" in body) out.first_weight_t = optionalNumber(body.first_weight_t, "first_weight_t");
  if (!partial || "second_weighing_at" in body) out.second_weighing_at = parseOptionalWhen(body.second_weighing_at, "second_weighing_at");
  if (!partial || "second_weight_t" in body) out.second_weight_t = optionalNumber(body.second_weight_t, "second_weight_t");
  for (const key of [
    "belegnummer",
    "vorgangs_nr",
    "dokument_id",
    "customer_supplier",
    "carrier",
    "vehicle",
    "field_name",
    "contract_nr",
    "info_text",
    "source_filename",
    "source_path",
    "match_note",
  ] as const) {
    if (!partial || key in body) out[key] = text(body[key]);
  }
  if (!partial || "power_event_start" in body) out.power_event_start = parseOptionalWhen(body.power_event_start, "power_event_start");
  if (!partial || "power_event_end" in body) out.power_event_end = parseOptionalWhen(body.power_event_end, "power_event_end");
  if (!partial || "power_event_energy_kwh" in body) {
    out.power_event_energy_kwh = optionalNumber(body.power_event_energy_kwh, "power_event_energy_kwh");
  }
  if (!partial || "power_event_peak_kw" in body) out.power_event_peak_kw = optionalNumber(body.power_event_peak_kw, "power_event_peak_kw");
  if (!partial || body.match_status != null) {
    if (body.match_status == null || body.match_status === "") out.match_status = "unmatched";
    else if (body.match_status === "matched" || body.match_status === "unmatched" || body.match_status === "manual") {
      out.match_status = body.match_status;
    } else throw new HttpError(400, "match_status ist ungültig.");
  }
  if ((out.power_event_start || out.power_event_end) && out.match_status == null && !partial) {
    out.match_status = "matched";
  }
  return out;
}

function valuesOf(input: MovementInput): unknown[] {
  return [
    input.direction,
    input.article_name,
    input.article_number,
    input.net_weight_t,
    input.occurred_at.toISOString(),
    input.first_weighing_at?.toISOString() ?? null,
    input.first_weight_t,
    input.second_weighing_at?.toISOString() ?? null,
    input.second_weight_t,
    input.belegnummer,
    input.vorgangs_nr,
    input.dokument_id,
    input.customer_supplier,
    input.carrier,
    input.vehicle,
    input.field_name,
    input.contract_nr,
    input.info_text,
    input.source_filename,
    input.source_path,
    input.power_event_start?.toISOString() ?? null,
    input.power_event_end?.toISOString() ?? null,
    input.power_event_energy_kwh,
    input.power_event_peak_kw,
    input.match_status,
    input.match_note,
  ];
}

async function findExisting(dokumentId: string | null, filename: string | null): Promise<CropMovement | null> {
  if (dokumentId) {
    const rows = await sql<Row>(`select ${COLUMNS} from crop_movements where dokument_id = $1`, [dokumentId]);
    if (rows[0]) return mapMovement(rows[0]);
  }
  if (filename) {
    const rows = await sql<Row>(`select ${COLUMNS} from crop_movements where source_filename = $1`, [filename]);
    if (rows[0]) return mapMovement(rows[0]);
  }
  return null;
}

export async function upsertMovement(body: Record<string, unknown>): Promise<{ movement: CropMovement; created: boolean }> {
  const existing = await findExisting(text(body.dokument_id), text(body.source_filename));
  if (existing) {
    return { movement: await updateMovement(existing.id, body), created: false };
  }
  const parsed = parseMovementBody(body, false) as MovementInput;
  const now = new Date().toISOString();
  const id = randomUUID();
  await sql(
    `insert into crop_movements (
       id, direction, article_name, article_number, net_weight_t, occurred_at,
       first_weighing_at, first_weight_t, second_weighing_at, second_weight_t, belegnummer, vorgangs_nr,
       dokument_id, customer_supplier, carrier, vehicle, field_name, contract_nr, info_text,
       source_filename, source_path, power_event_start, power_event_end, power_event_energy_kwh,
       power_event_peak_kw, match_status, match_note, created_at, updated_at
     ) values (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29
     )`,
    [id, ...valuesOf(parsed), now, now],
  );
  const saved = await sql<Row>(`select ${COLUMNS} from crop_movements where id = $1`, [id]);
  return { movement: mapMovement(saved[0]), created: true };
}

export async function updateMovement(id: string, body: Record<string, unknown>): Promise<CropMovement> {
  const current = await getMovement(id);
  if (!current) throw new HttpError(404, "Bewegung wurde nicht gefunden.");
  const patch = parseMovementBody(body, true);
  const next: MovementInput = {
    direction: patch.direction ?? current.direction,
    article_name: patch.article_name ?? current.article_name,
    article_number: "article_number" in patch ? (patch.article_number ?? null) : current.article_number,
    net_weight_t: patch.net_weight_t ?? current.net_weight_t,
    occurred_at: patch.occurred_at ?? new Date(current.occurred_at),
    first_weighing_at:
      "first_weighing_at" in patch ? (patch.first_weighing_at ?? null) : current.first_weighing_at ? new Date(current.first_weighing_at) : null,
    first_weight_t: "first_weight_t" in patch ? (patch.first_weight_t ?? null) : current.first_weight_t,
    second_weighing_at:
      "second_weighing_at" in patch
        ? (patch.second_weighing_at ?? null)
        : current.second_weighing_at
          ? new Date(current.second_weighing_at)
          : null,
    second_weight_t: "second_weight_t" in patch ? (patch.second_weight_t ?? null) : current.second_weight_t,
    belegnummer: "belegnummer" in patch ? (patch.belegnummer ?? null) : current.belegnummer,
    vorgangs_nr: "vorgangs_nr" in patch ? (patch.vorgangs_nr ?? null) : current.vorgangs_nr,
    dokument_id: "dokument_id" in patch ? (patch.dokument_id ?? null) : current.dokument_id,
    customer_supplier: "customer_supplier" in patch ? (patch.customer_supplier ?? null) : current.customer_supplier,
    carrier: "carrier" in patch ? (patch.carrier ?? null) : current.carrier,
    vehicle: "vehicle" in patch ? (patch.vehicle ?? null) : current.vehicle,
    field_name: "field_name" in patch ? (patch.field_name ?? null) : current.field_name,
    contract_nr: "contract_nr" in patch ? (patch.contract_nr ?? null) : current.contract_nr,
    info_text: "info_text" in patch ? (patch.info_text ?? null) : current.info_text,
    source_filename: "source_filename" in patch ? (patch.source_filename ?? null) : current.source_filename,
    source_path: "source_path" in patch ? (patch.source_path ?? null) : current.source_path,
    power_event_start:
      "power_event_start" in patch ? (patch.power_event_start ?? null) : current.power_event_start ? new Date(current.power_event_start) : null,
    power_event_end:
      "power_event_end" in patch ? (patch.power_event_end ?? null) : current.power_event_end ? new Date(current.power_event_end) : null,
    power_event_energy_kwh:
      "power_event_energy_kwh" in patch ? (patch.power_event_energy_kwh ?? null) : current.power_event_energy_kwh,
    power_event_peak_kw: "power_event_peak_kw" in patch ? (patch.power_event_peak_kw ?? null) : current.power_event_peak_kw,
    match_status: patch.match_status ?? current.match_status,
    match_note: "match_note" in patch ? (patch.match_note ?? null) : current.match_note,
  };
  if ((next.power_event_start || next.power_event_end) && patch.match_status == null && current.match_status === "unmatched") {
    next.match_status = "manual";
  }
  await sql(
    `update crop_movements set
       direction=$2, article_name=$3, article_number=$4, net_weight_t=$5, occurred_at=$6,
       first_weighing_at=$7, first_weight_t=$8, second_weighing_at=$9, second_weight_t=$10,
       belegnummer=$11, vorgangs_nr=$12, dokument_id=$13, customer_supplier=$14, carrier=$15,
       vehicle=$16, field_name=$17, contract_nr=$18, info_text=$19, source_filename=$20, source_path=$21,
       power_event_start=$22, power_event_end=$23, power_event_energy_kwh=$24, power_event_peak_kw=$25,
       match_status=$26, match_note=$27, updated_at=$28
     where id=$1`,
    [id, ...valuesOf(next), new Date().toISOString()],
  );
  const saved = await getMovement(id);
  if (!saved) throw new HttpError(404, "Bewegung wurde nicht gefunden.");
  return saved;
}

export async function getMovement(id: string): Promise<CropMovement | null> {
  const rows = await sql<Row>(`select ${COLUMNS} from crop_movements where id = $1`, [id]);
  return rows[0] ? mapMovement(rows[0]) : null;
}

export async function deleteMovement(id: string): Promise<void> {
  const existing = await getMovement(id);
  if (!existing) throw new HttpError(404, "Bewegung wurde nicht gefunden.");
  await sql("delete from crop_movements where id = $1", [id]);
}

export async function listMovements(options: {
  from?: Date | null;
  to?: Date | null;
  direction?: string | null;
  article?: string | null;
  match_status?: string | null;
}): Promise<CropMovement[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (options.from) {
    params.push(options.from.toISOString());
    clauses.push(`occurred_at >= $${params.length}`);
  }
  if (options.to) {
    params.push(options.to.toISOString());
    clauses.push(`occurred_at < $${params.length}`);
  }
  if (options.direction === "eingang" || options.direction === "ausgang") {
    params.push(options.direction);
    clauses.push(`direction = $${params.length}`);
  }
  if (options.article) {
    params.push(`%${options.article}%`);
    clauses.push(`article_name ilike $${params.length}`);
  }
  if (options.match_status === "matched" || options.match_status === "unmatched" || options.match_status === "manual") {
    params.push(options.match_status);
    clauses.push(`match_status = $${params.length}`);
  }
  const where = clauses.length ? `where ${clauses.join(" and ")}` : "";
  const rows = await sql<Row>(
    `select ${COLUMNS} from crop_movements ${where} order by occurred_at desc, created_at desc`,
    params,
  );
  return rows.map(mapMovement);
}

export function summarizeMovements(movements: CropMovement[]) {
  const byArticle = new Map<string, { article_name: string; eingang_t: number; ausgang_t: number; saldo_t: number; count: number }>();
  let totalEingang = 0;
  let totalAusgang = 0;
  let matched = 0;
  for (const movement of movements) {
    if (movement.direction === "eingang") totalEingang += movement.net_weight_t;
    else totalAusgang += movement.net_weight_t;
    if (movement.match_status !== "unmatched") matched += 1;
    const current = byArticle.get(movement.article_name) ?? {
      article_name: movement.article_name,
      eingang_t: 0,
      ausgang_t: 0,
      saldo_t: 0,
      count: 0,
    };
    if (movement.direction === "eingang") current.eingang_t += movement.net_weight_t;
    else current.ausgang_t += movement.net_weight_t;
    current.saldo_t = round3(current.eingang_t - current.ausgang_t);
    current.count += 1;
    current.eingang_t = round3(current.eingang_t);
    current.ausgang_t = round3(current.ausgang_t);
    byArticle.set(movement.article_name, current);
  }
  return {
    total_eingang_t: round3(totalEingang),
    total_ausgang_t: round3(totalAusgang),
    saldo_t: round3(totalEingang - totalAusgang),
    count: movements.length,
    matched_count: matched,
    by_article: [...byArticle.values()].sort((a, b) => a.article_name.localeCompare(b.article_name, "de")),
  };
}

type PowerReading = {
  recorded_at: string;
  power_kw: number | null;
  delta_kwh: number;
};

function overlaps(movement: CropMovement, start: Date, end: Date, windowMs: number): boolean {
  if (movement.power_event_start && movement.power_event_end) {
    const linkedStart = new Date(movement.power_event_start).getTime();
    const linkedEnd = new Date(movement.power_event_end).getTime();
    if (linkedStart === start.getTime() && linkedEnd === end.getTime()) return true;
  }
  const at = new Date(movement.occurred_at).getTime();
  return at >= start.getTime() - windowMs && at <= end.getTime() + windowMs;
}

export async function detectPowerEvents(options: {
  from?: Date | null;
  to?: Date | null;
  minKw: number;
  gapMinutes: number;
  linkWindowMinutes: number;
}): Promise<PowerEvent[]> {
  const rows = await sql<PowerReading>(
    `select recorded_at, power_kw, delta_kwh from readings order by recorded_at asc, created_at asc, id asc`,
  );
  const readings = rows.map((row) => ({
    at: new Date(row.recorded_at),
    powerKw: row.power_kw == null ? null : Number(row.power_kw),
    deltaKwh: Number(row.delta_kwh),
  }));
  const samples: PowerSample[] = readings.map((reading) => ({ at: reading.at, powerKw: reading.powerKw }));
  const gapMs = options.gapMinutes * 60_000;
  const events: Array<{ start: Date; end: Date; energy: number; peak: number; count: number }> = [];
  let index = 0;
  while (index < readings.length) {
    const reading = readings[index];
    if (reading.powerKw == null || reading.powerKw < options.minKw) {
      index += 1;
      continue;
    }
    let lastActive = index;
    let cursor = index + 1;
    while (cursor < readings.length) {
      const current = readings[cursor];
      if (current.powerKw != null && current.powerKw >= options.minKw) {
        lastActive = cursor;
        cursor += 1;
        continue;
      }
      let look = cursor;
      let merged = false;
      const lastActiveAt = readings[lastActive]?.at.getTime() ?? 0;
      while (look < readings.length && (readings[look]?.at.getTime() ?? 0) - lastActiveAt <= gapMs) {
        const lookPower = readings[look]?.powerKw;
        if (lookPower != null && lookPower >= options.minKw) {
          lastActive = look;
          cursor = look + 1;
          merged = true;
          break;
        }
        look += 1;
      }
      if (!merged) break;
    }
    const slice = readings.slice(index, lastActive + 1);
    events.push({
      start: readings[index].at,
      end: readings[lastActive].at,
      energy: round3(slice.reduce((sum, item) => sum + item.deltaKwh, 0)),
      peak: Math.max(...slice.map((item) => item.powerKw ?? 0)),
      count: slice.length,
    });
    index = lastActive + 1;
  }

  const priceRows = await sql<{ price_eur_per_kwh: string | number | null }>(
    "select price_eur_per_kwh from app_settings where id = 1",
  );
  const price = priceRows[0]?.price_eur_per_kwh == null ? null : Number(priceRows[0].price_eur_per_kwh);
  const movements = await listMovements({
    from: options.from ? new Date(options.from.getTime() - options.linkWindowMinutes * 60_000) : null,
    to: options.to ? new Date(options.to.getTime() + options.linkWindowMinutes * 60_000) : null,
  });
  const windowMs = options.linkWindowMinutes * 60_000;
  const priced = price != null && Number.isFinite(price) ? price : null;
  return events
    .map((event, index) => {
      const durationMinutes = Math.max(0, Math.round((event.end.getTime() - event.start.getTime()) / 60_000));
      const hours = durationMinutes / 60;
      const previousEnd = index > 0 ? events[index - 1]?.end ?? null : null;
      const correction = correctionForWindow(
        samples,
        event.start,
        previousEnd,
        durationMinutes,
        event.energy,
        options.minKw,
        priced,
      );
      return {
        event_key: `pe_${event.start.toISOString()}`,
        start_at: event.start.toISOString(),
        end_at: event.end.toISOString(),
        duration_minutes: durationMinutes,
        energy_kwh: event.energy,
        peak_power_kw: round3(event.peak),
        avg_power_kw: hours > 0 ? round3(event.energy / hours) : round3(event.peak),
        estimated_cost_eur: costEur(event.energy, priced),
        reading_count: event.count,
        linked_movements: movements.filter((movement) => overlaps(movement, event.start, event.end, windowMs)),
        ...correction,
      };
    })
    .filter((event) => {
      if (options.from && new Date(event.end_at) < options.from) return false;
      if (options.to && new Date(event.start_at) >= options.to) return false;
      return true;
    });
}

export async function loadPowerSamples(): Promise<PowerSample[]> {
  const rows = await sql<PowerReading>(
    `select recorded_at, power_kw, delta_kwh from readings order by recorded_at asc, created_at asc, id asc`,
  );
  return rows.map((row) => ({
    at: new Date(row.recorded_at),
    powerKw: row.power_kw == null ? null : Number(row.power_kw),
  }));
}

export function movementsToCsv(rows: CropMovement[], formatTime: (iso: string) => string): string {
  const cell = (value: string | number | null) => {
    if (value == null) return "";
    const textValue = typeof value === "number" ? String(value).replace(".", ",") : value;
    if (/[;"\n]/.test(textValue)) return `"${textValue.replace(/"/g, '""')}"`;
    return textValue;
  };
  const header = [
    "Richtung",
    "Zeitpunkt",
    "Marktfrucht",
    "Artikelnummer",
    "Netto_t",
    "Kunde_Lieferant",
    "Fahrzeug",
    "Belegnummer",
    "Vorgangsnummer",
    "Dokument_ID",
    "Zuordnung",
    "Ereignis_Start",
    "Ereignis_Ende",
    "Ereignis_kWh",
  ];
  const lines = [header.join(";")];
  for (const row of rows) {
    lines.push(
      [
        cell(row.direction),
        cell(formatTime(row.occurred_at)),
        cell(row.article_name),
        cell(row.article_number),
        cell(row.net_weight_t),
        cell(row.customer_supplier),
        cell(row.vehicle),
        cell(row.belegnummer),
        cell(row.vorgangs_nr),
        cell(row.dokument_id),
        cell(row.match_status),
        cell(row.power_event_start ? formatTime(row.power_event_start) : null),
        cell(row.power_event_end ? formatTime(row.power_event_end) : null),
        cell(row.power_event_energy_kwh),
      ].join(";"),
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
