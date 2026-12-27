import { costEur, round3 } from "./energy";
import { detectPowerEvents, listMovements, loadPowerSamples, type CropMovement, type Direction } from "./movements";
import { sql } from "./db";
import { correctionForWindow, type BaselineCorrection } from "./baseline";

export type EnergySlice = {
  net_weight_t: number;
  energy_kwh: number;
  cost_eur: number | null;
  kwh_per_t: number | null;
  eur_per_t: number | null;
  movement_count: number;
  gross_energy_kwh: number;
  gross_kwh_per_t: number | null;
  gross_eur_per_t: number | null;
  net_energy_kwh: number;
  net_cost_eur: number | null;
  net_kwh_per_t: number | null;
  net_eur_per_t: number | null;
  baseline_energy_kwh: number;
};

export type DirectionStats = EnergySlice & {
  event_count: number;
};

export type ArticleStats = {
  article_name: string;
  total: EnergySlice;
  eingang: EnergySlice;
  ausgang: EnergySlice;
};

export type EnergyEventStats = {
  event_key: string;
  start_at: string | null;
  end_at: string | null;
  duration_minutes: number | null;
  energy_kwh: number;
  cost_eur: number | null;
  net_weight_t: number;
  kwh_per_t: number | null;
  eur_per_t: number | null;
  gross_energy_kwh: number;
  gross_kwh_per_t: number | null;
  gross_eur_per_t: number | null;
  net_energy_kwh: number;
  net_cost_eur: number | null;
  net_kwh_per_t: number | null;
  net_eur_per_t: number | null;
  baseline_power_kw: number;
  baseline_energy_kwh: number;
  baseline_reading_count: number;
  directions: Direction[];
  articles: string[];
  movements: Array<
    CropMovement & {
      allocated_energy_kwh: number;
      allocated_net_energy_kwh: number;
      kwh_per_t: number | null;
      eur_per_t: number | null;
      gross_kwh_per_t: number | null;
      gross_eur_per_t: number | null;
      net_kwh_per_t: number | null;
      net_eur_per_t: number | null;
      baseline_power_kw: number;
      baseline_energy_kwh: number;
    }
  >;
};

export type EnergyPerTonneStats = {
  electricity_price_eur_per_kwh: number | null;
  overall: {
    event_count: number;
    movement_count: number;
    unmatched_movement_count: number;
    total_net_weight_t: number;
    total_energy_kwh: number;
    total_cost_eur: number | null;
    kwh_per_t: number | null;
    eur_per_t: number | null;
    min_kwh_per_t: number | null;
    max_kwh_per_t: number | null;
    gross_energy_kwh: number;
    gross_kwh_per_t: number | null;
    gross_eur_per_t: number | null;
    net_energy_kwh: number;
    net_cost_eur: number | null;
    net_kwh_per_t: number | null;
    net_eur_per_t: number | null;
    baseline_energy_kwh: number;
  };
  by_direction: {
    eingang: DirectionStats;
    ausgang: DirectionStats;
  };
  by_article: ArticleStats[];
  events: EnergyEventStats[];
};

