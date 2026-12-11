// Tranzila on the server: the API calls (check a saved card by opening a standing order on it, charge it), saving the
// card and the subscription, the monthly charges from the scheduled job, and cancelling. The app key and secret are
// Cloudflare secrets and never reach the browser. The rules are in lib/tranzila.ts.

import { addMonthsIso, COMMIT_MONTHS, endsOn, holdUntil } from "../commitment.ts";
import { KIT_ELIGIBLE_SQL, kitIncluded } from "../pricing.ts";
import { authHeaders, cardExpired, chargeAmount, chargeLabel, nextTry, type TzPlan } from "../tranzila.ts";

export type TranzilaEnv = {
  TRANZILA_APP_KEY?: string;
  TRANZILA_SECRET?: string;
  /** The terminal charges go to (e.g. "fxpbrother"). Not secret. */
  TRANZILA_TERMINAL?: string;
  /** The token terminal the card page runs on (e.g. "fxpbrothertok"). Not secret. */
  TRANZILA_TOKEN_TERMINAL?: string;
  /** Local tests only: stand-ins for Tranzila's API and card page. */
  TRANZILA_API_BASE?: string;
  TRANZILA_IFRAME_BASE?: string;
};

/** Whether Tranzila is set up: keys and both terminals. Until then, everything stays on Polar. */
export function tranzilaConfigured(env: TranzilaEnv): boolean {
  return !!(env.TRANZILA_APP_KEY && env.TRANZILA_SECRET && env.TRANZILA_TERMINAL && env.TRANZILA_TOKEN_TERMINAL);
}

/** Tranzila takes shekel subscriptions when it is set up; dollar ones (abroad) stay on Polar. */
export function tranzilaFor(env: TranzilaEnv, currency: string): boolean {
  return tranzilaConfigured(env) && currency !== "USD";
}

function apiBase(env: TranzilaEnv): string {
  return env.TRANZILA_API_BASE || "https://api.tranzila.com/v1";
}

/** The card page address on the token terminal, with its query. */
export function iframeUrl(env: TranzilaEnv, params: Record<string, string>): string {
  const base = env.TRANZILA_IFRAME_BASE || "https://directng.tranzila.com";
  return `${base}/${encodeURIComponent(env.TRANZILA_TOKEN_TERMINAL ?? "")}/iframenew.php?${new URLSearchParams(params).toString()}`;
}

type TxnResult = {
  error_code?: number;
  message?: string;
  transaction_result?: { processor_response_code?: string; transaction_id?: number | string; auth_number?: string; last_4?: string; token?: string };
};

export type TxnOutcome = { ok: true; txnId: string; auth: string | null; last4: string | null } | { ok: false; error: string };

