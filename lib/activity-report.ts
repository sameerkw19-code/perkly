// The detailed report: who did what for whom, between two dates. The rules only (date range, labels, CSV), so tests
// can load it; the queries are in app/api/report/activity. Imports with .ts.

import { israelTime } from "./appointment.ts";
import { addDays, israelDate } from "./library.ts";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Longest range in one report. */
export const MAX_DAYS = 366;

/**
 * The range asked for, as whole Israel days ("2026-12-01" to "2026-12-31", both included), and the UTC times to
 * query. Defaults: from the 1st of this month to today. Null when the dates are invalid or the range too long.
 */
export function reportRange(from: string | null, to: string | null, now = new Date()): { from: string; to: string; start: string; end: string } | null {
  const today = israelDate(now);
  const f = from && DAY.test(from) ? from : `${today.slice(0, 8)}01`;
  const t = to && DAY.test(to) ? to : today;
  if (f > t) return null;
  const days = (Date.parse(`${t}T00:00:00Z`) - Date.parse(`${f}T00:00:00Z`)) / 86_400_000;
  if (!(days >= 0) || days > MAX_DAYS) return null;
  const start = israelTime(f, "00:00");
  const end = israelTime(addDays(t, 1), "00:00");
  if (!start || !end) return null;
  return { from: f, to: t, start: start.toISOString(), end: end.toISOString() };
}

/** Actions that have a label (ev_<kind> in lib/i18n.ts). */
export const KINDS = ["stamp", "redeem", "adjust", "referral", "visit", "appt", "appt_cancel", "loan", "return", "renew", "earn", "load", "spend", "balance_adjust", "gift"] as const;

/** The label key for an action, or null for one without a label (shown by its own name). */
export function kindKey(kind: string): string | null {
  return (KINDS as readonly string[]).includes(kind) ? `ev_${kind}` : null;
}

export type Quick = "today" | "week" | "month" | "last_month";

/** The quick ranges, as Israel days from `today` ("YYYY-MM-DD"). The week starts on Sunday, as in Israel. */
export function quickRange(kind: Quick, today: string): { from: string; to: string } {
  if (kind === "today") return { from: today, to: today };
  if (kind === "week") {
    const day = new Date(`${today}T12:00:00Z`).getUTCDay();
    return { from: addDays(today, -day), to: today };
  }
  const first = `${today.slice(0, 8)}01`;
  if (kind === "month") return { from: first, to: today };
  const lastDay = addDays(first, -1);
  return { from: `${lastDay.slice(0, 8)}01`, to: lastDay };
}

/** A CSV that Excel opens in Hebrew and Arabic (BOM, quoted cells). */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? "" : String(v);
    // A cell starting with = + - @ would run as a formula in Excel.
    const safe = /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
