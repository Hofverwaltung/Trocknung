import { randomUUID } from "node:crypto";
import { sql, withTx } from "./db";
import { consumptionDelta, costEur, finiteNumber, resolveEnergyKwh, round3 } from "./energy";
import { detectPowerEvents, listMovements, summarizeMovements } from "./movements";
import { loadEnergyPerTonne } from "./energy-stats";
import { HttpError } from "./http";
import { num } from "./format";
import {
  addBerlinDays,
  bucketLabel,
  bucketStart,
  nextBucket,
  resolveRange,
  startOfBerlinDay,
  startOfBerlinMonth,
  startOfBerlinWeek,
} from "./time";

export type Reading = {
  id: string;
  recordedAt: string;
  energyKwh: number;
  energyWh: number | null;
  powerKw: number | null;
  currentL1: number | null;
  currentL2: number | null;
  currentL3: number | null;
  voltageL1n: number | null;
  voltageL2n: number | null;
  voltageL3n: number | null;
  frequencyHz: number | null;
  meterName: string;
  slaveId: number | null;
  meterState: string;
  haveData: boolean | null;
  deltaKwh: number;
  source: "automatisch" | "manuell";
};

type Row = Record<string, unknown>;

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}

function mapReading(row: Row): Reading {
  return {
    id: String(row.id),
    recordedAt: iso(row.recorded_at),
    energyKwh: Number(row.energy_kwh),
    energyWh: row.energy_wh == null ? null : Number(row.energy_wh),
    powerKw: num(row.power_kw),
    currentL1: num(row.current_l1),
    currentL2: num(row.current_l2),
    currentL3: num(row.current_l3),
    voltageL1n: num(row.voltage_l1n),
    voltageL2n: num(row.voltage_l2n),
    voltageL3n: num(row.voltage_l3n),
    frequencyHz: num(row.frequency_hz),
    meterName: String(row.meter_name ?? ""),
    slaveId: row.slave_id == null ? null : Number(row.slave_id),
    meterState: String(row.meter_state ?? ""),
    haveData: row.have_data == null ? null : Boolean(row.have_data),
    deltaKwh: Number(row.delta_kwh),
    source: row.source === "manuell" ? "manuell" : "automatisch",
  };
}

const READING_COLUMNS = `id, recorded_at, energy_kwh, energy_wh, power_kw, current_l1, current_l2, current_l3,
  voltage_l1n, voltage_l2n, voltage_l3n, frequency_hz, meter_name, slave_id, meter_state, have_data, delta_kwh, source`;

function optionalNumber(value: unknown, label: string, min: number, max: number): number | null {
  if (value == null || value === "") return null;
  const parsed = finiteNumber(value);
  if (parsed == null) throw new HttpError(400, `${label} ist ungültig.`);
  if (parsed < min || parsed > max) throw new HttpError(400, `${label} liegt außerhalb des gültigen Bereichs.`);
  return parsed;
}

function optionalText(value: unknown, max: number): string {
  if (value == null) return "";
  if (typeof value !== "string") throw new HttpError(400, "Ein Textfeld ist ungültig.");
  const text = value.trim();
  if (text.length > max) throw new HttpError(400, "Ein Textfeld ist zu lang.");
  return text;
}

export type ParsedReading = {
  recordedAt: Date;
  energyKwh: number;
  energyWh: number | null;
  powerKw: number | null;
  currentL1: number | null;
  currentL2: number | null;
  currentL3: number | null;
  voltageL1n: number | null;
  voltageL2n: number | null;
  voltageL3n: number | null;
  frequencyHz: number | null;
  meterName: string;
  slaveId: number | null;
  meterState: string;
  haveData: boolean | null;
  source: "automatisch" | "manuell";
};

