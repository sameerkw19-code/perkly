// A business's opening hours: messages to its customers (wallet notifications, reminders, WhatsApp, greetings) go out
// only while it is open, and wait for the next opening otherwise. Without hours set: every day 08:00-22:00.
// Israel time. Imports with .ts, so tests can load it.

import { israelTime } from "./appointment.ts";
import { addDays, israelDate } from "./library.ts";

/** Per weekday, Sunday first: [from, to] ("08:00", "22:00"), or null when closed. */
export type OpenHours = ([string, string] | null)[];

export const OPEN_DEFAULT: OpenHours = Array.from({ length: 7 }, () => ["08:00", "22:00"] as [string, string]);

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Valid hours: 7 days, each closed or from < to, and open at least one day. */
export function validOpenHours(v: unknown): v is OpenHours {
  return Array.isArray(v) && v.length === 7
    && v.every((d) => d === null || (Array.isArray(d) && d.length === 2 && HM.test(d[0]) && HM.test(d[1]) && d[0] < d[1]))
    && v.some((d) => d !== null);
}

export function parseOpenHours(json: string | null | undefined): OpenHours {
  try {
    const v = JSON.parse(json ?? "");
    if (validOpenHours(v)) return v;
  } catch {}
  return OPEN_DEFAULT;
}

/** The weekday (0 = Sunday) of an Israel date "2026-12-01". */
function weekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

/** The moment a day's hour starts in Israel (an hour that doesn't exist on a clock-change night moves on by an hour). */
function at(date: string, hm: string): number {
  const t = israelTime(date, hm) ?? israelTime(date, `${String(Number(hm.slice(0, 2)) + 1).padStart(2, "0")}${hm.slice(2)}`);
  return t ? t.getTime() : Date.parse(`${date}T${hm}:00Z`);
}

/** Whether the business is open at `now`. */
export function isOpen(hours: OpenHours, now: Date): boolean {
  const today = israelDate(now);
  const d = hours[weekday(today)];
  return !!d && now.getTime() >= at(today, d[0]) && now.getTime() < at(today, d[1]);
}

/** When it next opens (now, if open). */
export function nextOpen(hours: OpenHours, now: Date): Date {
  if (isOpen(hours, now)) return now;
  const today = israelDate(now);
  for (let i = 0; i <= 7; i++) {
    const date = addDays(today, i);
    const d = hours[weekday(date)];
    if (!d) continue;
    const from = at(date, d[0]);
    if (from > now.getTime()) return new Date(from);
  }
  return new Date(now.getTime() + 86_400_000);
}