function roundRatio(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function kwhPerTonne(energy: number, tonnes: number): number | null {
  if (!(tonnes > 0) || !Number.isFinite(energy)) return null;
  return roundRatio(energy / tonnes);
}

function eurPerTonne(kwh: number | null, price: number | null): number | null {
  if (kwh == null || price == null || !Number.isFinite(price)) return null;
  return Math.round(kwh * price * 1000) / 1000;
}

function emptySlice(): EnergySlice {
  return {
    net_weight_t: 0,
    energy_kwh: 0,
    cost_eur: null,
    kwh_per_t: null,
    eur_per_t: null,
    movement_count: 0,
    gross_energy_kwh: 0,
    gross_kwh_per_t: null,
    gross_eur_per_t: null,
    net_energy_kwh: 0,
    net_cost_eur: null,
    net_kwh_per_t: null,
    net_eur_per_t: null,
    baseline_energy_kwh: 0,
  };
}

function finishSlice(slice: EnergySlice, price: number | null): EnergySlice {
  const grossKwh = kwhPerTonne(slice.gross_energy_kwh, slice.net_weight_t);
  const netKwh = kwhPerTonne(slice.net_energy_kwh, slice.net_weight_t);
  return {
    net_weight_t: round3(slice.net_weight_t),
    energy_kwh: round3(slice.gross_energy_kwh),
    cost_eur: costEur(slice.gross_energy_kwh, price),
    kwh_per_t: grossKwh,
    eur_per_t: eurPerTonne(grossKwh, price),
    movement_count: slice.movement_count,
    gross_energy_kwh: round3(slice.gross_energy_kwh),
    gross_kwh_per_t: grossKwh,
    gross_eur_per_t: eurPerTonne(grossKwh, price),
    net_energy_kwh: round3(slice.net_energy_kwh),
    net_cost_eur: costEur(slice.net_energy_kwh, price),
    net_kwh_per_t: netKwh,
    net_eur_per_t: eurPerTonne(netKwh, price),
    baseline_energy_kwh: round3(slice.baseline_energy_kwh),
  };
}

export function isMatchedForStats(movement: CropMovement): boolean {
  return (
    movement.power_event_energy_kwh != null &&
    movement.power_event_energy_kwh > 0 &&
    movement.net_weight_t > 0
  );
}

export function powerEventGroupKey(movement: CropMovement): string {
  if (movement.power_event_start && movement.power_event_end) {
    return `${movement.power_event_start}__${movement.power_event_end}`;
  }
  return `movement:${movement.id}`;
}

function matchesFilter(movement: CropMovement, direction?: string | null, article?: string | null): boolean {
  if (direction === "eingang" || direction === "ausgang") {
    if (movement.direction !== direction) return false;
  }
  if (article && !movement.article_name.toLowerCase().includes(article.toLowerCase())) return false;
  return true;
}

export function computeEnergyPerTonne(
  movements: CropMovement[],
  price: number | null,
  filters: { direction?: string | null; article?: string | null } = {},
  corrections: Map<string, BaselineCorrection> = new Map(),
): EnergyPerTonneStats {
  const groups = new Map<string, CropMovement[]>();
  for (const movement of movements) {
    if (!isMatchedForStats(movement)) continue;
    const key = powerEventGroupKey(movement);
    const list = groups.get(key) ?? [];
    list.push(movement);
    groups.set(key, list);
  }

  const events: EnergyEventStats[] = [];
  const allocated: Array<{
    movement: CropMovement;
    energy: number;
    netEnergy: number;
    baselineEnergy: number;
    eventKey: string;
  }> = [];

  for (const [key, group] of groups) {
    const energy = group.find((item) => item.power_event_energy_kwh != null)?.power_event_energy_kwh ?? 0;
    const correction = corrections.get(key);
    const netEnergy = correction?.net_energy_kwh ?? energy;
    const baselineEnergy = correction?.baseline_energy_kwh ?? 0;
    const totalWeight = group.reduce((sum, item) => sum + item.net_weight_t, 0);
    const start = group.map((item) => item.power_event_start).find(Boolean) ?? null;
    const end = group.map((item) => item.power_event_end).find(Boolean) ?? null;
    const duration =
      start && end ? Math.max(0, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60_000)) : null;
    const eventKwhPerT = kwhPerTonne(energy, totalWeight);
    const eventNetKwhPerT = kwhPerTonne(netEnergy, totalWeight);
    const annotated = group.map((movement) => {
      const share = totalWeight > 0 ? (movement.net_weight_t / totalWeight) * energy : 0;
      const netShare = totalWeight > 0 ? (movement.net_weight_t / totalWeight) * netEnergy : 0;
      allocated.push({ movement, energy: share, netEnergy: netShare, baselineEnergy: totalWeight > 0 ? (movement.net_weight_t / totalWeight) * baselineEnergy : 0, eventKey: key });
      return {
        ...movement,
        allocated_energy_kwh: round3(share),
        allocated_net_energy_kwh: round3(netShare),
        kwh_per_t: eventKwhPerT,
        eur_per_t: eurPerTonne(eventKwhPerT, price),
        gross_kwh_per_t: eventKwhPerT,
        gross_eur_per_t: eurPerTonne(eventKwhPerT, price),
        net_kwh_per_t: eventNetKwhPerT,
        net_eur_per_t: eurPerTonne(eventNetKwhPerT, price),
        baseline_power_kw: correction?.baseline_power_kw ?? 0,
        baseline_energy_kwh: correction?.baseline_energy_kwh ?? 0,
      };
    });
    events.push({
      event_key: key,
      start_at: start,
      end_at: end,
      duration_minutes: duration,
      energy_kwh: round3(energy),
      cost_eur: costEur(energy, price),
      net_weight_t: round3(totalWeight),
      kwh_per_t: eventKwhPerT,
      eur_per_t: eurPerTonne(eventKwhPerT, price),
      gross_energy_kwh: round3(energy),
      gross_kwh_per_t: eventKwhPerT,
      gross_eur_per_t: eurPerTonne(eventKwhPerT, price),
      net_energy_kwh: round3(netEnergy),
      net_cost_eur: correction?.net_estimated_cost_eur ?? costEur(netEnergy, price),
      net_kwh_per_t: eventNetKwhPerT,
      net_eur_per_t: eurPerTonne(eventNetKwhPerT, price),
      baseline_power_kw: correction?.baseline_power_kw ?? 0,
      baseline_energy_kwh: correction?.baseline_energy_kwh ?? 0,
      baseline_reading_count: correction?.baseline_reading_count ?? 0,
      directions: [...new Set(group.map((item) => item.direction))],
      articles: [...new Set(group.map((item) => item.article_name))],
      movements: annotated,
    });
  }

  events.sort((a, b) => String(a.start_at ?? a.event_key).localeCompare(String(b.start_at ?? b.event_key)));

  const included = allocated.filter((item) => matchesFilter(item.movement, filters.direction, filters.article));
  const unmatched = movements.filter(
    (movement) => !isMatchedForStats(movement) && matchesFilter(movement, filters.direction, filters.article),
  ).length;

  const overallSlice = emptySlice();
  const includedEvents = new Set<string>();
  const eventRatios: number[] = [];
  for (const item of included) {
    overallSlice.net_weight_t += item.movement.net_weight_t;
    overallSlice.energy_kwh += item.energy;
    overallSlice.gross_energy_kwh += item.energy;
    overallSlice.net_energy_kwh += item.netEnergy;
    overallSlice.baseline_energy_kwh += item.baselineEnergy;
    overallSlice.movement_count += 1;
    includedEvents.add(item.eventKey);
  }
  for (const event of events) {
    if (!includedEvents.has(event.event_key) || event.net_kwh_per_t == null) continue;
    const visible = event.movements.filter((movement) => matchesFilter(movement, filters.direction, filters.article));
    if (visible.length === 0) continue;
    eventRatios.push(event.net_kwh_per_t);
  }

  const byDirection = {
    eingang: { ...emptySlice(), event_count: 0 },
    ausgang: { ...emptySlice(), event_count: 0 },
  };
  const directionEvents = { eingang: new Set<string>(), ausgang: new Set<string>() };
  for (const item of included) {
    const bucket = byDirection[item.movement.direction];
    bucket.net_weight_t += item.movement.net_weight_t;
    bucket.energy_kwh += item.energy;
    bucket.gross_energy_kwh += item.energy;
    bucket.net_energy_kwh += item.netEnergy;
    bucket.baseline_energy_kwh += item.baselineEnergy;
    bucket.movement_count += 1;
    directionEvents[item.movement.direction].add(item.eventKey);
  }

  const articles = new Map<string, { total: EnergySlice; eingang: EnergySlice; ausgang: EnergySlice }>();
  for (const item of included) {
    const current = articles.get(item.movement.article_name) ?? {
      total: emptySlice(),
      eingang: emptySlice(),
      ausgang: emptySlice(),
    };
    for (const slice of [current.total, current[item.movement.direction]]) {
      slice.net_weight_t += item.movement.net_weight_t;
      slice.energy_kwh += item.energy;
      slice.gross_energy_kwh += item.energy;
      slice.net_energy_kwh += item.netEnergy;
      slice.baseline_energy_kwh += item.baselineEnergy;
      slice.movement_count += 1;
    }
    articles.set(item.movement.article_name, current);
  }

  const overallFinished = finishSlice(overallSlice, price);
  return {
    electricity_price_eur_per_kwh: price,
    overall: {
      event_count: includedEvents.size,
      movement_count: overallFinished.movement_count,
      unmatched_movement_count: unmatched,
      total_net_weight_t: overallFinished.net_weight_t,
      total_energy_kwh: overallFinished.gross_energy_kwh,
      total_cost_eur: overallFinished.cost_eur,
      kwh_per_t: overallFinished.gross_kwh_per_t,
      eur_per_t: overallFinished.gross_eur_per_t,
      min_kwh_per_t: eventRatios.length ? Math.min(...eventRatios) : null,
      max_kwh_per_t: eventRatios.length ? Math.max(...eventRatios) : null,
      gross_energy_kwh: overallFinished.gross_energy_kwh,
      gross_kwh_per_t: overallFinished.gross_kwh_per_t,
      gross_eur_per_t: overallFinished.gross_eur_per_t,
      net_energy_kwh: overallFinished.net_energy_kwh,
      net_cost_eur: overallFinished.net_cost_eur,
      net_kwh_per_t: overallFinished.net_kwh_per_t,
      net_eur_per_t: overallFinished.net_eur_per_t,
      baseline_energy_kwh: overallFinished.baseline_energy_kwh,
    },
    by_direction: {
      eingang: { ...finishSlice(byDirection.eingang, price), event_count: directionEvents.eingang.size },
      ausgang: { ...finishSlice(byDirection.ausgang, price), event_count: directionEvents.ausgang.size },
    },
    by_article: [...articles.entries()]
      .map(([article_name, slices]) => ({
        article_name,
        total: finishSlice(slices.total, price),
        eingang: finishSlice(slices.eingang, price),
        ausgang: finishSlice(slices.ausgang, price),
      }))
      .sort((a, b) => b.total.net_weight_t - a.total.net_weight_t || a.article_name.localeCompare(b.article_name, "de")),
    events: events
      .filter((event) => event.movements.some((movement) => matchesFilter(movement, filters.direction, filters.article)))
      .map((event) => ({
        ...event,
        movements: event.movements.filter((movement) => matchesFilter(movement, filters.direction, filters.article)),
      })),
  };
}

