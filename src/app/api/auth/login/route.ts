import { asError, assertSameOrigin, json, readJson } from "@/lib/http";
import { runWithSchema } from "@/lib/db";
import {
  loginAllowed,
  loginClientKey,
  loginConfigured,
  loginSucceeded,
  passwordMatches,
  sessionCookie,
  sessionSecret,
  signSession,
} from "@/lib/session";

export async function POST(request: Request) {
  try {
    const blocked = assertSameOrigin(request);
    if (blocked) return blocked;
    return await runWithSchema("production", async () => {
      if (!(await loginConfigured())) {
        return json({ error: "Die Anmeldung ist noch nicht eingerichtet." }, 503);
      }
      const key = loginClientKey(request);
      if (!loginAllowed(key)) {
        return json({ error: "Zu viele Anmeldeversuche. Bitte eine Minute warten." }, 429);
      }
      const body = await readJson(request, 4_000);
      const password = typeof body.password === "string" ? body.password.trim() : "";
      if (!(await passwordMatches(password))) {
        return json({ error: "Passwort ist ungültig." }, 401);
      }
      loginSucceeded(key);
      const token = signSession(await sessionSecret());
      const response = json({ ok: true });
      response.headers.set("set-cookie", sessionCookie(token, request));
      return response;
    });
  } catch (error) {
    return asError(error);
  }
}
