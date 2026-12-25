import { asError, json, readJson } from "@/lib/http";
import { runWithSchema } from "@/lib/db";
import { ingestAllowed, ingestConfigured, ingestTokenFromRequest, ingestTokenMatches } from "@/lib/session";
import { insertReading, listReadings, parseReadingBody } from "@/lib/store";
import { withUser } from "@/lib/guard";
import { parseIso, resolveRange } from "@/lib/time";

export async function POST(request: Request) {
  try {
    if (!(await ingestConfigured())) {
      return json({ error: "Der Ingest-Schlüssel ist nicht eingerichtet." }, 503);
    }
    const token = ingestTokenFromRequest(request);
    if (!token || !(await ingestTokenMatches(token))) {
      return json({ error: "API-Schlüssel fehlt oder ist ungültig." }, 401);
    }
    const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "ingest";
    if (!ingestAllowed(client)) {
      return json({ error: "Zu viele Messwerte. Bitte kurz warten." }, 429);
    }
    const body = await readJson(request);
    const parsed = parseReadingBody(body, "automatisch");
    const saved = await runWithSchema("production", () => insertReading(parsed));
    return json({ id: saved.id, delta_kwh: saved.deltaKwh }, 201);
  } catch (error) {
    return asError(error);
  }
}

export async function GET(request: Request) {
  return withUser(request, async () => {
    const url = new URL(request.url);
    const period = url.searchParams.get("period") ?? "";
    const now = new Date();
    let from = parseIso(url.searchParams.get("from"));
    let to = parseIso(url.searchParams.get("to"));
    if (period) {
      const range = resolveRange(period, now, url.searchParams.get("from"), url.searchParams.get("to"));
      from = range.from;
      to = range.to;
    }
    const page = Number(url.searchParams.get("page") ?? "1");
    const pageSize = Number(url.searchParams.get("pageSize") ?? "50");
    const result = await listReadings({
      from,
      to,
      page: Number.isFinite(page) ? page : 1,
      pageSize: Number.isFinite(pageSize) ? pageSize : 50,
    });
    return json(result);
  });
}
