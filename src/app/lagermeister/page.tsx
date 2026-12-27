"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatBerlin } from "@/lib/time";
import { HOLD_DELAY_MS, HOLD_INTERVAL_MS, MOISTURE_DEFAULT, clampMoisture, formatMoisture, stepMoisture } from "@/lib/moisture-step";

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

const CROPS = ["Weizen", "Gerste", "Raps", "Roggen", "Mais", "Hafer", "Ackerbohnen"] as const;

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

function HoldButton({
  label,
  className,
  onTap,
  onHoldStep,
}: {
  label: string;
  className?: string;
  onTap: () => void;
  onHoldStep: () => void;
}) {
  const timer = useRef<number | null>(null);
  const interval = useRef<number | null>(null);
  const holding = useRef(false);

  const stop = () => {
    if (timer.current != null) window.clearTimeout(timer.current);
    if (interval.current != null) window.clearInterval(interval.current);
    timer.current = null;
    interval.current = null;
  };

  useEffect(() => stop, []);

  return (
    <button
      type="button"
      className={className}
      onPointerDown={(event) => {
        event.preventDefault();
        stop();
        holding.current = false;
        timer.current = window.setTimeout(() => {
          holding.current = true;
          onHoldStep();
          interval.current = window.setInterval(onHoldStep, HOLD_INTERVAL_MS);
        }, HOLD_DELAY_MS);
      }}
      onPointerUp={() => {
        const wasHolding = holding.current;
        stop();
        holding.current = false;
        if (!wasHolding) onTap();
      }}
      onPointerCancel={() => {
        stop();
        holding.current = false;
      }}
      onPointerLeave={() => {
        stop();
        holding.current = false;
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {label}
    </button>
  );
}

export default function LagermeisterPage() {
  const [point, setPoint] = useState<string>("Trockner Ausgang");
  const [customPoint, setCustomPoint] = useState("");
  const [savedPoints, setSavedPoints] = useState<string[]>([]);
  const [crop, setCrop] = useState<string>("Weizen");
  const [customCrop, setCustomCrop] = useState("");
  const [moisture, setMoisture] = useState(MOISTURE_DEFAULT);
  const [when, setWhen] = useState(localValue);
  const [hl, setHl] = useState("");
  const [note, setNote] = useState("");
  const [samples, setSamples] = useState<Sample[]>([]);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [banner, setBanner] = useState(false);

  const selectedPoint = point === "Sonstiger Punkt…" ? customPoint.trim() : point;
  const selectedCrop = crop === "Sonstige…" ? customCrop.trim() : crop;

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
    const storedCrop = window.localStorage.getItem("lagermeister-crop");
    if (storedCrop) {
      if (CROPS.includes(storedCrop as (typeof CROPS)[number])) setCrop(storedCrop);
      else {
        setCrop("Sonstige…");
        setCustomCrop(storedCrop);
      }
    }
    const storedMoisture = window.localStorage.getItem("lagermeister-moisture");
    if (storedMoisture != null && storedMoisture !== "") {
      const parsed = Number(storedMoisture);
      if (Number.isFinite(parsed)) setMoisture(clampMoisture(parsed));
    }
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

  const bump = (delta: number) => setMoisture((current) => stepMoisture(current, delta));

  const save = () => {
    if (!selectedPoint) {
      setError("Bitte einen Probenahmepunkt wählen.");
      return;
    }
    if (!selectedCrop) {
      setError("Bitte eine Kultur wählen.");
      return;
    }
    const payload = {
      sampling_point: selectedPoint,
      moisture_percent: clampMoisture(moisture),
      sampled_at: when,
      article_name: selectedCrop,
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
        window.localStorage.setItem("lagermeister-crop", selectedCrop);
        window.localStorage.setItem("lagermeister-moisture", String(clampMoisture(moisture)));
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
    if (sample.article_name && CROPS.includes(sample.article_name as (typeof CROPS)[number])) {
      setCrop(sample.article_name);
      setCustomCrop("");
    } else if (sample.article_name) {
      setCrop("Sonstige…");
      setCustomCrop(sample.article_name);
    }
    setMoisture(clampMoisture(sample.moisture_percent));
    setWhen(localValue(new Date(sample.sampled_at)));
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

        <div className="panel-head" style={{ marginTop: "1rem" }}>
          <h2>Kultur</h2>
        </div>
        <div className="lm-points">
          {CROPS.map((item) => (
            <button key={item} type="button" className={crop === item ? "active" : undefined} onClick={() => setCrop(item)}>
              {item}
            </button>
          ))}
          <button type="button" className={crop === "Sonstige…" ? "active" : undefined} onClick={() => setCrop("Sonstige…")}>
            Sonstige…
          </button>
        </div>
        {crop === "Sonstige…" ? (
          <label style={{ marginTop: "0.7rem" }}>
            Eigene Kultur
            <input value={customCrop} onChange={(event) => setCustomCrop(event.target.value)} />
          </label>
        ) : null}

        <div className="lm-stepper">
          <p className="muted">Feuchtigkeit</p>
          <div className="lm-stepper-main">
            <HoldButton label="−" className="lm-step" onTap={() => bump(-0.1)} onHoldStep={() => bump(-1)} />
            <strong>{formatMoisture(moisture)} %</strong>
            <HoldButton label="+" className="lm-step" onTap={() => bump(0.1)} onHoldStep={() => bump(1)} />
          </div>
        </div>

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
          <summary>Optional: HL-Gewicht, Notiz</summary>
          <div className="form-grid" style={{ marginTop: "0.7rem" }}>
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
                  {formatMoisture(sample.moisture_percent)} % · {sample.sampling_point}
                  {sample.article_name ? ` · ${sample.article_name}` : ""}
                </strong>
                <p className="muted">
                  {formatBerlin(sample.sampled_at)}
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
