// Academy-local calendar helpers. Class dates/times are Asia/Kolkata (APP_TIMEZONE), whatever the server's zone.
import { env } from "../config/env.js";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parts(date = new Date()) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: env.APP_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  return Object.fromEntries(f.formatToParts(date).filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));
}

/** Today in the academy's time zone, "YYYY-MM-DD". */
export function todayLocal(now = new Date()) {
  const p = parts(now);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Current academy-local time, "HH:MM". */
export function nowLocalTime(now = new Date()) {
  const p = parts(now);
  return `${p.hour}:${p.minute}`;
}

export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "Mon" ... "Sun" for a YYYY-MM-DD date. */
export function weekdayOf(dateStr) {
  return WEEKDAYS[new Date(`${dateStr}T00:00:00Z`).getUTCDay()];
}

/** Minutes from midnight for "HH:MM". */
export function minutesOf(time) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Current UTC time as a MySQL DATETIME string. */
export function utcNowSql(now = new Date()) {
  return now.toISOString().slice(0, 19).replace("T", " ");
}

export function utcSql(date) {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

/** Inclusive list of dates from..to (YYYY-MM-DD). */
export function dateRange(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
