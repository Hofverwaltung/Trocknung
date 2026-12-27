"use client";

import { useEffect, useMemo, useState } from "react";
import { formatBaselinePower, formatEUR, formatKwh, formatKwhPerTonne, formatKw, formatTonnes } from "@/lib/format";
import { formatBerlin } from "@/lib/time";
import { samplesNear, type MoistureSample } from "@/lib/moisture-ui";

type Movement = {
  id: string;
  direction: "eingang" | "ausgang";
  article_name: string;
  article_number: string | null;
  net_weight_t: number;
  occurred_at: string;
  customer_supplier: string | null;
  vehicle: string | null;
  belegnummer: string | null;
  vorgangs_nr: string | null;
  dokument_id: string | null;
  match_status: "matched" | "unmatched" | "manual";
  match_note: string | null;
  power_event_start: string | null;
  power_event_end: string | null;
  power_event_energy_kwh: number | null;
  power_event_peak_kw: number | null;
  carrier: string | null;
  field_name: string | null;
  contract_nr: string | null;
  info_text: string | null;
  first_weighing_at: string | null;
  first_weight_t: number | null;
  second_weighing_at: string | null;
  second_weight_t: number | null;
  source_filename: string | null;
  source_path: string | null;
  net_energy_kwh?: number | null;
  net_kwh_per_t?: number | null;
  baseline_power_kw?: number | null;
  baseline_energy_kwh?: number | null;
};

type Summary = {
  total_eingang_t: number;
  total_ausgang_t: number;
  saldo_t: number;
  count: number;
  matched_count: number;
  by_article: Array<{ article_name: string; eingang_t: number; ausgang_t: number; saldo_t: number; count: number }>;
};

type PowerEvent = {
  event_key: string;
  start_at: string;
  end_at: string;
  duration_minutes: number;
  energy_kwh: number;
  peak_power_kw: number;
  avg_power_kw: number;
  estimated_cost_eur: number | null;
  reading_count: number;
  linked_movements: Movement[];
  baseline_power_kw: number;
  baseline_energy_kwh: number;
  net_energy_kwh: number;
  net_estimated_cost_eur: number | null;
};

const emptyForm = {
  direction: "eingang" as "eingang" | "ausgang",
  article_name: "",
  article_number: "",
  net_weight_t: "",
  occurred_at: "",
  customer_supplier: "",
  vehicle: "",
  carrier: "",
  belegnummer: "",
  vorgangs_nr: "",
  dokument_id: "",
  field_name: "",
  contract_nr: "",
  info_text: "",
  match_note: "",
  event_key: "",
};

