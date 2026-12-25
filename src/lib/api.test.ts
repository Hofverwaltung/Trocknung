import { beforeEach, describe, expect, it } from "vitest";
import { POST as ingest } from "@/app/api/readings/route";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as exportCsv } from "@/app/api/export/route";
import { GET as listReadings } from "@/app/api/readings/route";
import { resetLocalForTests, runWithSchema } from "./db";
import { sessionCookie, sessionSecret, signSession } from "./session";

const TOKEN = "test-ingest-token";

const sample = {
  name: "Trocknung",
  slave_id: 1,
  state: "online",
  have_data: true,
  energy_kwh: 100,
  energy_wh: 100000,
  power_kw: 14.52,
  current_l1: 21.3,
  current_l2: 20.85,
  current_l3: 21.12,
  voltage_l1n: 231.4,
  voltage_l2n: 230.8,
  voltage_l3n: 232.1,
  frequency_hz: 50.01,
};

function ingestRequest(body: unknown, token?: string, header: "bearer" | "key" = "bearer") {
  const headers = new Headers({ "content-type": "application/json" });
  if (token && header === "bearer") headers.set("authorization", `Bearer ${token}`);
  if (token && header === "key") headers.set("x-api-key", token);
  return new Request("http://trocknung.test/api/readings", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

async function sessionRequest(url: string) {
  const secret = await runWithSchema("production", () => sessionSecret());
  const cookie = sessionCookie(signSession(secret), new Request(url));
  return new Request(url, { headers: { cookie } });
}

beforeEach(async () => {
  process.env.TROCKNUNG_INGEST_TOKEN = TOKEN;
  process.env.APP_LOGIN_PASSWORD = "test-login";
  delete process.env.TROCKNUNG_LOGIN_PASSWORD;
  await resetLocalForTests();
});

describe("ingest api", () => {
  it("weist fehlenden und falschen Schlüssel ab", async () => {
    const missing = await ingest(ingestRequest(sample));
    expect(missing.status).toBe(401);
    const wrong = await ingest(ingestRequest(sample, "nope"));
    expect(wrong.status).toBe(401);
  });

  it("speichert einen Messwert und berechnet das Delta", async () => {
    const first = await ingest(ingestRequest({ ...sample, recorded_at: "2026-12-25T10:00:00.000Z" }, TOKEN));
    expect(first.status).toBe(201);
    const firstBody = (await first.json()) as { id: string; delta_kwh: number };
    expect(firstBody.id).toMatch(/[0-9a-f-]{36}/);
    expect(firstBody.delta_kwh).toBe(0);

    const second = await ingest(
      ingestRequest({ ...sample, energy_kwh: 104.5, energy_wh: 104500, recorded_at: "2026-12-25T10:05:00.000Z" }, TOKEN, "key"),
    );
    expect(second.status).toBe(201);
    const secondBody = (await second.json()) as { delta_kwh: number };
    expect(secondBody.delta_kwh).toBe(4.5);

    const reset = await ingest(
      ingestRequest({ energy_wh: 2000, recorded_at: "2026-12-25T10:10:00.000Z" }, TOKEN),
    );
    expect(reset.status).toBe(201);
    expect(((await reset.json()) as { delta_kwh: number }).delta_kwh).toBe(0);
  });

  it("exportiert den gefilterten Zeitraum als CSV nur mit Sitzung", async () => {
    await ingest(ingestRequest({ ...sample, recorded_at: "2026-12-25T10:00:00.000Z" }, TOKEN));
    await ingest(ingestRequest({ ...sample, energy_kwh: 103, recorded_at: "2026-12-25T11:00:00.000Z" }, TOKEN));

    const denied = await exportCsv(new Request("http://trocknung.test/api/export?period=custom&from=2026-12-25T00:00:00.000Z&to=2026-12-26T00:00:00.000Z"));
    expect(denied.status).toBe(401);

    const allowed = await exportCsv(
      await sessionRequest("http://trocknung.test/api/export?period=custom&from=2026-12-25T00:00:00.000Z&to=2026-12-26T00:00:00.000Z"),
    );
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("content-type")).toContain("text/csv");
    const csv = await allowed.text();
    expect(csv).toContain("Zaehlerstand_kWh");
    expect(csv).toContain("automatisch");
    expect(csv).toContain("3");

    const listed = await listReadings(await sessionRequest("http://trocknung.test/api/readings?page=1"));
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as { total: number };
    expect(body.total).toBe(2);
  });
});

function loginRequest(password: string, proto?: string) {
  const headers = new Headers({
    "content-type": "application/json",
    origin: "http://trocknung.test",
    "sec-fetch-site": "same-origin",
  });
  if (proto) headers.set("x-forwarded-proto", proto);
  return new Request("http://trocknung.test/api/auth/login", {
    method: "POST",
    headers,
    body: JSON.stringify({ password }),
  });
}

describe("login api", () => {
  it("akzeptiert APP_LOGIN_PASSWORD und TROCKNUNG_LOGIN_PASSWORD, auch mit Leerzeichen", async () => {
    process.env.APP_LOGIN_PASSWORD = "app-secret";
    process.env.TROCKNUNG_LOGIN_PASSWORD = "trocknung-secret";

    const withApp = await login(loginRequest("  app-secret  "));
    expect(withApp.status).toBe(200);
    const withTrocknung = await login(loginRequest("trocknung-secret"));
    expect(withTrocknung.status).toBe(200);

    const denied = await login(loginRequest("wrong"));
    expect(denied.status).toBe(401);
    expect(((await denied.json()) as { error: string }).error).toBe("Passwort ist ungültig.");
  });

  it("setzt nach dem Login ein Session-Cookie, das die Folgeseite trägt", async () => {
    process.env.APP_LOGIN_PASSWORD = "app-secret";
    process.env.TROCKNUNG_LOGIN_PASSWORD = "trocknung-secret";

    const response = await login(loginRequest("trocknung-secret", "https,http"));
    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("trocknung_session=");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Secure");
    expect(cookie).not.toContain("Domain=");

    const token = cookie.split(";")[0] ?? "";
    const listed = await listReadings(
      new Request("http://trocknung.test/api/readings?page=1", { headers: { cookie: token } }),
    );
    expect(listed.status).toBe(200);
  });
});
