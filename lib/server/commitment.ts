// The one-year commitment plan on Polar. An owner who cancels in Polar's portal before the 12 months end gets the
// cancellation taken back: the subscription keeps charging for two more months (or to the end of the 12), then this
// sets it to end by itself, and the owner is told the end date by email. Driven by Polar's webhook, with a check on
// each scheduled run in case a renewal event was missed.

import { planOf } from "./billing";
import { mailReady, sendMail, simpleMail } from "./mailer";
import { setCancelAtPeriodEnd, type PolarEnv } from "./polar";
import { commitAction, commitStart, endsOn } from "../commitment.ts";
import { ilDay } from "../library.ts";

type Env = PolarEnv & Parameters<typeof mailReady>[0] & { POLAR_PRODUCT_ID_COMMIT?: string };
type Stored = { business: string; name: string; commit_start: string | null; commit_hold: string | null; commit_ending: number | null };

/** Applies the commitment rules to one subscription event (Polar's subscription object as `data`). */
export async function applyCommitment(db: D1Database, env: Env, data: Record<string, unknown>, origin: string, nowIso = new Date().toISOString()): Promise<string> {
  const id = typeof data.id === "string" ? data.id : null;
  const product = typeof data.product_id === "string" ? data.product_id : null;
  if (!id || planOf(product, env) !== "commit") return "not_commit";
  const st = await db
    .prepare("SELECT s.business, b.name, s.commit_start, s.commit_hold, s.commit_ending FROM subscriptions s JOIN businesses b ON b.id = s.business WHERE s.external_subscription = ?")
    .bind(id)
    .first<Stored>();
  if (!st) return "unknown";
  const start = st.commit_start ?? commitStart(str(data.started_at), str(data.trial_end));
  if (start && !st.commit_start) await db.prepare("UPDATE subscriptions SET commit_start = ? WHERE external_subscription = ?").bind(start, id).run();
  const periodEnd = str(data.current_period_end);
  const r = commitAction(
    { status: str(data.status) ?? "", cancelAtPeriodEnd: data.cancel_at_period_end === true, periodEnd },
    { start, hold: st.commit_hold, ending: !!st.commit_ending },
    nowIso,
  );
  switch (r.action) {
    case "uncancel": {
      if (!(await setCancelAtPeriodEnd(env, id, false))) return "uncancel_failed";
      await db.prepare("UPDATE subscriptions SET commit_hold = ? WHERE external_subscription = ?").bind(r.hold, id).run();
      // Told once, on the first early cancellation (cancelling again changes nothing).
      if (!st.commit_hold) await tellOwners(db, env, st, endsOn(periodEnd!, r.hold!), origin);
      return "held";
    }
    case "cancel": {
      if (!(await setCancelAtPeriodEnd(env, id, true))) return "cancel_failed";
      await db.prepare("UPDATE subscriptions SET commit_ending = 1 WHERE external_subscription = ?").bind(id).run();
      return "ending";
    }
    case "allow":
      await db.prepare("UPDATE subscriptions SET commit_ending = 1 WHERE external_subscription = ?").bind(id).run();
      return "allowed";
    case "release":
      await db.prepare("UPDATE subscriptions SET commit_ending = NULL, commit_hold = NULL WHERE external_subscription = ?").bind(id).run();
      return "released";
    default:
      return "none";
  }
}

/** On each scheduled run: held subscriptions whose current period now covers the notice months are set to end. */
export async function enforceCommitments(db: D1Database, env: Env): Promise<number> {
  const rows = (await db
    .prepare("SELECT external_subscription FROM subscriptions WHERE provider IS NULL AND commit_hold IS NOT NULL AND commit_ending IS NULL AND status = 'active' AND current_period_end >= commit_hold LIMIT 50")
    .all<{ external_subscription: string }>()).results ?? [];
  let n = 0;
  for (const r of rows) {
    if (!(await setCancelAtPeriodEnd(env, r.external_subscription, true))) continue;
    await db.prepare("UPDATE subscriptions SET commit_ending = 1 WHERE external_subscription = ?").bind(r.external_subscription).run();
    n++;
  }
  return n;
}

function str(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

/** The owners (and the platform admins) are told the cancellation was received and when the subscription ends. */
async function tellOwners(db: D1Database, env: Env, st: Stored, ends: string, origin: string): Promise<void> {
  if (!mailReady(env)) return;
  const owners = (await db
    .prepare("SELECT u.email FROM memberships m JOIN users u ON u.id = m.user WHERE m.business = ? AND m.role = 'owner' AND m.revoked IS NULL")
    .bind(st.business)
    .all<{ email: string }>()).results ?? [];
  const admins = ((env as { PLATFORM_ADMIN_EMAILS?: string }).PLATFORM_ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const day = ilDay(ends);
  const he = [
    `קיבלנו את בקשת הביטול של המנוי של ${st.name} ב-Perkly.`,
    `המנוי במסלול התחייבות לשנה, ולכן לפי התנאים החיוב החודשי נמשך עוד חודשיים (או עד סוף השנה, אם נשאר פחות). המנוי יסתיים אוטומטית ב־${day}, ואין צורך לעשות דבר.`,
  ];
  const en = [`We received the cancellation of ${st.name}'s Perkly subscription. On the one-year commitment plan, the monthly charge continues for two more months (or to the end of the year, if less is left). The subscription ends by itself on ${day}; nothing else to do.`];
  const to = new Set([...owners.map((o) => o.email), ...admins]);
  await Promise.all([...to].map((email) => sendMail(env, simpleMail(email, `בקשת הביטול התקבלה (${st.name})`, he, en, { text: "לדף המנוי", href: `${origin}/billing` }))));
}
