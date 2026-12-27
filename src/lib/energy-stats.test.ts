import { describe, expect, it } from "vitest";
import { computeEnergyPerTonne } from "./energy-stats";
import type { CropMovement } from "./movements";

function movement(partial: Partial<CropMovement> & Pick<CropMovement, "id" | "direction" | "article_name" | "net_weight_t">): CropMovement {
  return {
    article_number: null,
    occurred_at: "2026-07-17T05:01:58.000Z",
    first_weighing_at: null,
    first_weight_t: null,
    second_weighing_at: null,
    second_weight_t: null,
    belegnummer: null,
    vorgangs_nr: null,
    dokument_id: null,
    customer_supplier: null,
    carrier: null,
    vehicle: null,
    field_name: null,
    contract_nr: null,
    info_text: null,
    source_filename: null,
    source_path: null,
    power_event_start: null,
    power_event_end: null,
    power_event_energy_kwh: null,
    power_event_peak_kw: null,
    match_status: "unmatched",
    match_note: null,
    created_at: "2026-07-17T05:01:58.000Z",
    updated_at: "2026-07-17T05:01:58.000Z",
    ...partial,
  };
}

describe("energy per tonne", () => {
  it("zählt die Ereignis-kWh bei mehreren Bewegungen nur einmal", () => {
    const stats = computeEnergyPerTonne(
      [
        movement({
          id: "a",
          direction: "eingang",
          article_name: "Wintergerste",
          net_weight_t: 10,
          power_event_start: "2026-07-17T05:00:00.000Z",
          power_event_end: "2026-07-17T08:00:00.000Z",
          power_event_energy_kwh: 120,
          match_status: "matched",
        }),
        movement({
          id: "b",
          direction: "eingang",
          article_name: "Wintergerste",
          net_weight_t: 20,
          power_event_start: "2026-07-17T05:00:00.000Z",
          power_event_end: "2026-07-17T08:00:00.000Z",
          power_event_energy_kwh: 120,
          match_status: "matched",
        }),
        movement({
          id: "c",
          direction: "ausgang",
          article_name: "Weizen",
          net_weight_t: 8,
        }),
      ],
      0.247,
    );
    expect(stats.overall.event_count).toBe(1);
    expect(stats.overall.total_energy_kwh).toBe(120);
    expect(stats.overall.total_net_weight_t).toBe(30);
    expect(stats.overall.kwh_per_t).toBe(4);
    expect(stats.overall.eur_per_t).toBe(0.988);
    expect(stats.overall.unmatched_movement_count).toBe(1);
    expect(stats.events[0]?.movements[0]?.allocated_energy_kwh).toBe(40);
    expect(stats.events[0]?.movements[1]?.allocated_energy_kwh).toBe(80);
  });

  it("verteilt gemischte Ereignisse anteilig nach Tonnage", () => {
    const stats = computeEnergyPerTonne(
      [
        movement({
          id: "in",
          direction: "eingang",
          article_name: "Raps",
          net_weight_t: 10,
          power_event_start: "2026-08-01T06:00:00.000Z",
          power_event_end: "2026-08-01T09:00:00.000Z",
          power_event_energy_kwh: 90,
          match_status: "matched",
        }),
        movement({
          id: "out",
          direction: "ausgang",
          article_name: "Weizen",
          net_weight_t: 20,
          power_event_start: "2026-08-01T06:00:00.000Z",
          power_event_end: "2026-08-01T09:00:00.000Z",
          power_event_energy_kwh: 90,
          match_status: "matched",
        }),
      ],
      0.247,
    );
    expect(stats.overall.total_energy_kwh).toBe(90);
    expect(stats.by_direction.eingang.energy_kwh).toBe(30);
    expect(stats.by_direction.ausgang.energy_kwh).toBe(60);
    expect(stats.by_direction.eingang.kwh_per_t).toBe(3);
    expect(stats.by_direction.ausgang.kwh_per_t).toBe(3);
    expect(stats.by_article.find((item) => item.article_name === "Raps")?.total.energy_kwh).toBe(30);
    expect(stats.by_article.find((item) => item.article_name === "Weizen")?.total.energy_kwh).toBe(60);
  });
});
