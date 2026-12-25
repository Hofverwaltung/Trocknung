"use client";

const PERIODS = [
  ["heute", "Heute"],
  ["24h", "24h"],
  ["7tage", "7 Tage"],
  ["30tage", "30 Tage"],
  ["custom", "Benutzerdefiniert"],
] as const;

export function PeriodBar({
  period,
  from,
  to,
  onChange,
}: {
  period: string;
  from: string;
  to: string;
  onChange: (next: { period: string; from: string; to: string }) => void;
}) {
  return (
    <div className="stack">
      <div className="tabs" role="tablist">
        {PERIODS.map(([id, label]) => (
          <button
            key={id}
            className="btn"
            type="button"
            aria-selected={period === id}
            onClick={() => onChange({ period: id, from, to })}
          >
            {label}
          </button>
        ))}
      </div>
      {period === "custom" ? (
        <div className="form-grid" style={{ marginTop: "0.7rem" }}>
          <label>
            Von
            <input
              type="datetime-local"
              value={from}
              onChange={(event) => onChange({ period, from: event.target.value, to })}
            />
          </label>
          <label>
            Bis
            <input
              type="datetime-local"
              value={to}
              onChange={(event) => onChange({ period, from, to: event.target.value })}
            />
          </label>
        </div>
      ) : null}
    </div>
  );
}
