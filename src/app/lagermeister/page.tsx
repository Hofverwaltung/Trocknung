"use client";

import { useEffect, useMemo, useState } from "react";
import { formatBerlin } from "@/lib/time";

type Sample = {
  id: string;
  sampled_at: string;
  sampling_point: string;
  moisture_percent: number;
  article_name: string | null;
  hectoliter_weight: number | null;
  note: string | null;
};

const POINTS = [
  "Annahme / Gosse",
  "Trockner Eingang",
  "Trockner Ausgang",
  "Nasszelle 1",
  "Nasszelle 2",
  "Verladung",
] as const;

function localValue(date = new Date()): string {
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

function parseMoisture(value: string): number | null {
  const parsed = Number(value.trim().replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

export default function LagermeisterPage() {
  const [point, setPoint] = useState<string>("Trockner Ausgang");
  const [customPoint, setCustomPoint] = useState("");
  const [savedPoints, setSavedPoints] = useState<string[]>([]);
  const [moisture, setMoisture] = useState("");
  const [when, setWhen] = useState(localValue);
  const [article, setArticle] = useState("");
  const [hl, setHl] = useState("");
  const [note, setNote] = useState("");
  const [samples, setSamples] = useState<Sample[]>([]);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [banner, setBanner] = useState(false);

  const selectedPoint = point === "Sonstiger Punkt…" ? customPoint.trim() : point;

  const load = () => {
    void fetch("/api/moisture-samples?limit=20")
      .then(async (response) => {
        const body = (await response.json()) as { samples: Sample[]; error?: string };
        if (!response.ok) throw new Error(body.error || "Messungen konnten nicht geladen werden.");
        setSamples(body.samples);
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Messungen konnten nicht geladen werden."));
  };

  useEffect(() => {
    load();
    const stored = window.localStorage.getItem("lagermeister-points");
    if (stored) setSavedPoints(JSON.parse(stored) as string[]);
    const standalone = window.matchMedia("(display-mode: standalone)").matches;
    setBanner(!standalone && window.localStorage.getItem("lagermeister-banner") !== "off");
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/lagermeister-sw.js");
    }
  }, []);

  const chips = useMemo(
    () => savedPoints.filter((item) => !POINTS.includes(item as (typeof POINTS)[number])),
    [savedPoints],
  );

  const save = () => {
    const value = parseMoisture(moisture);
    if (!selectedPoint) {
      setError("Bitte einen Probenahmepunkt wählen.");
      return;
    }
    if (value == null || value < 0 || value > 50) {
      setError("Feuchte muss zwischen 0 und 50 % liegen.");
      return;
    }
    const payload = {
      sampling_point: selectedPoint,
      moisture_percent: moisture,
      sampled_at: when,
      article_name: article,
      hectoliter_weight: hl,
      note,
    };
    const request = editing
      ? fetch(`/api/moisture-samples/${editing}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        })
      : fetch("/api/moisture-samples", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
    void request
      .then(async (response) => {
        const body = (await response.json()) as { error?: string };
        if (!response.ok) throw new Error(body.error || "Messung konnte nicht gespeichert werden.");
        if (point === "Sonstiger Punkt…" && selectedPoint) {
          const next = [...new Set([selectedPoint, ...savedPoints])].slice(0, 8);
          setSavedPoints(next);
          window.localStorage.setItem("lagermeister-points", JSON.stringify(next));
        }
        setMoisture("");
        setNote("");
        setWhen(localValue());
        setEditing(null);
        setError("");
        setToast("Messung gespeichert");
        window.setTimeout(() => setToast(""), 1800);
        load();
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Messung konnte nicht gespeichert werden."));
  };

  const startEdit = (sample: Sample) => {
    setEditing(sample.id);
    if (POINTS.includes(sample.sampling_point as (typeof POINTS)[number])) {
      setPoint(sample.sampling_point);
      setCustomPoint("");
    } else {
      setPoint("Sonstiger Punkt…");
      setCustomPoint(sample.sampling_point);
    }
    setMoisture(String(sample.moisture_percent).replace(".", ","));
    setWhen(localValue(new Date(sample.sampled_at)));
    setArticle(sample.article_name ?? "");
    setHl(sample.hectoliter_weight == null ? "" : String(sample.hectoliter_weight).replace(".", ","));
    setNote(sample.note ?? "");
  };

  const remove = (sample: Sample) => {
    if (!window.confirm("Diese Messung wirklich löschen?")) return;
    void fetch(`/api/moisture-samples/${sample.id}`, { method: "DELETE" })
      .then(async (response) => {
        const body = (await response.json()) as { error?: string };
        if (!response.ok) throw new Error(body.error || "Messung konnte nicht gelöscht werden.");
        load();
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Messung konnte nicht gelöscht werden."));
  };

  return (
    <div className="lm-app">
      <div className="lm-top">
        <div>
          <p className="login-kicker">Feuchteerfassung</p>
          <h1>Lagermeister</h1>
        </div>
        <a className="btn" href="/">
          Dashboard
        </a>
      </div>

      {banner ? (
        <div className="notice lm-banner">
          <p>In Chrome auf Android: Menü öffnen und „Zum Startbildschirm hinzufügen“ tippen.</p>
          <button
            className="btn"
            type="button"
            onClick={() => {
              window.localStorage.setItem("lagermeister-banner", "off");
              setBanner(false);
            }}
          >
            Schließen
          </button>
        </div>
      ) : null}

      {error ? <p className="notice bad">{error}</p> : null}

      <section className="panel">
        <div className="panel-head">
          <h2>Probenahmepunkt</h2>
        </div>
        <div className="lm-points">
          {POINTS.map((item) => (
            <button key={item} type="button" className={point === item ? "active" : undefined} onClick={() => setPoint(item)}>
              {item}
            </button>
          ))}
          <button
            type="button"
            className={point === "Sonstiger Punkt…" ? "active" : undefined}
            onClick={() => setPoint("Sonstiger Punkt…")}
          >
            Sonstiger Punkt…
          </button>
        </div>
        {chips.length > 0 ? (
          <div className="lm-chips">
            {chips.map((item) => (
              <button
                key={item}
                className="btn"
                type="button"
                onClick={() => {
                  setPoint("Sonstiger Punkt…");
                  setCustomPoint(item);
                }}
              >
                {item}
              </button>
            ))}
          </div>
        ) : null}
        {point === "Sonstiger Punkt…" ? (
          <label style={{ marginTop: "0.7rem" }}>
            Eigener Punkt
            <input value={customPoint} onChange={(event) => setCustomPoint(event.target.value)} />
          </label>
        ) : null}

        <label className="lm-moisture">
          Feuchtigkeit (%)
          <input
            inputMode="decimal"
            value={moisture}
            onChange={(event) => setMoisture(event.target.value)}
            placeholder="14,5"
            autoFocus
          />
        </label>

        <div className="form-grid" style={{ marginTop: "0.8rem" }}>
          <label>
            Datum & Uhrzeit
            <input type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} />
          </label>
          <button className="btn" type="button" onClick={() => setWhen(localValue())} style={{ alignSelf: "end" }}>
            Jetzt
          </button>
        </div>

        <details style={{ marginTop: "0.8rem" }}>
          <summary>Optional: Fruchtart, HL-Gewicht, Notiz</summary>
          <div className="form-grid" style={{ marginTop: "0.7rem" }}>
            <label>
              Fruchtart
              <input value={article} onChange={(event) => setArticle(event.target.value)} placeholder="Weizen" />
            </label>
            <label>
              HL-Gewicht (kg/hl)
              <input inputMode="decimal" value={hl} onChange={(event) => setHl(event.target.value)} />
            </label>
            <label>
              Notiz
              <input value={note} onChange={(event) => setNote(event.target.value)} />
            </label>
          </div>
        </details>

        <button className="btn primary lm-save" type="button" onClick={save}>
          {editing ? "Messung aktualisieren" : "Messung speichern"}
        </button>
        {toast ? <p className="lm-toast">✓ {toast}</p> : null}
      </section>

      <section className="panel" style={{ marginTop: "0.9rem" }}>
        <div className="panel-head">
          <h2>Letzte Messungen</h2>
          <a className="btn" href="/api/moisture-samples?format=csv">
            CSV
          </a>
        </div>
        {samples.length === 0 ? (
          <p className="lede">Noch keine Feuchteproben erfasst.</p>
        ) : (
          <div className="lm-list">
            {samples.map((sample) => (
              <article className="lm-item" key={sample.id}>
                <strong>
                  {String(sample.moisture_percent).replace(".", ",")} % · {sample.sampling_point}
                </strong>
                <p className="muted">
                  {formatBerlin(sample.sampled_at)}
                  {sample.article_name ? ` · ${sample.article_name}` : ""}
                  {sample.note ? ` · ${sample.note}` : ""}
                </p>
                <div className="actions">
                  <button className="btn" type="button" onClick={() => startEdit(sample)}>
                    Bearbeiten
                  </button>
                  <button className="btn" type="button" onClick={() => remove(sample)}>
                    Löschen
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