export function parseReadingBody(body: Record<string, unknown>, source: "automatisch" | "manuell", now = new Date()): ParsedReading {
  const energy = resolveEnergyKwh(body);
  if (!energy) throw new HttpError(400, "energy_kwh oder energy_wh ist erforderlich.");
  let recordedAt = now;
  if (body.recorded_at != null && body.recorded_at !== "") {
    if (typeof body.recorded_at !== "string") throw new HttpError(400, "recorded_at muss ein ISO-8601-Zeitstempel sein.");
    const parsed = new Date(body.recorded_at);
    if (Number.isNaN(parsed.getTime())) throw new HttpError(400, "recorded_at ist kein gültiger Zeitstempel.");
    recordedAt = parsed;
  }
  const slave = body.slave_id == null || body.slave_id === "" ? null : finiteNumber(body.slave_id);
  if (body.slave_id != null && body.slave_id !== "" && (slave == null || !Number.isInteger(slave))) {
    throw new HttpError(400, "slave_id ist ungültig.");
  }
  let haveData: boolean | null = null;
  if (typeof body.have_data === "boolean") haveData = body.have_data;
  else if (body.have_data != null && body.have_data !== "") throw new HttpError(400, "have_data ist ungültig.");

  return {
    recordedAt,
    energyKwh: energy.energyKwh,
    energyWh: energy.energyWh,
    powerKw: optionalNumber(body.power_kw, "power_kw", 0, 10_000),
    currentL1: optionalNumber(body.current_l1, "current_l1", 0, 10_000),
    currentL2: optionalNumber(body.current_l2, "current_l2", 0, 10_000),
    currentL3: optionalNumber(body.current_l3, "current_l3", 0, 10_000),
    voltageL1n: optionalNumber(body.voltage_l1n, "voltage_l1n", 0, 1_000),
    voltageL2n: optionalNumber(body.voltage_l2n, "voltage_l2n", 0, 1_000),
    voltageL3n: optionalNumber(body.voltage_l3n, "voltage_l3n", 0, 1_000),
    frequencyHz: optionalNumber(body.frequency_hz, "frequency_hz", 0, 100),
    meterName: optionalText(body.name, 80),
    slaveId: slave,
    meterState: optionalText(body.state, 40),
    haveData,
    source,
  };
}

async function previousEnergy(recordedAt: Date, createdAt: Date, id: string): Promise<number | null> {
  const rows = await sql<{ energy_kwh: string | number }>(
    `select energy_kwh from readings
     where recorded_at < $1
        or (recorded_at = $1 and created_at < $2)
        or (recorded_at = $1 and created_at = $2 and id < $3)
     order by recorded_at desc, created_at desc, id desc
     limit 1`,
    [recordedAt.toISOString(), createdAt.toISOString(), id],
  );
  return rows[0] ? Number(rows[0].energy_kwh) : null;
}

async function recomputeFrom(recordedAt: Date, createdAt: Date, id: string): Promise<void> {
  const rows = await sql<{ id: string; recorded_at: string | Date; created_at: string | Date; energy_kwh: string | number }>(
    `select id, recorded_at, created_at, energy_kwh from readings
     where recorded_at > $1
        or (recorded_at = $1 and created_at > $2)
        or (recorded_at = $1 and created_at = $2 and id >= $3)
     order by recorded_at asc, created_at asc, id asc`,
    [recordedAt.toISOString(), createdAt.toISOString(), id],
  );
  for (const row of rows) {
    const at = new Date(row.recorded_at);
    const created = new Date(row.created_at);
    const previous = await previousEnergy(at, created, row.id);
    const delta = consumptionDelta(previous, Number(row.energy_kwh));
    await sql("update readings set delta_kwh = $2 where id = $1", [row.id, delta]);
  }
}

export async function insertReading(parsed: ParsedReading): Promise<{ id: string; deltaKwh: number; reading: Reading }> {
  return withTx(async () => {
    const id = randomUUID();
    const createdAt = new Date();
    await sql(
      `insert into readings (
         id, recorded_at, energy_kwh, energy_wh, power_kw, current_l1, current_l2, current_l3,
         voltage_l1n, voltage_l2n, voltage_l3n, frequency_hz, meter_name, slave_id, meter_state,
         have_data, delta_kwh, source, created_at
       ) values (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,0,$17,$18
       )`,
      [
        id,
        parsed.recordedAt.toISOString(),
        parsed.energyKwh,
        parsed.energyWh,
        parsed.powerKw,
        parsed.currentL1,
        parsed.currentL2,
        parsed.currentL3,
        parsed.voltageL1n,
        parsed.voltageL2n,
        parsed.voltageL3n,
        parsed.frequencyHz,
        parsed.meterName,
        parsed.slaveId,
        parsed.meterState,
        parsed.haveData,
        parsed.source,
        createdAt.toISOString(),
      ],
    );
    await recomputeFrom(parsed.recordedAt, createdAt, id);
    const saved = await sql<Row>(`select ${READING_COLUMNS} from readings where id = $1`, [id]);
    const reading = mapReading(saved[0]);
    return { id, deltaKwh: reading.deltaKwh, reading };
  });
}

