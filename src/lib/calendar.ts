/**
 * NYSE trading calendar (2026–2027) and America/New_York time helpers.
 * Dates are handled as "YYYY-MM-DD" strings in Eastern Time ("ET days").
 */

const HOLIDAYS = new Set<string>([
  // 2026
  "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25",
  "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
  // 2027
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31",
  "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
]);

/** Sessions that close at 13:00 ET. */
const EARLY_CLOSE = new Set<string>(["2026-11-27", "2026-12-24", "2027-11-26"]);

const etFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export interface EtParts {
  ymd: string;
  hour: number;
  minute: number;
}

export function etParts(d: Date): EtParts {
  const parts: Record<string, string> = {};
  for (const p of etFormatter.formatToParts(d)) parts[p.type] = p.value;
  return {
    ymd: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
  };
}

export function ymdET(d: Date): string {
  return etParts(d).ymd;
}

function dowOf(ymd: string): number {
  return new Date(`${ymd}T12:00:00Z`).getUTCDay();
}

export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function isTradingDay(ymd: string): boolean {
  const dow = dowOf(ymd);
  return dow !== 0 && dow !== 6 && !HOLIDAYS.has(ymd);
}

/** Next trading day strictly after `ymd`. */
export function nextTradingDay(ymd: string): string {
  let d = addDays(ymd, 1);
  while (!isTradingDay(d)) d = addDays(d, 1);
  return d;
}

/** Last trading day on or before `ymd`. */
export function prevTradingDayOrSame(ymd: string): string {
  let d = ymd;
  while (!isTradingDay(d)) d = addDays(d, -1);
  return d;
}

/** Add n trading days to a trading date (weekends and NYSE holidays skipped). */
export function addTradingDays(ymd: string, n: number): string {
  let d = ymd;
  for (let i = 0; i < n; i++) d = nextTradingDay(d);
  return d;
}

/** Number of trading days from `from` (exclusive) to `to` (inclusive). */
export function tradingDaysBetween(from: string, to: string): number {
  if (to <= from) return 0;
  let n = 0;
  let d = from;
  while (d < to) {
    d = nextTradingDay(d);
    if (d <= to) n++;
  }
  return n;
}

/** Convert an Eastern wall-clock time on `ymd` to a UTC Date (DST-safe). */
export function etToUtc(ymd: string, hour: number, minute: number): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, hour + 5, minute);
  const p = etParts(new Date(guess));
  const diff = hour * 60 + minute - (p.hour * 60 + p.minute);
  return new Date(guess + diff * 60_000);
}

export function marketOpenUtc(ymd: string): Date {
  return etToUtc(ymd, 9, 30);
}

export function marketCloseUtc(ymd: string): Date {
  return EARLY_CLOSE.has(ymd) ? etToUtc(ymd, 13, 0) : etToUtc(ymd, 16, 0);
}

/**
 * The trading session a timestamp "belongs to": the same day if it falls before that day's close,
 * otherwise the next trading day (orders placed after the bell / on weekends fill next session).
 */
export function tradingDayOf(ts: Date): string {
  const ymd = ymdET(ts);
  if (isTradingDay(ymd) && ts.getTime() < marketCloseUtc(ymd).getTime()) return ymd;
  return nextTradingDay(ymd);
}

/** Strict mandatory exit: close of the session `holdDays` trading days after the entry session. */
export function computeMustExitBy(openedAt: Date, holdDays = 3): Date {
  const day0 = tradingDayOf(openedAt);
  return marketCloseUtc(addTradingDays(day0, holdDays));
}

/** Close of the current (or next) trading session — used for "pause trading today". */
export function endOfCurrentSession(now: Date): Date {
  return marketCloseUtc(tradingDayOf(now));
}

/** Close of the last trading day of the current ET calendar week (Mon–Fri). */
export function endOfTradingWeek(now: Date): Date {
  let ymd = tradingDayOf(now);
  let dow = dowOf(ymd);
  // Walk forward to Friday of the week containing the current session.
  while (dow !== 5) {
    ymd = addDays(ymd, 1);
    dow = dowOf(ymd);
  }
  return marketCloseUtc(prevTradingDayOrSame(ymd));
}

/** Monday (ET) of the week containing `ymd`. */
export function weekStartET(ymd: string): string {
  const dow = dowOf(ymd);
  return addDays(ymd, dow === 0 ? -6 : 1 - dow);
}

/** The ET trading date a UTC instant falls on (calendar date in New York). */
export function etDateStartUtc(ymd: string): Date {
  return etToUtc(ymd, 0, 0);
}
