import { withUser, readJson, json } from "@/lib/guard";
import { insertReading, parseReadingBody } from "@/lib/store";
import { parseBerlinLocal } from "@/lib/time";
import { HttpError } from "@/lib/http";

export async function POST(request: Request) {
  return withUser(request, async () => {
    const body = await readJson(request);
    if (typeof body.recorded_at === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(body.recorded_at) && !/[zZ]|[+-]\d{2}:\d{2}$/.test(body.recorded_at)) {
      const local = parseBerlinLocal(body.recorded_at.length === 16 ? body.recorded_at : body.recorded_at);
      if (!local) throw new HttpError(400, "Der Zeitpunkt ist ungültig.");
      body.recorded_at = local.toISOString();
    }
    const parsed = parseReadingBody(body, "manuell");
    const saved = await insertReading(parsed);
    return json({ id: saved.id, delta_kwh: saved.deltaKwh, reading: saved.reading }, 201);
  });
}
