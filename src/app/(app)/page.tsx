"use client";

import { useEffect, useState } from "react";
import { formatAmp, formatEUR, formatEurPerTonne, formatHz, formatKwh, formatKwhPerTonne, formatKw, formatTonnes, formatVolt } from "@/lib/format";
import { formatBerlin } from "@/lib/time";

type Overview = {
  empty: boolean;
  online: boolean;
  stale: boolean;
  ageMs: number | null;
  priceEurPerKwh: number | null;
  latest: null | {
    recordedAt: string;
    energyKwh: number;
    meterState: string;
  };
  electrical: null | {
    recordedAt: string;
    powerKw: number | null;
    currentL1: number | null;
    currentL2: number | null;
    currentL3: number | null;
    voltageL1n: number | null;
    voltageL2n: number | null;
    voltageL3n: number | null;
    frequencyHz: number | null;
  };
  consumption: Record<"heute" | "gestern" | "woche" | "monat", { kwh: number; costEur: number | null }>;
  crops?: {
    empty: boolean;
    summary: { total_eingang_t: number; total_ausgang_t: number; saldo_t: number; count: number; matched_count: number };
    recent: Array<{ id: string; direction: string; article_name: string; net_weight_t: number; occurred_at: string }>;
    latestEvent: null | { start_at: string; end_at: string; energy_kwh: number };
    energy?: {
      kwh_per_t: number | null;
      eur_per_t: number | null;
      net_kwh_per_t?: number | null;
      net_eur_per_t?: number | null;
      event_count: number;
    };
  };
};

const LABELS = [
  ["heute", "Heute"],
  ["gestern", "Gestern"],
  ["woche", "Diese Woche"],
  ["monat", "Dieser Monat"],
] as const;

