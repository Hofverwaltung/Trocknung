import { withUser, json, readJson } from "@/lib/guard";
import { getSettings, saveSettings } from "@/lib/store";
import { priceToEur } from "@/lib/energy";
import { finiteNumber } from "@/lib/energy";
import { HttpError } from "@/lib/http";
import { ingestConfigured } from "@/lib/session";

export async function GET(request: Request) {
  return withUser(request, async () => {
    const settings = await getSettings();
    return json({ ...settings, ingestConfigured: await ingestConfigured() });
  });
}

export async function PUT(request: Request) {
  return withUser(request, async () => {
    const body = await readJson(request);
    const unit = body.unit === "ct" ? "ct" : "eur";
    if (body.price == null || body.price === "") {
      return json(await saveSettings(null, unit));
    }
    const raw = finiteNumber(typeof body.price === "string" ? String(body.price).replace(",", ".") : body.price);
    if (raw == null) throw new HttpError(400, "Der Strompreis ist ungültig.");
    const eur = priceToEur(raw, unit);
    return json(await saveSettings(eur, unit));
  });
}
