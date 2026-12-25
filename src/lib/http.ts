export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const NO_STORE = { "cache-control": "private, no-store" };

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: NO_STORE });
}

export function asError(error: unknown): Response {
  if (error instanceof HttpError) return json({ error: error.message }, error.status);
  console.error("Anfrage fehlgeschlagen");
  return json({ error: "Unerwarteter Fehler." }, 500);
}

export function assertSameOrigin(request: Request): Response | null {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return null;
  if (site) return json({ error: "Die Anfrage kommt nicht von dieser Anwendung." }, 403);
  const origin = request.headers.get("origin");
  if (origin == null || origin === "null") return json({ error: "Die Anfrage enthält keinen Origin." }, 403);
  return null;
}

export async function readJson(request: Request, max = 32_000): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > max) throw new HttpError(413, "Die Anfrage ist zu groß.");
  const text = await request.text();
  if (text.length > max) throw new HttpError(413, "Die Anfrage ist zu groß.");
  if (!text.trim()) return {};
  try {
    const value = JSON.parse(text) as unknown;
    if (typeof value !== "object" || value == null || Array.isArray(value)) {
      throw new HttpError(400, "Der Inhalt muss ein JSON-Objekt sein.");
    }
    return value as Record<string, unknown>;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "Der Inhalt ist kein gültiges JSON.");
  }
}