export async function loadEnergyPerTonne(options: {
  from?: Date | null;
  to?: Date | null;
  direction?: string | null;
  article?: string | null;
}): Promise<EnergyPerTonneStats> {
  const movements = await listMovements({ from: options.from, to: options.to });
  const priceRows = await sql<{ price_eur_per_kwh: string | number | null }>(
    "select price_eur_per_kwh from app_settings where id = 1",
  );
  const price = priceRows[0]?.price_eur_per_kwh == null ? null : Number(priceRows[0].price_eur_per_kwh);
  const priced = price != null && Number.isFinite(price) ? price : null;
  return computeEnergyPerTonne(
    movements,
    priced,
    {
      direction: options.direction,
      article: options.article,
    },
    await loadEventCorrections(movements, priced),
  );
}

export async function loadEventCorrections(
  movements: CropMovement[],
  price: number | null,
): Promise<Map<string, BaselineCorrection>> {
  const samples = await loadPowerSamples();
  const detected = await detectPowerEvents({ minKw: 1, gapMinutes: 30, linkWindowMinutes: 180 });
  const corrections = new Map<string, BaselineCorrection>();
  for (const event of detected) {
    corrections.set(`${event.start_at}__${event.end_at}`, {
      baseline_power_kw: event.baseline_power_kw,
      baseline_reading_count: event.baseline_reading_count,
      baseline_energy_kwh: event.baseline_energy_kwh,
      net_energy_kwh: event.net_energy_kwh,
      net_estimated_cost_eur: event.net_estimated_cost_eur,
    });
  }
  for (const movement of movements) {
    if (!movement.power_event_start || !movement.power_event_end || movement.power_event_energy_kwh == null) continue;
    const key = `${movement.power_event_start}__${movement.power_event_end}`;
    if (corrections.has(key)) {
      const existing = corrections.get(key);
      if (existing) {
        corrections.set(key, {
          ...existing,
          net_energy_kwh: Math.max(0, round3(movement.power_event_energy_kwh - existing.baseline_energy_kwh)),
          net_estimated_cost_eur: costEur(
            Math.max(0, movement.power_event_energy_kwh - existing.baseline_energy_kwh),
            price,
          ),
        });
      }
      continue;
    }
    const start = new Date(movement.power_event_start);
    const end = new Date(movement.power_event_end);
    const previous = [...detected].reverse().find((event) => new Date(event.end_at).getTime() < start.getTime());
    const duration = Math.max(0, Math.round((end.getTime() - start.getTime()) / 60_000));
    corrections.set(
      key,
      correctionForWindow(
        samples,
        start,
        previous ? new Date(previous.end_at) : null,
        duration,
        movement.power_event_energy_kwh,
        1,
        price,
      ),
    );
  }
  return corrections;
}

