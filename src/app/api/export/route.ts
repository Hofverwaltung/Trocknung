import { withUser } from "@/lib/guard";
import { readingsForExport } from "@/lib/store";
import { readingsToCsv } from "@/lib/csv";
import { formatBerlin, parseIso, resolveRange } from "@/lib/time";

export async function GET(request: Request) {
  return withUser(request, async () => {
    const url = new URL(request.url);
    const period = url.searchParams.get("period") ?? "";
    let from = parseIso(url.searchParams.get("from"));
    let to = parseIso(url.searchParams.get("to"));
    if (period) {
      const range = resolveRange(period, new Date(), url.searchParams.get("from"), url.searchParams.get("to"));
      from = range.from;
      to = range.to;
    }
    const rows = await readingsForExport(from, to);
    const csv = readingsToCsv(
      rows.map((row) => ({
        recordedAt: row.recordedAt,
        energyKwh: row.energyKwh,
        deltaKwh: row.deltaKwh,
        powerKw: row.powerKw,
        currentL1: row.currentL1,
        currentL2: row.currentL2,
        currentL3: row.currentL3,
        voltageL1n: row.voltageL1n,
        voltageL2n: row.voltageL2n,
        voltageL3n: row.voltageL3n,
        frequencyHz: row.frequencyHz,
        source: row.source,
      })),
      formatBerlin,
    );
    return new Response(csv, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="trocknung-messwerte.csv"',
        "cache-control": "private, no-store",
      },
    });
  });
}
