import { beforeEach, describe, expect, it } from "vitest";
import { POST as ingest } from "@/app/api/readings/route";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as listMovements, POST as saveMovements } from "@/app/api/movements/route";
import { DELETE as deleteMovement, PATCH as patchMovement } from "@/app/api/movements/[id]/route";
import { GET as listPowerEvents } from "@/app/api/power-events/route";
import { GET as energyStats } from "@/app/api/stats/energy-per-tonne/route";
import { GET as listMoisture, POST as saveMoisture } from "@/app/api/moisture-samples/route";
import { DELETE as deleteMoisture, PATCH as patchMoisture } from "@/app/api/moisture-samples/[id]/route";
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

function tokenRequest(url: string, method: string, body?: unknown) {
  return new Request(url, {
    method,
    headers: {
      authorization: `Bearer ${TOKEN}`,
      "content-type": "application/json",
    },
    body: body == null ? undefined : JSON.stringify(body),
  });
}

describe("movements and power events", () => {
  it("speichert Bewegungen idempotent und liefert die Zusammenfassung", async () => {
    const payload = {
      direction: "ausgang",
      article_name: "Wintergerste",
      article_number: "8",
      net_weight_t: 26.1,
      occurred_at: "2026-07-17T05:01:58.000Z",
      dokument_id: "10048",
      source_filename: "WebWaage_3611_10048.pdf",
      customer_supplier: "Team Agrar / HaGe",
      vehicle: "OH-MH 1851",
    };
    const created = await saveMovements(tokenRequest("http://trocknung.test/api/movements", "POST", payload));
    expect(created.status).toBe(201);
    const again = await saveMovements(
      tokenRequest("http://trocknung.test/api/movements", "POST", {
        dokument_id: "10048",
        source_filename: "WebWaage_3611_10048.pdf",
        net_weight_t: 26.1,
      }),
    );
    expect(again.status).toBe(200);
    const againBody = (await again.json()) as { movements: Array<{ customer_supplier: string | null; vehicle: string | null }> };
    expect(againBody.movements[0]?.customer_supplier).toBe("Team Agrar / HaGe");
    expect(againBody.movements[0]?.vehicle).toBe("OH-MH 1851");
    const listed = await listMovements(tokenRequest("http://trocknung.test/api/movements?article=Wintergerste", "GET"));
    expect(listed.status).toBe(200);
    const body = (await listed.json()) as {
      movements: Array<{ id: string; dokument_id: string }>;
      summary: { total_ausgang_t: number; count: number };
    };
    expect(body.movements).toHaveLength(1);
    expect(body.summary.count).toBe(1);
    expect(body.summary.total_ausgang_t).toBe(26.1);

    const patched = await patchMovement(
      tokenRequest(`http://trocknung.test/api/movements/${body.movements[0].id}`, "PATCH", {
        match_note: "Trocknung Halle 1",
        match_status: "manual",
      }),
      { params: Promise.resolve({ id: body.movements[0].id }) },
    );
    expect(patched.status).toBe(200);

    const removed = await deleteMovement(tokenRequest(`http://trocknung.test/api/movements/${body.movements[0].id}`, "DELETE"), {
      params: Promise.resolve({ id: body.movements[0].id }),
    });
    expect(removed.status).toBe(200);
  });

  it("erkennt Stromverbrauchsereignisse aus LeistungsMesswerten", async () => {
    await ingest(ingestRequest({ ...sample, recorded_at: "2026-12-25T10:00:00.000Z", power_kw: 0.2, energy_kwh: 100 }, TOKEN));
    await ingest(ingestRequest({ ...sample, recorded_at: "2026-12-25T10:10:00.000Z", power_kw: 12.4, energy_kwh: 102 }, TOKEN));
    await ingest(ingestRequest({ ...sample, recorded_at: "2026-12-25T10:20:00.000Z", power_kw: 0.4, energy_kwh: 103 }, TOKEN));
    await ingest(ingestRequest({ ...sample, recorded_at: "2026-12-25T10:40:00.000Z", power_kw: 11.1, energy_kwh: 106 }, TOKEN));
    await ingest(ingestRequest({ ...sample, recorded_at: "2026-12-25T11:20:00.000Z", power_kw: 0.1, energy_kwh: 106.2 }, TOKEN));

    const response = await listPowerEvents(
      tokenRequest("http://trocknung.test/api/power-events?min_kw=1&gap_minutes=30", "GET"),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      events: Array<{
        energy_kwh: number;
        peak_power_kw: number;
        reading_count: number;
        baseline_power_kw: number;
        baseline_reading_count: number;
        net_energy_kwh: number;
      }>;
    };
    expect(body.events).toHaveLength(1);
    expect(body.events[0].peak_power_kw).toBe(12.4);
    expect(body.events[0].energy_kwh).toBeGreaterThan(0);
    expect(body.events[0].baseline_reading_count).toBeGreaterThan(0);
    expect(body.events[0].baseline_power_kw).toBeGreaterThan(0);
    expect(body.events[0].net_energy_kwh).toBeLessThanOrEqual(body.events[0].energy_kwh);
  });

  it("berechnet kWh/t ohne doppelte Ereignisenergie", async () => {
    await saveMovements(
      tokenRequest("http://trocknung.test/api/movements", "POST", {
        movements: [
          {
            direction: "eingang",
            article_name: "Wintergerste",
            net_weight_t: 10,
            occurred_at: "2026-07-17T05:10:00.000Z",
            dokument_id: "s1",
            match_status: "matched",
            power_event_start: "2026-07-17T05:00:00.000Z",
            power_event_end: "2026-07-17T08:00:00.000Z",
            power_event_energy_kwh: 120,
          },
          {
            direction: "eingang",
            article_name: "Wintergerste",
            net_weight_t: 20,
            occurred_at: "2026-07-17T06:10:00.000Z",
            dokument_id: "s2",
            match_status: "matched",
            power_event_start: "2026-07-17T05:00:00.000Z",
            power_event_end: "2026-07-17T08:00:00.000Z",
            power_event_energy_kwh: 120,
          },
        ],
      }),
    );
    const response = await energyStats(tokenRequest("http://trocknung.test/api/stats/energy-per-tonne", "GET"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { overall: { total_energy_kwh: number; kwh_per_t: number; event_count: number } };
    expect(body.overall.event_count).toBe(1);
    expect(body.overall.total_energy_kwh).toBe(120);
    expect(body.overall.kwh_per_t).toBe(4);

    const csv = await energyStats(tokenRequest("http://trocknung.test/api/stats/energy-per-tonne?format=csv", "GET"));
    expect(csv.status).toBe(200);
    expect(await csv.text()).toContain("Netto_kWh_pro_t");
  });
});

describe("moisture samples", () => {
  it("speichert Feuchte mit Komma und erlaubt Korrektur", async () => {
    const created = await saveMoisture(
      tokenRequest("http://trocknung.test/api/moisture-samples", "POST", {
        sampling_point: "Trockner Ausgang",
        moisture_percent: "14,5",
        sampled_at: "2026-12-25T10:15:00.000Z",
        article_name: "Weizen",
      }),
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { sample: { id: string; moisture_percent: number } };
    expect(createdBody.sample.moisture_percent).toBe(14.5);

    const listed = await listMoisture(tokenRequest("http://trocknung.test/api/moisture-samples?sampling_point=Trockner%20Ausgang", "GET"));
    expect(listed.status).toBe(200);
    expect(((await listed.json()) as { samples: unknown[] }).samples).toHaveLength(1);

    const patched = await patchMoisture(
      tokenRequest(`http://trocknung.test/api/moisture-samples/${createdBody.sample.id}`, "PATCH", { moisture_percent: "14.2" }),
      { params: Promise.resolve({ id: createdBody.sample.id }) },
    );
    expect(patched.status).toBe(200);
    expect(((await patched.json()) as { sample: { moisture_percent: number } }).sample.moisture_percent).toBe(14.2);

    const removed = await deleteMoisture(
      tokenRequest(`http://trocknung.test/api/moisture-samples/${createdBody.sample.id}`, "DELETE"),
      { params: Promise.resolve({ id: createdBody.sample.id }) },
    );
    expect(removed.status).toBe(200);
  });
});

