// Date range used by the Finance and Reports pages.

export type Preset = "today" | "week" | "month" | "quarter" | "year" | "custom";

export interface DateFilter {
  preset: Preset;
  from: string; // YYYY-MM-DD, custom only
  to: string;
}

export interface DateRange {
  start: Date;
  end: Date;
  label: string;
}

export const DEFAULT_FILTER: DateFilter = { preset: "month", from: "", to: "" };

export const PRESETS: { value: Exclude<Preset, "custom">; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "quarter", label: "This quarter" },
  { value: "year", label: "This year" },
];

export function toInputValue(d: Date) {
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** A complete YYYY-MM-DD with a sensible year. Half-typed dates (e.g. a 5-digit year) are not. */
export function isUsableDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  return year >= 2000 && year <= 2099 && !Number.isNaN(parseDay(value).getTime());
}

/** YYYY-MM-DD as local midnight. (new Date("YYYY-MM-DD") would be UTC midnight.) */
export function parseDay(value: string) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** "22 Dec 2026" from YYYY-MM-DD. */
export function formatDay(value: string) {
  return parseDay(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function endOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

export function resolveRange({ preset, from, to }: DateFilter): DateRange {
  const now = new Date();
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];

  if (preset === "custom" && isUsableDay(from)) {
    if (to && !isUsableDay(to)) to = from;
    const start = parseDay(from);
    const end = endOfDay(parseDay(to && to > from ? to : from));
    const long = (x: Date) => x.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    const same = toInputValue(start) === toInputValue(end);
    return { start, end, label: same ? long(start) : `${long(start)} – ${long(end)}` };
  }

  const starts: Record<string, Date> = {
    today: new Date(y, m, d),
    week: new Date(y, m, d - ((now.getDay() + 6) % 7)), // Monday
    month: new Date(y, m, 1),
    quarter: new Date(y, Math.floor(m / 3) * 3, 1),
    year: new Date(y, 0, 1),
  };
  return {
    start: starts[preset] ?? starts.month,
    end: endOfDay(now),
    label: PRESETS.find((p) => p.value === preset)?.label ?? "This month",
  };
}