export function energyStatsToCsv(stats: EnergyPerTonneStats, formatTime: (iso: string) => string): string {
  const cell = (value: string | number | null) => {
    if (value == null) return "";
    const textValue = typeof value === "number" ? String(value).replace(".", ",") : value;
    if (/[;"\n]/.test(textValue)) return `"${textValue.replace(/"/g, '""')}"`;
    return textValue;
  };
  const lines = [
    "Bereich;Name;Richtung;Tonnen;Brutto_kWh;Grundlast_kWh;Netto_kWh;Kosten_EUR;Brutto_kWh_pro_t;Netto_kWh_pro_t;Netto_EUR_pro_t;Vorgaenge",
    [
      "Gesamt",
      "",
      "",
      cell(stats.overall.total_net_weight_t),
      cell(stats.overall.gross_energy_kwh),
      cell(stats.overall.baseline_energy_kwh),
      cell(stats.overall.net_energy_kwh),
      cell(stats.overall.net_cost_eur),
      cell(stats.overall.gross_kwh_per_t),
      cell(stats.overall.net_kwh_per_t),
      cell(stats.overall.net_eur_per_t),
      cell(stats.overall.movement_count),
    ].join(";"),
  ];
  for (const [direction, slice] of Object.entries(stats.by_direction)) {
    lines.push(
      [
        "Richtung",
        direction,
        direction,
        cell(slice.net_weight_t),
        cell(slice.gross_energy_kwh),
        cell(slice.baseline_energy_kwh),
        cell(slice.net_energy_kwh),
        cell(slice.net_cost_eur),
        cell(slice.gross_kwh_per_t),
        cell(slice.net_kwh_per_t),
        cell(slice.net_eur_per_t),
        cell(slice.movement_count),
      ].join(";"),
    );
  }
  for (const article of stats.by_article) {
    lines.push(
      [
        "Marktfrucht",
        article.article_name,
        "gesamt",
        cell(article.total.net_weight_t),
        cell(article.total.gross_energy_kwh),
        cell(article.total.baseline_energy_kwh),
        cell(article.total.net_energy_kwh),
        cell(article.total.net_cost_eur),
        cell(article.total.gross_kwh_per_t),
        cell(article.total.net_kwh_per_t),
        cell(article.total.net_eur_per_t),
        cell(article.total.movement_count),
      ].join(";"),
    );
  }
  lines.push("");
  lines.push("Ereignis;Start;Ende;Dauer_min;Tonnen;Brutto_kWh;Grundlast_kW;Grundlast_kWh;Netto_kWh;Netto_kWh_pro_t;Netto_EUR_pro_t;Richtungen;Marktfruechte;Belege");
  for (const event of stats.events) {
    lines.push(
      [
        cell(event.event_key),
        cell(event.start_at ? formatTime(event.start_at) : null),
        cell(event.end_at ? formatTime(event.end_at) : null),
        cell(event.duration_minutes),
        cell(event.net_weight_t),
        cell(event.gross_energy_kwh),
        cell(event.baseline_power_kw),
        cell(event.baseline_energy_kwh),
        cell(event.net_energy_kwh),
        cell(event.net_kwh_per_t),
        cell(event.net_eur_per_t),
        cell(event.directions.join(",")),
        cell(event.articles.join(",")),
        cell(event.movements.map((item) => item.belegnummer ?? item.dokument_id ?? item.id).join(",")),
      ].join(";"),
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
