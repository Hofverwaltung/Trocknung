import { withUserOrIngest, json } from "@/lib/guard";
import { listMovements, movementsToCsv, summarizeMovements, upsertMovement } from "@/lib/movements";
import { computeEnergyPerTonne, loadEventCorrections } from "@/lib/energy-stats";
import { sql } from "@/lib/db";
import { formatBerlin, parseIso } from "@/lib/time";
import { HttpError, readJson } from "@/lib/http";

function filters(url: URL) {
  return {
    from: parseIso(url.searchParams.get("from")),
    to: parseIso(url.searchParams.get("to")),
    direction: url.searchParams.get("direction"),
    article: url.searchParams.get("article"),
    match_status: url.searchParams.get("match_status"),
  };
}

export async function GET(request: Request) {
  return withUserOrIngest(request, async () => {
    const url = new URL(request.url);
    const movements = await listMovements(filters(url));
    if (url.searchParams.get("format") === "csv") {
      return new Response(movementsToCsv(movements, formatBerlin), {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="trocknung-marktfruechte.csv"',
          "cache-control": "private, no-store",
        },
      });
    }
    const priceRows = await sql<{ price_eur_per_kwh: string | number | null }>(
      "select price_eur_per_kwh from app_settings where id = 1",
    );
    const price = priceRows[0]?.price_eur_per_kwh == null ? null : Number(priceRows[0].price_eur_per_kwh);
    const priced = price != null && Number.isFinite(price) ? price : null;
    const energy = computeEnergyPerTonne(
      movements,
      priced,
      {
        direction: url.searchParams.get("direction"),
        article: url.searchParams.get("article"),
      },
      await loadEventCorrections(movements, priced),
    );
    const ratios = new Map(
      energy.events.flatMap((event) => event.movements.map((movement) => [movement.id, movement] as const)),
    );
    return json({
      movements: movements.map((movement) => ({
        ...movement,
        kwh_per_t: ratios.get(movement.id)?.kwh_per_t ?? null,
        eur_per_t: ratios.get(movement.id)?.eur_per_t ?? null,
        allocated_energy_kwh: ratios.get(movement.id)?.allocated_energy_kwh ?? null,
        allocated_net_energy_kwh: ratios.get(movement.id)?.allocated_net_energy_kwh ?? null,
        gross_kwh_per_t: ratios.get(movement.id)?.gross_kwh_per_t ?? null,
        gross_eur_per_t: ratios.get(movement.id)?.gross_eur_per_t ?? null,
        net_kwh_per_t: ratios.get(movement.id)?.net_kwh_per_t ?? null,
        net_eur_per_t: ratios.get(movement.id)?.net_eur_per_t ?? null,
        net_energy_kwh: ratios.get(movement.id)?.allocated_net_energy_kwh ?? null,
        baseline_power_kw: ratios.get(movement.id)?.baseline_power_kw ?? null,
        baseline_energy_kwh: ratios.get(movement.id)?.baseline_energy_kwh ?? null,
      })),
      summary: { ...summarizeMovements(movements), energy_per_tonne: energy.overall },
    });
  });
}

export async function POST(request: Request) {
  return withUserOrIngest(request, async () => {
    const body = await readJson(request, 200_000);
    const items = Array.isArray(body.movements) ? body.movements : [body];
    if (items.length === 0) throw new HttpError(400, "Es wurde keine Bewegung übergeben.");
    if (items.length > 500) throw new HttpError(400, "Es können höchstens 500 Bewegungen auf einmal gespeichert werden.");
    const results = [];
    for (const item of items) {
      if (typeof item !== "object" || item == null || Array.isArray(item)) {
        throw new HttpError(400, "Jede Bewegung muss ein JSON-Objekt sein.");
      }
      results.push(await upsertMovement(item as Record<string, unknown>));
    }
    const created = results.filter((item) => item.created).length;
    return json(
      {
        created,
        updated: results.length - created,
        movements: results.map((item) => item.movement),
      },
      created === results.length ? 201 : 200,
    );
  });
}