function localValue(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date();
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

export default function CropsPage() {
  const [direction, setDirection] = useState("");
  const [article, setArticle] = useState("");
  const [matchStatus, setMatchStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [movements, setMovements] = useState<Movement[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [events, setEvents] = useState<PowerEvent[]>([]);
  const [moisture, setMoisture] = useState<MoistureSample[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Movement | null>(null);
  const [form, setForm] = useState(emptyForm);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (direction) params.set("direction", direction);
    if (article) params.set("article", article);
    if (matchStatus) params.set("match_status", matchStatus);
    if (from) params.set("from", new Date(from).toISOString());
    if (to) params.set("to", new Date(to).toISOString());
    return params;
  }, [direction, article, matchStatus, from, to]);

  const load = () => {
    void Promise.all([
      fetch(`/api/movements?${query}`).then(async (response) => {
        const body = (await response.json()) as { movements: Movement[]; summary: Summary; error?: string };
        if (!response.ok) throw new Error(body.error || "Bewegungen konnten nicht geladen werden.");
        return body;
      }),
      fetch(`/api/power-events?${query}`).then(async (response) => {
        const body = (await response.json()) as { events: PowerEvent[]; error?: string };
        if (!response.ok) throw new Error(body.error || "Stromverbrauchsereignisse konnten nicht geladen werden.");
        return body;
      }),
      fetch("/api/moisture-samples?limit=200").then(async (response) => {
        const body = (await response.json()) as { samples: MoistureSample[]; error?: string };
        if (!response.ok) throw new Error(body.error || "Feuchteproben konnten nicht geladen werden.");
        return body;
      }),
    ])
      .then(([movementBody, eventBody, moistureBody]) => {
        setMovements(movementBody.movements);
        setSummary(movementBody.summary);
        setEvents(eventBody.events);
        setMoisture(moistureBody.samples);
        setError("");
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Daten konnten nicht geladen werden."));
  };

  useEffect(() => {
    load();
  }, [query]);

  const articles = summary?.by_article.map((item) => item.article_name) ?? [];

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm, occurred_at: localValue() });
    setOpen(true);
  };

  const openEdit = (movement: Movement) => {
    setEditing(movement);
    setForm({
      direction: movement.direction,
      article_name: movement.article_name,
      article_number: movement.article_number ?? "",
      net_weight_t: String(movement.net_weight_t),
      occurred_at: localValue(movement.occurred_at),
      customer_supplier: movement.customer_supplier ?? "",
      vehicle: movement.vehicle ?? "",
      carrier: movement.carrier ?? "",
      belegnummer: movement.belegnummer ?? "",
      vorgangs_nr: movement.vorgangs_nr ?? "",
      dokument_id: movement.dokument_id ?? "",
      field_name: movement.field_name ?? "",
      contract_nr: movement.contract_nr ?? "",
      info_text: movement.info_text ?? "",
      match_note: movement.match_note ?? "",
      event_key: events.find((event) => event.start_at === movement.power_event_start)?.event_key ?? "",
    });
    setOpen(true);
  };

  const save = () => {
    const selected = events.find((event) => event.event_key === form.event_key);
    const payload = {
      direction: form.direction,
      article_name: form.article_name,
      article_number: form.article_number,
      net_weight_t: Number(form.net_weight_t.replace(",", ".")),
      occurred_at: form.occurred_at,
      customer_supplier: form.customer_supplier,
      vehicle: form.vehicle,
      carrier: form.carrier,
      belegnummer: form.belegnummer,
      vorgangs_nr: form.vorgangs_nr,
      dokument_id: form.dokument_id,
      field_name: form.field_name,
      contract_nr: form.contract_nr,
      info_text: form.info_text,
      match_note: form.match_note,
      match_status: selected ? "manual" : "unmatched",
      power_event_start: selected?.start_at ?? null,
      power_event_end: selected?.end_at ?? null,
      power_event_energy_kwh: selected?.energy_kwh ?? null,
      power_event_peak_kw: selected?.peak_power_kw ?? null,
    };
    const request = editing
      ? fetch(`/api/movements/${editing.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        })
      : fetch("/api/movements", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
    void request
      .then(async (response) => {
        const body = (await response.json()) as { error?: string };
        if (!response.ok) throw new Error(body.error || "Bewegung konnte nicht gespeichert werden.");
        setOpen(false);
        setMessage(editing ? "Bewegung aktualisiert." : "Bewegung erfasst.");
        load();
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Bewegung konnte nicht gespeichert werden."));
  };

  const remove = (movement: Movement) => {
    if (!window.confirm("Diese Bewegung wirklich löschen?")) return;
    void fetch(`/api/movements/${movement.id}`, { method: "DELETE" })
      .then(async (response) => {
        const body = (await response.json()) as { error?: string };
        if (!response.ok) throw new Error(body.error || "Bewegung konnte nicht gelöscht werden.");
        setMessage("Bewegung gelöscht.");
        load();
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Bewegung konnte nicht gelöscht werden."));
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Marktfrüchte</h1>
          <p className="lede">Artikelbewegungen aus Ein- und Ausgangs-Wiegenoten, Zeiten in Europe/Berlin.</p>
        </div>
        <div className="actions" style={{ marginTop: 0 }}>
          <a className="btn" href={`/api/movements?${query}&format=csv`}>
            CSV-Export
          </a>
          <button className="btn primary" type="button" onClick={openCreate}>
            Bewegung erfassen
          </button>
        </div>
      </div>
      {error ? <p className="notice bad">{error}</p> : null}
      {message ? <p className="notice ok">{message}</p> : null}

      <div className="kpis">
        <article className="kpi">
          <span>Eingang gesamt</span>
          <b>{formatTonnes(summary?.total_eingang_t)}</b>
        </article>
        <article className="kpi">
          <span>Ausgang gesamt</span>
          <b>{formatTonnes(summary?.total_ausgang_t)}</b>
        </article>
        <article className="kpi">
          <span>Saldo</span>
          <b>{formatTonnes(summary?.saldo_t)}</b>
        </article>
        <article className="kpi">
          <span>Zugeordnete Ereignisse</span>
          <b>{summary?.matched_count ?? 0}</b>
        </article>
      </div>

      {summary && summary.by_article.length > 0 ? (
        <section className="panel">
          <div className="panel-head">
            <h2>Nach Marktfrucht</h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Marktfrucht</th>
                  <th className="num">Eingang</th>
                  <th className="num">Ausgang</th>
                  <th className="num">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {summary.by_article.map((item) => (
                  <tr key={item.article_name}>
                    <td>{item.article_name}</td>
                    <td className="num">{formatTonnes(item.eingang_t)}</td>
                    <td className="num">{formatTonnes(item.ausgang_t)}</td>
                    <td className="num">{formatTonnes(item.saldo_t)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="panel">
        <div className="form-grid">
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
            <input list="crop-articles" value={article} onChange={(event) => setArticle(event.target.value)} />
            <datalist id="crop-articles">
              {articles.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>
          <label>
            Von
            <input type="datetime-local" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label>
            Bis
            <input type="datetime-local" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
          <label>
            Zuordnung
            <select value={matchStatus} onChange={(event) => setMatchStatus(event.target.value)}>
              <option value="">Alle</option>
              <option value="matched">Zugeordnet</option>
              <option value="manual">Manuell</option>
              <option value="unmatched">Offen</option>
            </select>
          </label>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Bewegungen</h2>
          <span className="muted">{summary?.count ?? 0} Einträge</span>
        </div>
        {movements.length === 0 ? (
          <p className="lede">Noch keine Marktfrucht-Bewegungen erfasst.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Richtung</th>
                  <th>Datum/Uhrzeit</th>
                  <th>Marktfrucht</th>
                  <th className="num">Netto</th>
                  <th>Kunde/Lieferant</th>
                  <th>Fahrzeug</th>
                  <th>Beleg / Vorgang</th>
                  <th>Stromverbrauchsereignis</th>
                  <th>Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((movement) => (
                  <tr key={movement.id}>
                    <td>
                      <span className={movement.direction === "eingang" ? "tag ok" : "tag bad"}>
                        {movement.direction === "eingang" ? "Eingang" : "Ausgang"}
                      </span>
                    </td>
                    <td>{formatBerlin(movement.occurred_at)}</td>
                    <td>{movement.article_name}</td>
                    <td className="num">{formatTonnes(movement.net_weight_t)}</td>
                    <td>{movement.customer_supplier ?? "–"}</td>
                    <td>{movement.vehicle ?? "–"}</td>
                    <td>
                      {movement.belegnummer ?? "–"} / {movement.vorgangs_nr ?? "–"}
                    </td>
                    <td>
                      {movement.power_event_start ? (
                        <>
                          {formatBerlin(movement.power_event_start)} · netto {formatKwh(movement.net_energy_kwh ?? movement.power_event_energy_kwh)}
                          <div className="muted">
                            brutto {formatKwh(movement.power_event_energy_kwh)} · Grundlast {formatBaselinePower(movement.baseline_power_kw)} ·{" "}
                            {formatKwhPerTonne(movement.net_kwh_per_t)}
                          </div>
                        </>
                      ) : (
                        "Kein Ereignis"
                      )}
                    </td>
                    <td>
                      <div className="actions" style={{ marginTop: 0 }}>
                        <button className="btn" type="button" onClick={() => openEdit(movement)}>
                          Bearbeiten
                        </button>
                        <button className="btn" type="button" onClick={() => remove(movement)}>
                          Löschen
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Feuchteproben</h2>
          <a className="btn" href="/api/moisture-samples?format=csv">CSV-Export</a>
        </div>
        {moisture.length === 0 ? (
          <p className="lede">Noch keine Feuchteproben erfasst. <a href="/lagermeister">Lagermeister öffnen</a></p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Zeitpunkt</th>
                  <th>Probenahmepunkt</th>
                  <th className="num">Feuchte</th>
                  <th>Fruchtart</th>
                  <th>Notiz</th>
                </tr>
              </thead>
              <tbody>
                {moisture.slice(0, 12).map((sample) => (
                  <tr key={sample.id}>
                    <td>{formatBerlin(sample.sampled_at)}</td>
                    <td>{sample.sampling_point}</td>
                    <td className="num">{String(sample.moisture_percent).replace(".", ",")} %</td>
                    <td>{sample.article_name ?? "–"}</td>
                    <td>{sample.note ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Stromverbrauchsereignisse</h2>
          <span className="muted">{events.length} erkannt</span>
        </div>
        {events.length === 0 ? (
          <p className="lede">Noch keine Trocknungsereignisse aus den Messwerten erkannt.</p>
        ) : (
          <div className="stack">
            {events.map((event) => (
              <article className="event-card" key={event.event_key}>
                <div className="panel-head">
                  <h2>
                    {formatBerlin(event.start_at)} – {formatBerlin(event.end_at)}
                  </h2>
                  <span className="muted">{event.duration_minutes} min</span>
                </div>
                <p>
                  Netto <strong>{formatKwh(event.net_energy_kwh)}</strong> ohne Ruhestrom · Peak {formatKw(event.peak_power_kw)} ·{" "}
                  {event.net_estimated_cost_eur == null ? "Kein Strompreis hinterlegt" : formatEUR(event.net_estimated_cost_eur)}
                  <div className="muted">
                    Brutto {formatKwh(event.energy_kwh)} · Grundlast {formatBaselinePower(event.baseline_power_kw)} in der Ruhephase vor
                    dem Ereignis · abgezogen {formatKwh(event.baseline_energy_kwh)}
                  </div>
                </p>
                {samplesNear(moisture, [event.start_at, event.end_at, ...event.linked_movements.map((item) => item.occurred_at)]).length > 0 ? (
                  <ul className="event-links">
                    {samplesNear(moisture, [event.start_at, event.end_at, ...event.linked_movements.map((item) => item.occurred_at)]).map((sample) => (
                      <li key={sample.id}>
                        Feuchte {String(sample.moisture_percent).replace(".", ",")} % · {sample.sampling_point} · {formatBerlin(sample.sampled_at)}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {event.linked_movements.length === 0 ? (
                  <p className="muted" style={{ marginTop: "0.5rem" }}>
                    Keine Marktfrucht zugeordnet.
                  </p>
                ) : (
                  <ul className="event-links">
                    {event.linked_movements.map((movement) => (
                      <li key={movement.id}>
                        {movement.direction === "eingang" ? "Eingang" : "Ausgang"} · {movement.article_name} ·{" "}
                        {formatTonnes(movement.net_weight_t)} · {formatBerlin(movement.occurred_at)}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {open ? (
        <div className="modal-backdrop" role="presentation" onClick={() => setOpen(false)}>
          <section className="panel modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <div className="panel-head">
              <h2>{editing ? "Bewegung bearbeiten" : "Bewegung erfassen"}</h2>
            </div>
            <div className="form-grid">
              <label>
                Richtung
                <select
                  value={form.direction}
                  onChange={(event) => setForm({ ...form, direction: event.target.value as "eingang" | "ausgang" })}
                >
                  <option value="eingang">Eingang</option>
                  <option value="ausgang">Ausgang</option>
                </select>
              </label>
              <label>
                Marktfrucht
                <input value={form.article_name} onChange={(event) => setForm({ ...form, article_name: event.target.value })} />
              </label>
              <label>
                Netto (t)
                <input value={form.net_weight_t} onChange={(event) => setForm({ ...form, net_weight_t: event.target.value })} />
              </label>
              <label>
                Datum/Uhrzeit
                <input
                  type="datetime-local"
                  value={form.occurred_at}
                  onChange={(event) => setForm({ ...form, occurred_at: event.target.value })}
                />
              </label>
              <label>
                Kunde/Lieferant
                <input
                  value={form.customer_supplier}
                  onChange={(event) => setForm({ ...form, customer_supplier: event.target.value })}
                />
              </label>
              <label>
                Fahrzeug
                <input value={form.vehicle} onChange={(event) => setForm({ ...form, vehicle: event.target.value })} />
              </label>
              <label>
                Belegnummer
                <input value={form.belegnummer} onChange={(event) => setForm({ ...form, belegnummer: event.target.value })} />
              </label>
              <label>
                Vorgangs Nr.
                <input value={form.vorgangs_nr} onChange={(event) => setForm({ ...form, vorgangs_nr: event.target.value })} />
              </label>
              <label>
                Dokument ID
                <input value={form.dokument_id} onChange={(event) => setForm({ ...form, dokument_id: event.target.value })} />
              </label>
              <label>
                Stromverbrauchsereignis
                <select value={form.event_key} onChange={(event) => setForm({ ...form, event_key: event.target.value })}>
                  <option value="">Kein Ereignis</option>
                  {events.map((event) => (
                    <option key={event.event_key} value={event.event_key}>
                      {formatBerlin(event.start_at)} · netto {formatKwh(event.net_energy_kwh)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Notiz
                <input value={form.match_note} onChange={(event) => setForm({ ...form, match_note: event.target.value })} />
              </label>
            </div>
            <div className="actions">
              <button className="btn primary" type="button" onClick={save}>
                Speichern
              </button>
              <button className="btn" type="button" onClick={() => setOpen(false)}>
                Abbrechen
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
