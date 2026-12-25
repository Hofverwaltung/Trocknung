"use client";

import { useEffect, useState } from "react";
import { BarChart, LineChart } from "@/components/charts";
import { PeriodBar } from "@/components/period-bar";
import { formatBerlin, formatBerlinClock } from "@/lib/time";

type Series = {
  from: string;
  to: string;
  bucket: "hour" | "day";
  power: { t: string; kw: number }[];
  consumption: { label: string; kwh: number }[];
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

export default function SeriesPage() {
  const [period, setPeriod] = useState("heute");
  const [from, setFrom] = useState(() => localValue(new Date(Date.now() - 6 * 3_600_000)));
  const [to, setTo] = useState(() => localValue(new Date()));
  const [data, setData] = useState<Series | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams({ period });
    if (period === "custom") {
      params.set("from", from);
      params.set("to", to);
    }
    void fetch(`/api/series?${params}`)
      .then(async (response) => {
        const body = (await response.json()) as Series & { error?: string };
        if (!response.ok) throw new Error(body.error || "Verlauf konnte nicht geladen werden.");
        setData(body);
        setError("");
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Verlauf konnte nicht geladen werden."));
  }, [period, from, to]);

  const powerDays = new Set((data?.power ?? []).map((point) => formatBerlin(point.t).slice(0, 10)));
  const powerPoints =
    data?.power.map((point) => ({
      label: powerDays.size > 1 ? formatBerlin(point.t).slice(0, 17) : formatBerlinClock(point.t),
      value: point.kw,
    })) ?? [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Verlauf</h1>
          <p className="lede">Wirkleistung und Verbrauch der Trocknung im gewählten Zeitraum.</p>
        </div>
      </div>
      <section className="panel">
        <PeriodBar
          period={period}
          from={from}
          to={to}
          onChange={(next) => {
            setPeriod(next.period);
            setFrom(next.from);
            setTo(next.to);
          }}
        />
      </section>
      {error ? <p className="notice bad" style={{ marginTop: "0.9rem" }}>{error}</p> : null}
      {data && data.power.length === 0 && data.consumption.every((bucket) => bucket.kwh === 0) ? (
        <section className="panel empty" style={{ marginTop: "0.9rem" }}>
          <h2>Keine Messwerte in diesem Zeitraum</h2>
          <p className="lede">Wählen Sie einen anderen Zeitraum oder warten Sie auf den nächsten Stand vom KC868-A16.</p>
        </section>
      ) : null}
      {data && (data.power.length > 0 || data.consumption.some((bucket) => bucket.kwh > 0)) ? (
        <>
          <section className="panel" style={{ marginTop: "0.9rem" }}>
            <div className="panel-head">
              <h2>Wirkleistung</h2>
              <span className="muted">kW</span>
            </div>
            {data.power.length === 0 ? <p className="muted">Keine Leistungswerte in diesem Zeitraum.</p> : <LineChart points={powerPoints} />}
          </section>
          <section className="panel" style={{ marginTop: "0.9rem" }}>
            <div className="panel-head">
              <h2>Verbrauch</h2>
              <span className="muted">{data.bucket === "hour" ? "kWh je Stunde" : "kWh je Tag"}</span>
            </div>
            <BarChart points={data.consumption.map((bucket) => ({ label: bucket.label, value: bucket.kwh }))} />
          </section>
        </>
      ) : null}
    </>
  );
}
