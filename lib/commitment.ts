// The one-year commitment plan, enforced on its own: a business that cancels before the 12 months end keeps being
// charged for two more months (or until the 12 end, if fewer remain), then the subscription ends by itself. The
// rules only; lib/server/commitment.ts applies them to Polar. Imports with .ts, so tests can load it.

import { addMonths } from "./programs.ts";

export const COMMIT_MONTHS = 12;
/** Months still charged after an early cancellation. */
export const CANCEL_NOTICE_MONTHS = 2;

/** An ISO time n months later (same time of day; the day kept, or the month's last day). */
export function addMonthsIso(iso: string, n: number): string {
  return `${addMonths(iso.slice(0, 10), n)}${iso.slice(10)}`;
}

/** When the commitment starts: the first charge (after the free trial), or the start of the subscription. */
export function commitStart(startedAt: string | null, trialEnd: string | null): string | null {
  return trialEnd ?? startedAt ?? null;
}

/** Until when an early cancellation keeps charging: two months from the request, or the commitment's end if sooner. */
export function holdUntil(cancelAt: string, start: string): string {
  const notice = addMonthsIso(cancelAt, CANCEL_NOTICE_MONTHS);
  const end = addMonthsIso(start, COMMIT_MONTHS);
  return notice < end ? notice : end;
}

/** The day the subscription ends: the first period end on or after `until` (periods are monthly). */
export function endsOn(periodEnd: string, until: string): string {
  let end = periodEnd;
  for (let i = 0; i < 24 && end < until; i++) end = addMonthsIso(end, 1);
  return end;
}

export type CommitState = { start: string | null; hold: string | null; ending: boolean };
export type CommitSub = { status: string; cancelAtPeriodEnd: boolean; periodEnd: string | null };
/**
 * What to do with a commitment subscription now:
 * - "uncancel": the owner cancelled early: keep it running, and charging until `hold`.
 * - "allow": the cancellation can stand (the commitment is over, or the current period covers the notice months):
 *   it ends at the period's end.
 * - "cancel": a held subscription reached the period that covers the notice months: set it to end then.
 * - "release": the owner took the cancellation back after it was set to end: it simply goes on.
 * - "none": nothing to do.
 */
export function commitAction(s: CommitSub, state: CommitState, now: string): { action: "uncancel" | "allow" | "cancel" | "release" | "none"; hold: string | null } {
  if (s.status !== "active" || !state.start || !s.periodEnd) return { action: "none", hold: state.hold };
  if (s.cancelAtPeriodEnd) {
    if (state.ending) return { action: "none", hold: state.hold };
    // In the free trial (before the first charge) or after the 12 months: cancelling is free.
    if (now < state.start || now >= addMonthsIso(state.start, COMMIT_MONTHS)) return { action: "allow", hold: state.hold };
    const hold = state.hold ?? holdUntil(now, state.start);
    return { action: s.periodEnd >= hold ? "allow" : "uncancel", hold };
  }
  // Not set to end: running normally, or held by us after an early cancellation.
  if (state.ending) return { action: "release", hold: null };
  if (state.hold && s.periodEnd >= state.hold) return { action: "cancel", hold: state.hold };
  return { action: "none", hold: state.hold };
}
