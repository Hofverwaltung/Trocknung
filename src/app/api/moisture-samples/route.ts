import { withUserOrIngest, json } from "@/lib/guard";
import { createMoistureSample, listMoistureSamples, moistureToCsv } from "@/lib/moisture";
import { formatBerlin, parseIso } from "@/lib/time";
import { readJson } from "@/lib/http";

export async function GET(request: Request) {
  return withUserOrIngest(request, async () => {
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get("limit") ?? "100");
    const samples = await listMoistureSamples({
      from: parseIso(url.searchParams.get("from")),
      to: parseIso(url.searchParams.get("to")),
      sampling_point: url.searchParams.get("sampling_point"),
      limit: Number.isFinite(limit) ? limit : 100,
    });
    if (url.searchParams.get("format") === "csv") {
      return new Response(moistureToCsv(samples, formatBerlin), {
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="trocknung-feuchteproben.csv"',
          "cache-control": "private, no-store",
        },
      });
    }
    return json({ samples });
  });
}

export async function POST(request: Request) {
  return withUserOrIngest(request, async () => {
    const body = await readJson(request);
    return json({ sample: await createMoistureSample(body) }, 201);
  });
}
