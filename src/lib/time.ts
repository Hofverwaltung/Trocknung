export const TIME_ZONE = "Europe/Berlin";

const berlinDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const berlinDateTime = new Intl.DateTimeFormat("de-DE", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const berlinClock = new Intl.DateTimeFormat("de-DE", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatBerlin(iso: string | Date): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return "–";
  return berlinDateTime.format(date);
}

export function formatBerlinClock(iso: string | Date): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return "–";
  return berlinClock.format(date);
}

export function berlinDayKey(date: Date): string {
  return berlinDate.format(date);
}

function partsInBerlin(date: Date): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const bag = Object.fromEntries(fmt.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour: Number(bag.hour),
    minute: Number(bag.minute),
    second: Number(bag.second),
  };
}

/** UTC instant for a wall-clock time in Europe/Berlin. */
export function berlinWallToUtc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): Date {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const shown = partsInBerlin(new Date(utcGuess));
  const shownAsUtc = Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute, shown.second);
  return new Date(utcGuess - (shownAsUtc - utcGuess));
}

export function startOfBerlinDay(date: Date): Date {
  const parts = partsInBerlin(date);
  return berlinWallToUtc(parts.year, parts.month, parts.day);
}

export function addBerlinDays(start: Date, days: number): Date {
  const parts = partsInBerlin(start);
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return berlinWallToUtc(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

export function startOfBerlinWeek(date: Date): Date {
  const start = startOfBerlinDay(date);
  const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, weekday: "short" }).format(start);
  const index = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(weekday);
  return addBerlinDays(start, -(index < 0 ? 0 : index));
}

export function startOfBerlinMonth(date: Date): Date {
  const parts = partsInBerlin(date);
  return berlinWallToUtc(parts.year, parts.month, 1);
}

export function parseIso(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** ISO with zone, otherwise a datetime-local value in Europe/Berlin. */
export function parseWhen(value: string): Date | null {
  const text = value.trim();
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(text)) return parseIso(text);
  return parseBerlinLocal(text) ?? parseIso(text);
}

/** datetime-local value interpreted as Europe/Berlin. */
export function parseBerlinLocal(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  return berlinWallToUtc(
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6] ?? "0"),
  );
}

export type PeriodKey = "heute" | "24h" | "7tage" | "30tage" | "custom";

export type Range = { from: Date; to: Date; bucket: "hour" | "day" };

export function resolveRange(
  period: string,
  now: Date,
  customFrom?: string | null,
  customTo?: string | null,
): Range {
  if (period === "custom") {
    const from = customFrom ? parseWhen(customFrom) : null;
    const to = customTo ? parseWhen(customTo) : null;
    if (!from || !to || to <= from) {
      const start = startOfBerlinDay(now);
      return { from: start, to: addBerlinDays(start, 1), bucket: "hour" };
    }
    const hours = (to.getTime() - from.getTime()) / 3_600_000;
    return { from, to, bucket: hours <= 48 ? "hour" : "day" };
  }
  if (period === "24h") {
    return { from: new Date(now.getTime() - 24 * 3_600_000), to: now, bucket: "hour" };
  }
  if (period === "7tage") {
    const start = addBerlinDays(startOfBerlinDay(now), -6);
    return { from: start, to: addBerlinDays(startOfBerlinDay(now), 1), bucket: "day" };
  }
  if (period === "30tage") {
    const start = addBerlinDays(startOfBerlinDay(now), -29);
    return { from: start, to: addBerlinDays(startOfBerlinDay(now), 1), bucket: "day" };
  }
  const start = startOfBerlinDay(now);
  return { from: start, to: addBerlinDays(start, 1), bucket: "hour" };
}

export function bucketStart(date: Date, bucket: "hour" | "day"): Date {
  if (bucket === "day") return startOfBerlinDay(date);
  const parts = partsInBerlin(date);
  return berlinWallToUtc(parts.year, parts.month, parts.day, parts.hour);
}

export function nextBucket(start: Date, bucket: "hour" | "day"): Date {
  if (bucket === "day") return addBerlinDays(start, 1);
  return new Date(start.getTime() + 3_600_000);
}

export function bucketLabel(start: Date, bucket: "hour" | "day"): string {
  if (bucket === "day") {
    return new Intl.DateTimeFormat("de-DE", { timeZone: TIME_ZONE, day: "2-digit", month: "2-digit" }).format(start);
  }
  return formatBerlinClock(start);
}
