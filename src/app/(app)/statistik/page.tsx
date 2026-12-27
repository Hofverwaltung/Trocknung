"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart, LineChart } from "@/components/charts";
import { formatBaselinePower, formatEUR, formatEurPerTonne, formatKwh, formatKwhPerTonne, formatTonnes } from "@/lib/format";
import { formatBerlin } from "@/lib/time";
import { samplesNear, type MoistureSample } from "@/lib/moisture-ui";

type Slice = {
  net_weight_t: number;
  energy_kwh: number;
  cost_eur: number | null;
  kwh_per_t: number | null;
  eur_per_t: number | null;
  movement_count: number;
  event_count?: number;
  gross_energy_kwh: number;
  net_energy_kwh: number;
  net_kwh_per_t: number | null;
  net_eur_per_t: number | null;
  baseline_energy_kwh: number;
};

type Stats = {
  electricity_price_eur_per_kwh: number | null;
  overall: {
    event_count: number;
    movement_count: number;
    unmatched_movement_count: number;
    total_net_weight_t: number;
    total_energy_kwh: number;
    total_cost_eur: number | null;
    kwh_per_t: number | null;
    eur_per_t: number | null;
    min_kwh_per_t: number | null;
    max_kwh_per_t: number | null;
    net_energy_kwh: number;
    net_cost_eur: number | null;
    net_kwh_per_t: number | null;
    net_eur_per_t: number | null;
    gross_energy_kwh: number;
    baseline_energy_kwh: number;
  };
  by_direction: { eingang: Slice; ausgang: Slice };
  by_article: Array<{ article_name: string; total: Slice; eingang: Slice; ausgang: Slice }>;
  events: Array<{
    event_key: string;
    start_at: string | null;
    end_at: string | null;
    duration_minutes: number | null;
    energy_kwh: number;
    cost_eur: number | null;
    net_weight_t: number;
    kwh_per_t: number | null;
    eur_per_t: number | null;
    net_energy_kwh: number;
    net_kwh_per_t: number | null;
    net_eur_per_t: number | null;
    baseline_power_kw: number;
    baseline_energy_kwh: number;
    gross_energy_kwh: number;
    directions: string[];
    articles: string[];
    movements: Array<{ id: string; belegnummer: string | null; dokument_id: string | null; article_name: string }>;
  }>;
};

function harvestRange(now = new Date()): { from: string; to: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const bag = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const year = Number(bag.year);
  const month = Number(bag.month);
  const startYear = month >= 7 ? year : year - 1;
  return { from: `${startYear}-07-01T00:00`, to: `${startYear + 1}-07-01T00:00` };
}