async function createTxn(env: TranzilaEnv, body: Record<string, unknown>): Promise<TxnOutcome> {
  if (!tranzilaConfigured(env)) return { ok: false, error: "not configured" };
  try {
    const r = await fetch(`${apiBase(env)}/transaction/credit_card/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(await authHeaders(env.TRANZILA_APP_KEY!, env.TRANZILA_SECRET!)) },
      body: JSON.stringify({ terminal_name: env.TRANZILA_TERMINAL, txn_currency_code: "ILS", response_language: "english", created_by_system: "perkly", ...body }),
    });
    const j = (await r.json().catch(() => null)) as TxnResult | null;
    const t = j?.transaction_result;
    if (r.ok && j?.error_code === 0 && t?.processor_response_code === "000" && t.transaction_id != null) {
      return { ok: true, txnId: String(t.transaction_id), auth: t.auth_number ?? null, last4: t.last_4 ?? null };
    }
    return { ok: false, error: `${r.status} ${j?.error_code ?? ""} ${t?.processor_response_code ?? ""} ${j?.message ?? ""}`.replace(/\s+/g, " ").trim().slice(0, 300) };
  } catch (e) {
    return { ok: false, error: String(e).slice(0, 300) };
  }
}

type Card = { token: string; exp_month: number; exp_year: number; sto_ref: number | null };

/**
 * Checks a token from Tranzila's card page with Tranzila itself, by opening a standing order on it (no charge).
 * A made-up notice can't pass this: Tranzila answers only for tokens of our own terminals.
 */
export function openStandingOrder(env: TranzilaEnv, token: string, exp: { month: number; year: number }, plan: TzPlan): Promise<TxnOutcome> {
  return createTxn(env, {
    txn_type: "verify",
    verify_mode: 6,
    card_number: token,
    expire_month: exp.month,
    expire_year: exp.year,
    pan_entry_mode: 52,
    items: [{ name: chargeLabel(plan), type: "I", unit_price: chargeAmount(plan), units_number: 1, price_type: "G", currency_code: "ILS" }],
  });
}

/** Charges a saved card through its standing order. */
export function chargeCard(env: TranzilaEnv, card: Card, amount: number, label: string, remarks: string): Promise<TxnOutcome> {
  return createTxn(env, {
    txn_type: "sto",
    reference_txn_id: card.sto_ref ?? undefined,
    card_number: card.token,
    expire_month: card.exp_month,
    expire_year: card.exp_year,
    items: [{ name: label, type: "I", unit_price: amount, units_number: 1, price_type: "G", currency_code: "ILS" }],
    remarks: remarks.slice(0, 200),
  });
}

/**
 * Saves a checked card. A new subscription starts trialing until `firstCharge` (or is charged right away by the next
 * run when that is now); a new card for an existing one keeps its plan and dates, and a failed period is tried again.
 */
export async function saveCard(db: D1Database, o: {
  business: string; plan: TzPlan; mode: "new" | "update"; token: string; exp: { month: number; year: number }; last4: string | null;
  stoRef: string; cardTxn: string | null; firstCharge: string; nowIso: string;
}): Promise<"saved" | "updated" | "taken"> {
  const sub = await db.prepare("SELECT status, provider FROM subscriptions WHERE business = ?").bind(o.business).first<{ status: string; provider: string | null }>();
  const live = !!sub && ["active", "trialing", "past_due"].includes(sub.status);
  // A live Polar subscription is not replaced from here.
  if (live && sub.provider !== "tranzila") return "taken";
  const card = db
    .prepare(
      `INSERT INTO tz_cards(business, token, exp_month, exp_year, last4, sto_ref, card_txn, created, updated) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(business) DO UPDATE SET token = excluded.token, exp_month = excluded.exp_month, exp_year = excluded.exp_year,
         last4 = excluded.last4, sto_ref = excluded.sto_ref, card_txn = excluded.card_txn, updated = excluded.updated`,
    )
    .bind(o.business, o.token, o.exp.month, o.exp.year, o.last4, Number(o.stoRef) || null, o.cardTxn, o.nowIso, o.nowIso);
  if (sub?.provider === "tranzila" && (live || sub.status === "unpaid") && o.mode === "update") {
    // A new card: a failed or stopped period is charged again by the next run.
    await db.batch([
      card,
      db.prepare(`UPDATE subscriptions SET status = CASE WHEN status IN ('past_due', 'unpaid') THEN 'past_due' ELSE status END,
                    fails = 0, next_try = NULL, updated = ? WHERE business = ?`).bind(o.nowIso, o.business),
    ]);
    return "updated";
  }
  if (live) {
    await db.batch([card]);
    return "updated";
  }
  await db.batch([
    card,
    db.prepare(
      `INSERT INTO subscriptions(business, status, plan, external_customer, external_subscription, current_period_end, updated, changed_at, provider, ends_at, fails, next_try, charging, commit_start, commit_hold, commit_ending)
       VALUES(?, 'trialing', ?, NULL, ?, ?, ?, ?, 'tranzila', NULL, 0, NULL, NULL, ?, NULL, NULL)
       ON CONFLICT(business) DO UPDATE SET status = 'trialing', plan = excluded.plan, external_customer = NULL,
         external_subscription = excluded.external_subscription, current_period_end = excluded.current_period_end,
         updated = excluded.updated, changed_at = excluded.changed_at, provider = 'tranzila', ends_at = NULL, fails = 0,
         next_try = NULL, charging = NULL, commit_start = excluded.commit_start, commit_hold = NULL, commit_ending = NULL`,
    ).bind(o.business, o.plan, `tz_${o.business}`, o.firstCharge, o.nowIso, o.nowIso, o.plan === "commit" ? o.firstCharge : null),
  ]);
  return "saved";
}

/**
 * The owner cancels. Monthly: it ends when the paid period (or the trial) ends. One-year commitment: in the trial or
 * after the 12 months the same; otherwise charging goes on for two more months (or to the 12 months' end, if sooner),
 * and it ends at that period's end. `undo` takes a cancellation back. Returns the end time, or null.
 */
export async function cancelSubscription(db: D1Database, business: string, now: Date, undo = false): Promise<{ endsAt: string | null } | null> {
  const s = await db
    .prepare("SELECT status, plan, current_period_end, commit_start, provider FROM subscriptions WHERE business = ?")
    .bind(business)
    .first<{ status: string; plan: string | null; current_period_end: string | null; commit_start: string | null; provider: string | null }>();
  if (!s || s.provider !== "tranzila" || !["active", "trialing", "past_due"].includes(s.status) || !s.current_period_end) return null;
  const nowIso = now.toISOString();
  if (undo) {
    await db.prepare("UPDATE subscriptions SET ends_at = NULL, updated = ? WHERE business = ?").bind(nowIso, business).run();
    return { endsAt: null };
  }
  let endsAt = s.current_period_end;
  if (s.plan === "commit" && s.commit_start && nowIso >= s.commit_start && nowIso < addMonthsIso(s.commit_start, COMMIT_MONTHS)) {
    endsAt = endsOn(s.current_period_end, holdUntil(nowIso, s.commit_start));
  }
  await db.prepare("UPDATE subscriptions SET ends_at = ?, updated = ? WHERE business = ?").bind(endsAt, nowIso, business).run();
  return { endsAt };
}

/** One manual charge from the admin (not a period): any amount, with a note. */
export async function manualCharge(db: D1Database, env: TranzilaEnv, business: string, amount: number, note: string, by: string, nowIso: string): Promise<TxnOutcome> {
  const card = await db.prepare("SELECT token, exp_month, exp_year, sto_ref FROM tz_cards WHERE business = ?").bind(business).first<Card>();
  if (!card) return { ok: false, error: "no card" };
  const name = (await db.prepare("SELECT name FROM businesses WHERE id = ?").bind(business).first<{ name: string }>())?.name ?? "";
  const r = await chargeCard(env, card, amount, note || "Perkly", `${name} · ${note}`);
  await db
    .prepare("INSERT INTO tz_charges(id, business, kind, amount, status, txn_id, auth_number, error, note, by_user, created) VALUES(?, ?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), business, amount, r.ok ? "paid" : "failed", r.ok ? r.txnId : null, r.ok ? r.auth : null, r.ok ? null : r.error, note, by, nowIso)
    .run();
  return r;
}

type Due = { business: string; status: string; plan: string; current_period_end: string; ends_at: string | null; fails: number; name: string };
export type ChargeNews = { business: string; name: string; plan: string; event: "paid" | "first_paid" | "failed" | "unpaid" | "ended" };

/**
 * Charges every Tranzila subscription whose period is due (from the scheduled job). Each is claimed first, so two
 * overlapping runs never charge the same period. Returns what happened, for the emails.
 */
export async function chargeDue(db: D1Database, env: TranzilaEnv, now: Date, batch = 20): Promise<ChargeNews[]> {
  if (!tranzilaConfigured(env)) return [];
  const nowIso = now.toISOString();
  const stale = new Date(now.getTime() - 15 * 60_000).toISOString();
  const { results } = await db
    .prepare(
      `SELECT s.business, s.status, s.plan, s.current_period_end, s.ends_at, s.fails, b.name FROM subscriptions s JOIN businesses b ON b.id = s.business
       WHERE s.provider = 'tranzila' AND s.status IN ('trialing', 'active', 'past_due') AND s.current_period_end <= ?
         AND (s.next_try IS NULL OR s.next_try <= ?) AND (s.charging IS NULL OR s.charging < ?)
       ORDER BY s.current_period_end LIMIT ?`,
    )
    .bind(nowIso, nowIso, stale, batch)
    .all<Due>();
  const news: ChargeNews[] = [];
  for (const s of results ?? []) {
    // Cancelled: it ends now, nothing more is charged.
    if (s.ends_at && s.ends_at <= nowIso) {
      await db.prepare("UPDATE subscriptions SET status = 'canceled', charging = NULL, updated = ?, changed_at = ? WHERE business = ?").bind(nowIso, nowIso, s.business).run();
      news.push({ business: s.business, name: s.name, plan: s.plan, event: "ended" });
      continue;
    }
    const claim = await db
      .prepare("UPDATE subscriptions SET charging = ? WHERE business = ? AND provider = 'tranzila' AND current_period_end = ? AND (charging IS NULL OR charging < ?)")
      .bind(nowIso, s.business, s.current_period_end, stale)
      .run();
    if (!claim.meta.changes) continue;
    const period = s.current_period_end.slice(0, 10);
    // A charge for this period that never finished (the run stopped after asking Tranzila): it may have gone through,
    // so nothing more is charged until an admin checks it in Tranzila. The claim stays, which holds this business.
    const stuck = await db.prepare("SELECT 1 FROM tz_charges WHERE business = ? AND kind = 'period' AND note = ? AND status = 'pending'").bind(s.business, period).first();
    if (stuck) {
      console.error(`tranzila: an unfinished charge for ${s.business} (${period}); check it in Tranzila`);
      continue;
    }
    const chargeId = crypto.randomUUID();
    await db.prepare("INSERT INTO tz_charges(id, business, kind, amount, status, note, created) VALUES(?, ?, 'period', ?, 'pending', ?, ?)")
      .bind(chargeId, s.business, chargeAmount(s.plan), period, nowIso).run();
    const card = await db.prepare("SELECT token, exp_month, exp_year, sto_ref FROM tz_cards WHERE business = ?").bind(s.business).first<Card>();
    const amount = chargeAmount(s.plan);
    const r: TxnOutcome = !card
      ? { ok: false, error: "no card" }
      : cardExpired(card.exp_month, card.exp_year, now)
        ? { ok: false, error: "card expired" }
        : await chargeCard(env, card, amount, chargeLabel(s.plan), `${s.name} · ${s.current_period_end.slice(0, 10)}`);
    const log = db
      .prepare("UPDATE tz_charges SET status = ?, txn_id = ?, auth_number = ?, error = ? WHERE id = ?")
      .bind(r.ok ? "paid" : "failed", r.ok ? r.txnId : null, r.ok ? r.auth : null, r.ok ? null : r.error, chargeId);
    if (r.ok) {
      // The next period runs a month from the one just paid (from now, if that one is long past).
      let next = addMonthsIso(s.current_period_end, 1);
      if (next <= nowIso) next = addMonthsIso(nowIso, 1);
      const first = !(await db.prepare("SELECT 1 FROM tz_charges WHERE business = ? AND kind = 'period' AND status = 'paid' AND id != ?").bind(s.business, chargeId).first());
      await db.batch([
        log,
        db.prepare("UPDATE subscriptions SET status = 'active', current_period_end = ?, fails = 0, next_try = NULL, charging = NULL, updated = ?, changed_at = ? WHERE business = ?")
          .bind(next, nowIso, nowIso, s.business),
      ]);
      news.push({ business: s.business, name: s.name, plan: s.plan, event: first ? "first_paid" : "paid" });
    } else {
      const fails = s.fails + 1;
      const retry = nextTry(fails, now);
      await db.batch([
        log,
        db.prepare("UPDATE subscriptions SET status = ?, fails = ?, next_try = ?, charging = NULL, updated = ?, changed_at = ? WHERE business = ?")
          .bind(retry ? "past_due" : "unpaid", fails, retry, nowIso, nowIso, s.business),
      ]);
      console.warn(`tranzila charge failed ${s.business}: ${r.error}`);
      // The owner hears on the first failure and when it stops; not on every retry.
      if (fails === 1 || !retry) news.push({ business: s.business, name: s.name, plan: s.plan, event: retry ? "failed" : "unpaid" });
    }
  }
  return news;
}

/** After the first paid charge, the gift counter kit is owed (once per business, in Israel). */
export async function oweKit(db: D1Database, business: string, plan: string, nowIso: string): Promise<boolean> {
  if (!kitIncluded(plan)) return false;
  const r = await db.prepare(`UPDATE businesses SET kit_due = ? WHERE id = ? AND kit_due IS NULL AND ${KIT_ELIGIBLE_SQL}`).bind(nowIso, business).run();
  return r.meta.changes === 1;
}
