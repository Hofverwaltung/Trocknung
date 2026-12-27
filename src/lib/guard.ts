import { cookies, headers } from "next/headers";
import { runWithSchema } from "./db";
import { asError, json } from "./http";
import { cookieHeaderHasSession, ingestConfigured, ingestTokenFromRequest, ingestTokenMatches } from "./session";

export { asError, assertSameOrigin, HttpError, json, readJson } from "./http";

export async function schemaForRequest(request: Request): Promise<"public" | "preview"> {
  void request;
  return "public";
}

export async function withUser(request: Request, fn: () => Promise<Response>): Promise<Response> {
  try {
    if (!(await cookieHeaderHasSession(request.headers.get("cookie")))) {
      return json({ error: "Anmeldung erforderlich." }, 401);
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      const { assertSameOrigin } = await import("./http");
      const blocked = assertSameOrigin(request);
      if (blocked) return blocked;
    }
    return await runWithSchema("production", fn);
  } catch (error) {
    return asError(error);
  }
}

export async function withUserOrIngest(request: Request, fn: () => Promise<Response>): Promise<Response> {
  try {
    const sessionOk = await cookieHeaderHasSession(request.headers.get("cookie"));
    if (!sessionOk) {
      if (!(await ingestConfigured())) {
        return json({ error: "Der Ingest-Schlüssel ist nicht eingerichtet." }, 503);
      }
      const token = ingestTokenFromRequest(request);
      if (!token || !(await ingestTokenMatches(token))) {
        return json({ error: "Anmeldung erforderlich." }, 401);
      }
    } else if (request.method !== "GET" && request.method !== "HEAD") {
      const { assertSameOrigin } = await import("./http");
      const blocked = assertSameOrigin(request);
      if (blocked) return blocked;
    }
    return await runWithSchema("production", fn);
  } catch (error) {
    return asError(error);
  }
}

export async function pageAuthenticated(): Promise<boolean> {
  const headerStore = await headers();
  const cookieStore = await cookies();
  const cookieHeader = cookieStore
    .getAll()
    .map((entry) => `${entry.name}=${entry.value}`)
    .join("; ");
  return cookieHeaderHasSession(cookieHeader || headerStore.get("cookie"));
}
