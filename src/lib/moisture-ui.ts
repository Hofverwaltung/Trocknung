export type MoistureSample = {
  id: string;
  sampled_at: string;
  sampling_point: string;
  moisture_percent: number;
  article_name: string | null;
  hectoliter_weight: number | null;
  note: string | null;
  created_at: string;
  updated_at: string;
};

export function samplesNear(
  samples: MoistureSample[],
  anchors: Array<string | null | undefined>,
  windowMs = 2 * 60 * 60 * 1000,
): MoistureSample[] {
  const times = anchors
    .filter((value): value is string => Boolean(value))
    .map((value) => new Date(value).getTime())
    .filter((value) => Number.isFinite(value));
  if (times.length === 0) return [];
  return samples.filter((sample) => {
    const at = new Date(sample.sampled_at).getTime();
    return times.some((anchor) => Math.abs(at - anchor) <= windowMs);
  });
}
