import { withUserOrIngest, json } from "@/lib/guard";
import { energyStatsToCsv, loadEnergyPerTonne } from "@/lib/energy-stats";
import { formatBerlin, parseIso } from "@/lib/time";

export async function GET(request: Request) {
  return withUserOrIngest(request, async () => {
    const url = new URL(request.url);
    const stats = await loadEnergyPerTonne({
      from: parseIso(url.searchParams.get("from")),
      to: parseIso(url.searchParams.get("to")),
      direction: url.searchParams.get("direction"),
      article: url.searchParams.get("article"),
    });
    if (url.searchParams.get("format") === "csv") {
      return new Response(energyStatsToCsv(stats, formatBerlin), {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="trocknung-kwh-pro-tonne.csv"',
          "cache-control": "private, no-store",
        },
      });
    }
    return json(stats);
  });
}
