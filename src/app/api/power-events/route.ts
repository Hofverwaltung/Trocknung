import { withUserOrIngest, json } from "@/lib/guard";
import { detectPowerEvents } from "@/lib/movements";
import { parseIso } from "@/lib/time";
import { HttpError } from "@/lib/http";

function numberParam(value: string | null, fallback: number, label: string, min: number, max: number): number {
  if (value == null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) throw new HttpError(400, `${label} ist ungültig.`);
  return parsed;
}

export async function GET(request: Request) {
  return withUserOrIngest(request, async () => {
    const url = new URL(request.url);
    const events = await detectPowerEvents({
      from: parseIso(url.searchParams.get("from")),
      to: parseIso(url.searchParams.get("to")),
      minKw: numberParam(url.searchParams.get("min_kw"), 1, "min_kw", 0, 10_000),
      gapMinutes: numberParam(url.searchParams.get("gap_minutes"), 30, "gap_minutes", 0, 24 * 60),
      linkWindowMinutes: numberParam(url.searchParams.get("link_window_minutes"), 180, "link_window_minutes", 0, 7 * 24 * 60),
    });
    return json({ events });
  });
}
