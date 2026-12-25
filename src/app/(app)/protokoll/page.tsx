"use client";

import { useEffect, useState } from "react";
import { PeriodBar } from "@/components/period-bar";
import { formatKwh, formatKw, formatNumber } from "@/lib/format";
import { formatBerlin } from "@/lib/time";

type Reading = {
  id: string;
  recordedAt: string;
  energyKwh: number;
  deltaKwh: number;
  powerKw: number | null;
  currentL1: number | null;
  currentL2: number | null;
  currentL3: number | null;
  voltageL1n: number | null;
  voltageL2n: number | null;
  voltageL3n: number | null;
  source: string;
};

function localValue(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const bag = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${bag.year}-${bag.month}-${bag.day}T${bag.hour}:${bag.minute}:${bag.second}`;
}

export default function LogPage() {
  const [period, setPeriod] = useState("30tage");
  const [from, setFrom] = useState(() => localValue(new Date(Date.now() - 24 * 3_600_000)));
  const [to, setTo] = useState(() => localValue(new Date()));
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Reading[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const pageSize = 25;

  const query = () => {
    const params = new URLSearchParams({ period, page: String(page), pageSize: String(pageSize) });
    if (period === "custom") {
      params.set("from", from);
      params.set("to", to);
    }
    return params;
  };

  const load = () => {
    void fetch(`/api/readings?${query()}`)
      .then(async (response) => {
        const body = (await response.json()) as { rows: Reading[]; total: number; error?: string };
        if (!response.ok) throw new Error(body.error || "Protokoll konnte nicht geladen werden.");
        setRows(body.rows);
        setTotal(body.total);
        setError("");
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Protokoll konnte nicht geladen werden."));
  };

  useEffect(() => {
    load();
  }, [period, from, to, page]);

  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Protokoll</h1>
          <p className="lede">Alle gespeicherten Messwerte, filterbar und als CSV exportierbar.</p>
        </div>
        <a className="btn" href={`/api/export?${query()}`}>
          CSV-Export
        </a>
      </div>
      <section className="panel">
        <PeriodBar
          period={period}
          from={from}
          to={to}
          onChange={(next) => {
            setPage(1);
            setPeriod(next.period);
            setFrom(next.from);
            setTo(next.to);
          }}
        />
      </section>
      {error ? <p className="notice bad" style={{ marginTop: "0.9rem" }}>{error}</p> : null}
      {message ? <p className="notice ok" style={{ marginTop: "0.9rem" }}>{message}</p> : null}
      <section className="panel" style={{ marginTop: "0.9rem" }}>
        {total === 0 ? (
          <div className="empty">
            <h2>Noch keine Messwerte</h2>
            <p className="lede">Es liegen keine protokollierten Stände vor. Tragen Sie bei Bedarf einen Zählerstand von Hand nach.</p>
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Zeitpunkt</th>
                    <th className="num">Zählerstand</th>
                    <th className="num">Verbrauch Δ</th>
                    <th className="num">Leistung</th>
                    <th className="num">L1 A</th>
                    <th className="num">L2 A</th>
                    <th className="num">L3 A</th>
                    <th className="num">L1–N V</th>
                    <th className="num">L2–N V</th>
                    <th className="num">L3–N V</th>
                    <th>Quelle</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>{formatBerlin(row.recordedAt)}</td>
                      <td className="num">{formatKwh(row.energyKwh)}</td>
                      <td className="num">{formatKwh(row.deltaKwh)}</td>
                      <td className="num">{formatKw(row.powerKw)}</td>
                      <td className="num">{formatNumber(row.currentL1, 2)}</td>
                      <td className="num">{formatNumber(row.currentL2, 2)}</td>
                      <td className="num">{formatNumber(row.currentL3, 2)}</td>
                      <td className="num">{formatNumber(row.voltageL1n, 1)}</td>
                      <td className="num">{formatNumber(row.voltageL2n, 1)}</td>
                      <td className="num">{formatNumber(row.voltageL3n, 1)}</td>
                      <td>{row.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <button className="btn" type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
                Zurück
              </button>
              <span className="muted">
                Seite {page} von {pages} · {total} Messwerte
              </span>
              <button className="btn" type="button" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>
                Weiter
              </button>
            </div>
          </>
        )}
      </section>
      <section className="panel" style={{ marginTop: "0.9rem" }}>
        <div className="panel-head">
          <h2>Manueller Eintrag</h2>
        </div>
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            const formEl = event.currentTarget;
            const form = new FormData(formEl);
            const energy = String(form.get("energy_kwh") ?? "").replace(",", ".");
            void fetch("/api/readings/manual", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                recorded_at: String(form.get("recorded_at") ?? ""),
                energy_kwh: Number(energy),
                power_kw: String(form.get("power_kw") ?? "").trim() ? Number(String(form.get("power_kw")).replace(",", ".")) : null,
              }),
            })
              .then(async (response) => {
                const body = (await response.json()) as { error?: string; delta_kwh?: number };
                if (!response.ok) throw new Error(body.error || "Eintrag konnte nicht gespeichert werden.");
                setMessage(`Zählerstand gespeichert. Verbrauch Δ ${formatKwh(body.delta_kwh ?? 0)}.`);
                formEl.reset();
                setPage(1);
                load();
              })
              .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Eintrag konnte nicht gespeichert werden."));
          }}
        >
          <label>
            Zeitpunkt
            <input name="recorded_at" type="datetime-local" step="1" required defaultValue={localValue(new Date())} />
          </label>
          <label>
            Zählerstand (kWh)
            <input name="energy_kwh" inputMode="decimal" required placeholder="12345,678" />
          </label>
          <label>
            Leistung (kW, optional)
            <input name="power_kw" inputMode="decimal" placeholder="14,520" />
          </label>
          <div className="actions">
            <button className="btn primary" type="submit">
              Als manuell speichern
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