export async function latestReading(): Promise<Reading | null> {
  const rows = await sql<Row>(
    `select ${READING_COLUMNS} from readings order by recorded_at desc, created_at desc, id desc limit 1`,
  );
  return rows[0] ? mapReading(rows[0]) : null;
}

async function latestElectricalReading(): Promise<Reading | null> {
  const rows = await sql<Row>(
    `select ${READING_COLUMNS} from readings
     where power_kw is not null
        or current_l1 is not null or current_l2 is not null or current_l3 is not null
        or voltage_l1n is not null or voltage_l2n is not null or voltage_l3n is not null
        or frequency_hz is not null
     order by recorded_at desc, created_at desc, id desc
     limit 1`,
  );
  return rows[0] ? mapReading(rows[0]) : null;
}

export async function countReadings(): Promise<number> {
  const rows = await sql<{ n: string | number }>("select count(*)::int as n from readings");
  return Number(rows[0]?.n ?? 0);
}

async function sumDelta(from: Date, to: Date): Promise<number> {
  const rows = await sql<{ total: string | number | null }>(
    "select coalesce(sum(delta_kwh), 0) as total from readings where recorded_at >= $1 and recorded_at < $2",
    [from.toISOString(), to.toISOString()],
  );
  return round3(Number(rows[0]?.total ?? 0));
}

export type Settings = {
  priceEurPerKwh: number | null;
  priceInputUnit: "eur" | "ct";
};

export async function getSettings(): Promise<Settings> {
  const rows = await sql<{ price_eur_per_kwh: string | number | null; price_input_unit: string }>(
    "select price_eur_per_kwh, price_input_unit from app_settings where id = 1",
  );
  const price = rows[0]?.price_eur_per_kwh == null ? null : Number(rows[0].price_eur_per_kwh);
  return {
    priceEurPerKwh: price != null && Number.isFinite(price) ? price : null,
    priceInputUnit: rows[0]?.price_input_unit === "ct" ? "ct" : "eur",
  };
}

export async function saveSettings(price: number | null, unit: "eur" | "ct"): Promise<Settings> {
  if (price != null && (price < 0 || price > 5)) throw new HttpError(400, "Der Strompreis liegt außerhalb des gültigen Bereichs.");
  await sql(
    "update app_settings set price_eur_per_kwh = $1, price_input_unit = $2, updated_at = now() where id = 1",
    [price, unit],
  );
  return getSettings();
}

const STALE_MS = 5 * 60_000;

async function cropOverview(now: Date) {
  const from = addBerlinDays(startOfBerlinDay(now), -30);
  const movements = await listMovements({ from, to: addBerlinDays(startOfBerlinDay(now), 1) });
  const events = await detectPowerEvents({
    from,
    to: addBerlinDays(startOfBerlinDay(now), 1),
    minKw: 1,
    gapMinutes: 30,
    linkWindowMinutes: 180,
  });
  return {
    empty: movements.length === 0 && events.length === 0,
    summary: summarizeMovements(movements),
    recent: movements.slice(0, 5),
    latestEvent: events.at(-1) ?? null,
    energy: (await loadEnergyPerTonne({})).overall,
  };
}