export default function OverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const load = () => {
      void fetch("/api/overview")
        .then(async (response) => {
          const body = (await response.json()) as Overview & { error?: string };
          if (!response.ok) throw new Error(body.error || "Übersicht konnte nicht geladen werden.");
          if (alive) {
            setData(body);
            setError("");
          }
        })
        .catch((caught: unknown) => {
          if (alive) setError(caught instanceof Error ? caught.message : "Übersicht konnte nicht geladen werden.");
        });
    };
    load();
    const timer = window.setInterval(load, 20_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Übersicht</h1>
          <p className="lede">Aktueller Stand der Trocknungsanlage, Zeiten in Europe/Berlin.</p>
        </div>
      </div>
      {error ? <p className="notice bad">{error}</p> : null}
      {!data && !error ? <p className="muted">Messwerte werden geladen …</p> : null}
      {data?.crops ? (
        <section className="panel" style={{ marginBottom: "1rem" }}>
          <div className="panel-head">
            <h2>Marktfrüchte</h2>
            <div className="actions" style={{ marginTop: 0 }}>
              <a className="btn" href="/statistik">Statistik kWh/t</a>
              <a className="btn" href="/marktfruechte">Alle Bewegungen</a>
            </div>
          </div>
          {data.crops.energy ? (
            <article className="kpi" style={{ marginBottom: "0.8rem" }}>
              <span>Ø Stromverbrauch pro Tonne (gesamt)</span>
              <b>{formatKwhPerTonne(data.crops.energy.net_kwh_per_t ?? data.crops.energy.kwh_per_t)}</b>
              <small>
                {formatEurPerTonne(data.crops.energy.net_eur_per_t ?? data.crops.energy.eur_per_t)} ohne Ruhestrom
                {data.crops.energy.event_count ? ` · ${data.crops.energy.event_count} Ereignisse` : " · noch keine Zuordnung"}
              </small>
            </article>
          ) : null}
          {data.crops.empty ? (
            <p className="lede">Noch keine Marktfrucht-Bewegungen oder Trocknungsereignisse erfasst.</p>
          ) : (
            <>
              <div className="kpis">
                <article className="kpi">
                  <span>Eingang 30 Tage</span>
                  <b>{formatTonnes(data.crops.summary.total_eingang_t)}</b>
                </article>
                <article className="kpi">
                  <span>Ausgang 30 Tage</span>
                  <b>{formatTonnes(data.crops.summary.total_ausgang_t)}</b>
                </article>
                <article className="kpi">
                  <span>Saldo</span>
                  <b>{formatTonnes(data.crops.summary.saldo_t)}</b>
                </article>
                <article className="kpi">
                  <span>Zugeordnet</span>
                  <b>{data.crops.summary.matched_count}</b>
                </article>
              </div>
              {data.crops.latestEvent ? (
                <p className="muted">
                  Letztes Stromverbrauchsereignis: {formatBerlin(data.crops.latestEvent.start_at)} ·{" "}
                  {formatKwh(data.crops.latestEvent.energy_kwh)}
                </p>
              ) : null}
              {data.crops.recent.length > 0 ? (
                <ul className="event-links">
                  {data.crops.recent.map((movement) => (
                    <li key={movement.id}>
                      {movement.direction === "eingang" ? "Eingang" : "Ausgang"} · {movement.article_name} ·{" "}
                      {formatTonnes(movement.net_weight_t)} · {formatBerlin(movement.occurred_at)}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          )}
        </section>
      ) : null}
      {data?.empty ? (
        <section className="panel empty">
          <h2>Noch keine Messwerte</h2>
          <p className="lede">
            Sobald der KC868-A16 den ersten Stand des Schneider iEM3350 sendet, erscheinen hier Leistung, Zählerstand
            und Verbrauch. Bis dahin können Sie einen Zählerstand von Hand nachtragen.
          </p>
          <div className="actions">
            <a className="btn primary" href="/protokoll">Zum Protokoll</a>
            <a className="btn" href="/einstellungen">Zur KC868-Anbindung</a>
          </div>
        </section>
      ) : null}
      {data && !data.empty && data.latest ? (
        <>
          <div className="status-grid">
            <section className="panel">
              <div className="panel-head">
                <h2>Live-Status</h2>
                <span className={data.online ? "tag ok" : "tag bad"}>{data.online ? "Online" : "Offline / veraltet"}</span>
              </div>
              <p className="muted">Aktuelle Leistung</p>
              <p className="live-power">{formatKw(data.electrical?.powerKw)}</p>
              <p>
                Zählerstand <strong>{formatKwh(data.latest.energyKwh)}</strong>
              </p>
              <p className="muted" style={{ marginTop: "0.4rem" }}>
                Letzter Messwert: {formatBerlin(data.latest.recordedAt)}
              </p>
              {data.electrical && data.electrical.recordedAt !== data.latest.recordedAt ? (
                <p className="muted" style={{ marginTop: "0.35rem" }}>
                  Leistung und Phasen vom {formatBerlin(data.electrical.recordedAt)}
                </p>
              ) : null}
            </section>
            <section className="panel">
              <div className="panel-head">
                <h2>Phasen</h2>
                <span className="muted">{formatHz(data.electrical?.frequencyHz)}</span>
              </div>
              <div className="phases">
                <div className="phase">
                  <span className="muted">L1</span>
                  <b>{formatAmp(data.electrical?.currentL1)}</b>
                  <span>{formatVolt(data.electrical?.voltageL1n)}</span>
                </div>
                <div className="phase">
                  <span className="muted">L2</span>
                  <b>{formatAmp(data.electrical?.currentL2)}</b>
                  <span>{formatVolt(data.electrical?.voltageL2n)}</span>
                </div>
                <div className="phase">
                  <span className="muted">L3</span>
                  <b>{formatAmp(data.electrical?.currentL3)}</b>
                  <span>{formatVolt(data.electrical?.voltageL3n)}</span>
                </div>
              </div>
            </section>
          </div>
          <div className="kpis">
            {LABELS.map(([key, label]) => (
              <article className="kpi" key={key}>
                <span>{label}</span>
                <b>{formatKwh(data.consumption[key].kwh)}</b>
                <small>
                  {data.consumption[key].costEur == null ? "Kein Strompreis hinterlegt" : formatEUR(data.consumption[key].costEur)}
                </small>
              </article>
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}
