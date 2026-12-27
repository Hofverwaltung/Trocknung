"use client";

import { useEffect, useState } from "react";

const SAMPLE = `{
  "name": "Trocknung",
  "slave_id": 1,
  "state": "online",
  "have_data": true,
  "energy_kwh": 12345.678,
  "energy_wh": 12345678,
  "power_kw": 14.520,
  "current_l1": 21.300,
  "current_l2": 20.850,
  "current_l3": 21.120,
  "voltage_l1n": 231.4,
  "voltage_l2n": 230.8,
  "voltage_l3n": 232.1,
  "frequency_hz": 50.01
}`;

export default function SettingsPage() {
  const [unit, setUnit] = useState<"eur" | "ct">("eur");
  const [price, setPrice] = useState("");
  const [ingestConfigured, setIngestConfigured] = useState(false);
  const [origin, setOrigin] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    void fetch("/api/settings")
      .then(async (response) => {
        const body = (await response.json()) as {
          priceEurPerKwh: number | null;
          priceInputUnit: "eur" | "ct";
          ingestConfigured: boolean;
          error?: string;
        };
        if (!response.ok) throw new Error(body.error || "Einstellungen konnten nicht geladen werden.");
        setUnit(body.priceInputUnit);
        setIngestConfigured(body.ingestConfigured);
        if (body.priceEurPerKwh == null) setPrice("");
        else setPrice(String(body.priceInputUnit === "ct" ? body.priceEurPerKwh * 100 : body.priceEurPerKwh).replace(".", ","));
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Einstellungen konnten nicht geladen werden."));
  }, []);

  const url = `${origin || ""}/api/readings`;
  const curl = `curl -X POST "${url}" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer $TROCKNUNG_INGEST_TOKEN" \\
  -d @- <<'EOF'
${SAMPLE}
EOF`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Einstellungen</h1>
          <p className="lede">Strompreis und Anbindung des KC868-A16 an 192.168.1.44.</p>
        </div>
      </div>
      {error ? <p className="notice bad">{error}</p> : null}
      {message ? <p className="notice ok">{message}</p> : null}
      <section className="panel">
        <div className="panel-head">
          <h2>Strompreis</h2>
        </div>
        <p className="lede">
          Voreingestellt sind 0,247 €/kWh. Der Preis lässt sich hier ändern. Ohne Preis zeigt die Übersicht nur
          Kilowattstunden.
        </p>
        <form
          className="form-grid"
          style={{ marginTop: "0.8rem" }}
          onSubmit={(event) => {
            event.preventDefault();
            void fetch("/api/settings", {
              method: "PUT",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ price, unit }),
            })
              .then(async (response) => {
                const body = (await response.json()) as { error?: string };
                if (!response.ok) throw new Error(body.error || "Preis konnte nicht gespeichert werden.");
                setMessage("Strompreis gespeichert.");
                setError("");
              })
              .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Preis konnte nicht gespeichert werden."));
          }}
        >
          <label>
            Preis
            <input value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" placeholder="0,247" />
          </label>
          <label>
            Einheit
            <select value={unit} onChange={(event) => setUnit(event.target.value === "ct" ? "ct" : "eur")}>
              <option value="eur">€/kWh</option>
              <option value="ct">ct/kWh</option>
            </select>
          </label>
          <div className="actions">
            <button className="btn primary" type="submit">
              Preis speichern
            </button>
          </div>
        </form>
      </section>
      <section className="panel" style={{ marginTop: "0.9rem" }}>
        <div className="panel-head">
          <h2>KC868-Anbindung</h2>
          <span className={ingestConfigured ? "tag ok" : "tag bad"}>{ingestConfigured ? "Ingest-Schlüssel gesetzt" : "Ingest-Schlüssel fehlt"}</span>
        </div>
        <p>
          Ziel-URL: <strong>{url}</strong>
        </p>
        <p className="lede" style={{ marginTop: "0.5rem" }}>
          Der Controller sendet das lokale Modbus-JSON per HTTP POST. Die Kopfzeile ist{" "}
          <strong>Authorization: Bearer</strong> oder <strong>X-API-Key</strong> mit dem Geheimnis{" "}
          <strong>TROCKNUNG_INGEST_TOKEN</strong>. Den Wert kopieren Sie aus Apps &gt; App Secrets. Er wird hier nicht
          angezeigt. Die Oberfläche bleibt hinter APP_LOGIN_PASSWORD oder TROCKNUNG_LOGIN_PASSWORD.
        </p>
        <h2 style={{ marginTop: "1rem" }}>Erwartetes JSON</h2>
        <pre>{SAMPLE}</pre>
        <h2 style={{ marginTop: "1rem" }}>curl-Test</h2>
        <pre>{curl}</pre>
      </section>
    </>
  );
}