function daysAgoLocal(days: number): string {
  const date = new Date(Date.now() - days * 24 * 3_600_000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const bag = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${bag.year}-${bag.month}-${bag.day}T${bag.hour}:${bag.minute}`;
}

export default function StatsPage() {
  const [preset, setPreset] = useState("alle");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [direction, setDirection] = useState("");
  const [article, setArticle] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [moisture, setMoisture] = useState<MoistureSample[]>([]);
  const [error, setError] = useState("");

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (from) params.set("from", new Date(from).toISOString());
    if (to) params.set("to", new Date(to).toISOString());
    if (direction) params.set("direction", direction);
    if (article) params.set("article", article);
    return params;
  }, [from, to, direction, article]);

  useEffect(() => {
    void fetch(`/api/stats/energy-per-tonne?${query}`)
      .then(async (response) => {
        const body = (await response.json()) as Stats & { error?: string };
        if (!response.ok) throw new Error(body.error || "Statistik konnte nicht geladen werden.");
        setStats(body);
        setError("");
        void fetch("/api/moisture-samples?limit=200")
          .then(async (moistureResponse) => {
            const moistureBody = (await moistureResponse.json()) as { samples: MoistureSample[] };
            if (moistureResponse.ok) setMoisture(moistureBody.samples);
          })
          .catch(() => undefined);
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Statistik konnte nicht geladen werden."));
  }, [query]);

  const applyPreset = (next: string) => {
    setPreset(next);
    if (next === "30tage") {
      setFrom(daysAgoLocal(30));
      setTo("");
      return;
    }
    if (next === "erntejahr") {
      const range = harvestRange();
      setFrom(range.from);
      setTo(range.to);
      return;
    }
    setFrom("");
    setTo("");
  };

  const empty = !stats || stats.overall.event_count === 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Stromverbrauch pro Tonne</h1>
          <p className="lede">kWh/t und €/t aus zugeordneten Stromverbrauchsereignissen, Zeiten in Europe/Berlin.</p>
        </div>
        <a className="btn" href={`/api/stats/energy-per-tonne?${query}&format=csv`}>
          CSV-Export
        </a>
      </div>
      {error ? <p className="notice bad">{error}</p> : null}
      <section className="panel">
        <div className="panel-head">
          <h2>Feuchteproben</h2>
          <a className="btn" href="/api/moisture-samples?format=csv">CSV-Export</a>
        </div>
        {moisture.length === 0 ? (
          <p className="lede">Noch keine Feuchteproben erfasst.</p>
        ) : (
          <ul className="event-links">
            {moisture.slice(0, 8).map((sample) => (
              <li key={sample.id}>
                {formatBerlin(sample.sampled_at)} · {sample.sampling_point} · {String(sample.moisture_percent).replace(".", ",")} %
                {sample.article_name ? ` · ${sample.article_name}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <div className="tabs" role="tablist">
          {[
            ["30tage", "30 Tage"],
            ["erntejahr", "Erntejahr"],
            ["alle", "Alle"],
          ].map(([id, label]) => (
            <button key={id} className="btn" type="button" aria-selected={preset === id} onClick={() => applyPreset(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="form-grid" style={{ marginTop: "0.8rem" }}>
          <label>
            Von
            <input type="datetime-local" value={from} onChange={(event) => { setPreset("custom"); setFrom(event.target.value); }} />
          </label>
          <label>
            Bis
            <input type="datetime-local" value={to} onChange={(event) => { setPreset("custom"); setTo(event.target.value); }} />
          </label>
          <label>
            Richtung
            <select value={direction} onChange={(event) => setDirection(event.target.value)}>
              <option value="">Alle</option>
              <option value="eingang">Eingang</option>
              <option value="ausgang">Ausgang</option>
            </select>
          </label>
          <label>
            Marktfrucht
            <input value={article} onChange={(event) => setArticle(event.target.value)} />
          </label>
        </div>
      </section>

      {empty ? (
        <section className="panel empty">
          <h2>Noch keine zugeordneten Ereignisse</h2>
          <p className="lede">
            Sobald Marktfrucht-Bewegungen mit einem Stromverbrauchsereignis verknüpft sind, erscheinen hier kWh/t und €/t.
            {stats ? ` Offene Bewegungen in diesem Filter: ${stats.overall.unmatched_movement_count}.` : ""}
          </p>
        </section>
      ) : (
        <>
          <div className="kpis">
            <article className="kpi">
              <span>Ø Stromverbrauch pro Tonne</span>
              <b>{formatKwhPerTonne(stats.overall.net_kwh_per_t)}</b>
              <small>ohne Ruhestrom · brutto {formatKwhPerTonne(stats.overall.kwh_per_t)}</small>
            </article>
            <article className="kpi">
              <span>Ø Stromkosten pro Tonne</span>
              <b>{formatEurPerTonne(stats.overall.net_eur_per_t)}</b>
              <small>ohne Ruhestrom · brutto {formatEurPerTonne(stats.overall.eur_per_t)}</small>
            </article>
            <article className="kpi">
              <span>Zugeordnete Tonnage</span>
              <b>{formatTonnes(stats.overall.total_net_weight_t)}</b>
            </article>
            <article className="kpi">
              <span>Zugeordneter Strom</span>
              <b>{formatKwh(stats.overall.net_energy_kwh)}</b>
              <small>
                ohne Ruhestrom · brutto {formatKwh(stats.overall.gross_energy_kwh)} · Grundlast {formatKwh(stats.overall.baseline_energy_kwh)}
                {stats.overall.net_cost_eur == null ? "" : ` · ${formatEUR(stats.overall.net_cost_eur)}`}
              </small>
            </article>
          </div>
          <p className="muted" style={{ marginBottom: "1rem" }}>
            Min {formatKwhPerTonne(stats.overall.min_kwh_per_t)} · Max {formatKwhPerTonne(stats.overall.max_kwh_per_t)} ·{" "}
            {stats.overall.unmatched_movement_count} offene Bewegungen ohne Ereignis
            {stats.electricity_price_eur_per_kwh == null
              ? ""
              : ` · Preis ${formatNumberPrice(stats.electricity_price_eur_per_kwh)}`}
          </p>

          <div className="status-grid">
            {(["eingang", "ausgang"] as const).map((key) => (
              <section className="panel" key={key}>
                <div className="panel-head">
                  <h2>{key === "eingang" ? "Eingang" : "Ausgang"}</h2>
                  <span className="muted">{stats.by_direction[key].event_count ?? 0} Ereignisse</span>
                </div>
                <p className="live-power" style={{ fontSize: "1.8rem" }}>
                  {formatKwhPerTonne(stats.by_direction[key].net_kwh_per_t)}
                </p>
                <p>{formatEurPerTonne(stats.by_direction[key].net_eur_per_t)}</p>
                <p className="muted" style={{ marginTop: "0.4rem" }}>
                  {formatTonnes(stats.by_direction[key].net_weight_t)} · netto {formatKwh(stats.by_direction[key].net_energy_kwh)} · brutto{" "}
                  {formatKwh(stats.by_direction[key].gross_energy_kwh)} · {stats.by_direction[key].movement_count} Vorgänge
                </p>
              </section>
            ))}
          </div>

          <section className="panel">
            <div className="panel-head">
              <h2>Nach Marktfrucht</h2>
            </div>
            <BarChart
              points={stats.by_article.map((item) => ({
                label: item.article_name,
                value: item.total.net_kwh_per_t ?? 0,
              }))}
            />
            <div className="table-wrap" style={{ marginTop: "0.8rem" }}>
              <table>
                <thead>
                  <tr>
                    <th>Marktfrucht</th>
                    <th className="num">Eingang kWh/t</th>
                    <th className="num">Ausgang kWh/t</th>
                    <th className="num">Gesamt kWh/t</th>
                    <th className="num">€/t</th>
                    <th className="num">Tonnen</th>
                    <th className="num">Netto kWh</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.by_article.map((item) => (
                    <tr key={item.article_name}>
                      <td>{item.article_name}</td>
                      <td className="num">{formatKwhPerTonne(item.eingang.net_kwh_per_t)}</td>
                      <td className="num">{formatKwhPerTonne(item.ausgang.net_kwh_per_t)}</td>
                      <td className="num">{formatKwhPerTonne(item.total.net_kwh_per_t)}</td>
                      <td className="num">{formatEurPerTonne(item.total.net_eur_per_t)}</td>
                      <td className="num">{formatTonnes(item.total.net_weight_t)}</td>
                      <td className="num">{formatKwh(item.total.net_energy_kwh)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Verlauf nach Stromverbrauchsereignis</h2>
            </div>
            <LineChart
              points={stats.events.map((event) => ({
                label: event.start_at ? formatBerlin(event.start_at).slice(0, 10) : event.event_key,
                value: event.net_kwh_per_t ?? 0,
              }))}
            />
            <div className="table-wrap" style={{ marginTop: "0.8rem" }}>
              <table>
                <thead>
                  <tr>
                    <th>Zeitraum</th>
                    <th>Marktfrucht</th>
                    <th>Richtung</th>
                    <th className="num">Netto</th>
                    <th className="num">Menge</th>
                    <th className="num">Netto kWh</th>
                    <th className="num">kWh/t</th>
                    <th className="num">€/t</th>
                    <th>Grundlast</th>
                    <th className="num">Brutto kWh</th>
                    <th>Belege</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.events.map((event) => (
                    <tr key={event.event_key}>
                      <td>
                        {event.start_at ? formatBerlin(event.start_at) : "–"}
                        {event.end_at ? ` – ${formatBerlin(event.end_at)}` : ""}
                      </td>
                      <td>{event.articles.join(", ")}</td>
                      <td>{event.directions.map((item) => (item === "eingang" ? "Eingang" : "Ausgang")).join(", ")}</td>
                      <td className="num">{formatTonnes(event.net_weight_t)}</td>
                      <td className="num">{formatKwh(event.net_energy_kwh)}</td>
                      <td className="num">{formatKwhPerTonne(event.net_kwh_per_t)}</td>
                      <td className="num">{formatEurPerTonne(event.net_eur_per_t)}</td>
                      <td>
                        {formatBaselinePower(event.baseline_power_kw)}
                        <span className="muted"> · Ruhephase vor Ereignis · {formatKwh(event.baseline_energy_kwh)}</span>
                      </td>
                      <td className="num">{formatKwh(event.gross_energy_kwh)}</td>
                      <td>
                        {event.movements.map((item) => item.belegnummer ?? item.dokument_id ?? "–").join(", ")}
                        {samplesNear(moisture, [event.start_at, event.end_at]).length > 0 ? (
                          <div className="muted">
                            Feuchte{" "}
                            {samplesNear(moisture, [event.start_at, event.end_at])
                              .map((sample) => `${String(sample.moisture_percent).replace(".", ",")} % ${sample.sampling_point}`)
                              .join(" · ")}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}

function formatNumberPrice(value: number): string {
  return `${value.toLocaleString("de-DE", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} €/kWh`;
}
