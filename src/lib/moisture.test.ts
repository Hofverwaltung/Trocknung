import { describe, expect, it } from "vitest";
import { parseDecimal } from "./moisture";
import { samplesNear, type MoistureSample } from "./moisture-ui";

function sample(id: string, sampledAt: string): MoistureSample {
  return {
    id,
    sampled_at: sampledAt,
    sampling_point: "Trockner Ausgang",
    moisture_percent: 14.5,
    article_name: "Weizen",
    hectoliter_weight: null,
    note: null,
    created_at: sampledAt,
    updated_at: sampledAt,
  };
}

describe("moisture helpers", () => {
  it("liest deutsches Komma und Punkt", () => {
    expect(parseDecimal("14,5")).toBe(14.5);
    expect(parseDecimal("14.5")).toBe(14.5);
    expect(parseDecimal(" 13,25 ")).toBe(13.25);
  });

  it("ordnet Proben innerhalb von zwei Stunden zu", () => {
    const samples = [
      sample("near", "2026-12-25T10:30:00.000Z"),
      sample("far", "2026-12-25T14:30:00.000Z"),
    ];
    const matched = samplesNear(samples, ["2026-12-25T10:00:00.000Z", "2026-12-25T11:00:00.000Z"]);
    expect(matched.map((item) => item.id)).toEqual(["near"]);
  });
});