export async function overview(now = new Date()) {
  const latest = await latestReading();
  const electrical = await latestElectricalReading();
  const settings = await getSettings();
  const todayStart = startOfBerlinDay(now);
  const tomorrow = addBerlinDays(todayStart, 1);
  const yesterdayStart = addBerlinDays(todayStart, -1);
  const weekStart = startOfBerlinWeek(now);
  const monthStart = startOfBerlinMonth(now);
  const periods = {
    heute: await sumDelta(todayStart, tomorrow),
    gestern: await sumDelta(yesterdayStart, todayStart),
    woche: await sumDelta(weekStart, tomorrow),
    monat: await sumDelta(monthStart, tomorrow),
  };
  const ageMs = latest ? now.getTime() - new Date(latest.recordedAt).getTime() : null;
  const online = ageMs != null && ageMs <= STALE_MS && latest?.meterState !== "offline";
  return {
    empty: latest == null,
    online,
    stale: latest != null && !online,
    latest,
    electrical,
    ageMs,
    priceEurPerKwh: settings.priceEurPerKwh,
    crops: await cropOverview(now),
    consumption: {
      heute: { kwh: periods.heute, costEur: costEur(periods.heute, settings.priceEurPerKwh) },
      gestern: { kwh: periods.gestern, costEur: costEur(periods.gestern, settings.priceEurPerKwh) },
      woche: { kwh: periods.woche, costEur: costEur(periods.woche, settings.priceEurPerKwh) },
      monat: { kwh: periods.monat, costEur: costEur(periods.monat, settings.priceEurPerKwh) },
    },
  };
}

export async function series(period: string, now: Date, customFrom?: string | null, customTo?: string | null) {
  const range = resolveRange(period, now, customFrom, customTo);
  const rows = await sql<Row>(
    `select ${READING_COLUMNS} from readings
     where recorded_at >= $1 and recorded_at < $2
     order by recorded_at asc, created_at asc, id asc`,
    [range.from.toISOString(), range.to.toISOString()],
  );
  const readings = rows.map(mapReading);
  const power = readings
    .filter((reading) => reading.powerKw != null)
    .map((reading) => ({ t: reading.recordedAt, kw: reading.powerKw as number }));

  const buckets = new Map<string, { start: string; label: string; kwh: number }>();
  for (let cursor = bucketStart(range.from, range.bucket); cursor < range.to; cursor = nextBucket(cursor, range.bucket)) {
    buckets.set(cursor.toISOString(), { start: cursor.toISOString(), label: bucketLabel(cursor, range.bucket), kwh: 0 });
  }
  for (const reading of readings) {
    const start = bucketStart(new Date(reading.recordedAt), range.bucket).toISOString();
    const bucket = buckets.get(start);
    if (bucket) bucket.kwh = round3(bucket.kwh + reading.deltaKwh);
  }
  return {
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    bucket: range.bucket,
    power,
    consumption: [...buckets.values()],
  };
}

export async function listReadings(options: {
  from?: Date | null;
  to?: Date | null;
  page: number;
  pageSize: number;
}): Promise<{ rows: Reading[]; total: number; page: number; pageSize: number }> {
  const pageSize = Math.min(100, Math.max(1, options.pageSize));
  const page = Math.max(1, options.page);
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (options.from) {
    params.push(options.from.toISOString());
    clauses.push(`recorded_at >= $${params.length}`);
  }
  if (options.to) {
    params.push(options.to.toISOString());
    clauses.push(`recorded_at < $${params.length}`);
  }
  const where = clauses.length ? `where ${clauses.join(" and ")}` : "";
  const totalRows = await sql<{ n: string | number }>(`select count(*)::int as n from readings ${where}`, params);
  const total = Number(totalRows[0]?.n ?? 0);
  params.push(pageSize, (page - 1) * pageSize);
  const rows = await sql<Row>(
    `select ${READING_COLUMNS} from readings ${where}
     order by recorded_at desc, created_at desc, id desc
     limit $${params.length - 1} offset $${params.length}`,
    params,
  );
  return { rows: rows.map(mapReading), total, page, pageSize };
}

export async function readingsForExport(from?: Date | null, to?: Date | null): Promise<Reading[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (from) {
    params.push(from.toISOString());
    clauses.push(`recorded_at >= $${params.length}`);
  }
  if (to) {
    params.push(to.toISOString());
    clauses.push(`recorded_at < $${params.length}`);
  }
  const where = clauses.length ? `where ${clauses.join(" and ")}` : "";
  const rows = await sql<Row>(
    `select ${READING_COLUMNS} from readings ${where}
     order by recorded_at asc, created_at asc, id asc
     limit 20000`,
    params,
  );
  return rows.map(mapReading);
}
