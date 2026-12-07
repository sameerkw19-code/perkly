// A library's access: libraries pay outside the site, and Perkly sets the contract here. The contract's last day,
// what happens after it (access continues, or it freezes), and a freeze that Perkly can switch on now.
// Imports with .ts, so tests can load it.

export type LibAfter = "continue" | "freeze";
export type LibAccess = { ok: true; until: string | null; endsSoon: boolean; overdue: boolean } | { ok: false; code: "library_frozen" | "library_ended"; until: string | null };

/** Days before the end when Perkly is told (and the library sees a quiet note). */
export const LIB_ALERT_DAYS = 14;

/** Whether the library may work today (an Israel date, "2026-12-08"). */
export function libraryAccess(b: { lib_until: string | null; lib_after: string | null; lib_frozen: string | null }, today: string): LibAccess {
  const until = b.lib_until && /^\d{4}-\d{2}-\d{2}$/.test(b.lib_until) ? b.lib_until : null;
  if (b.lib_frozen) return { ok: false, code: "library_frozen", until };
  const past = !!until && today > until;
  if (past && b.lib_after !== "continue") return { ok: false, code: "library_ended", until };
  const left = until ? (Date.parse(`${until}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000 : Infinity;
  return { ok: true, until, endsSoon: !past && left <= LIB_ALERT_DAYS, overdue: past };
}

/** Contracts the admins should hear about today: ending within the alert days, or ended and still running, once per end date. */
export function libraryAlertDue(b: { lib_until: string | null; lib_alerted: string | null; lib_frozen: string | null }, today: string): boolean {
  if (!b.lib_until || b.lib_frozen || b.lib_alerted === b.lib_until) return false;
  const left = (Date.parse(`${b.lib_until}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
  return left <= LIB_ALERT_DAYS;
}

/** A library code as typed: digits, letters and a dash (a postal code like 20190, or 20190-2), 3 to 16 characters, upper case. "" when invalid. */
export function cleanLibraryCode(raw: unknown): string {
  const v = typeof raw === "string" || typeof raw === "number" ? String(raw).trim().toUpperCase() : "";
  return /^[A-Z0-9][A-Z0-9-]{2,15}$/.test(v) ? v : "";
}
