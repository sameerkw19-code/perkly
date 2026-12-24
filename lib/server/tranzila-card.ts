// A card back from Tranzila's page: checked with Tranzila, then saved. Called by Tranzila's notice and by the return
// to our site (whichever comes first), so the owner sees the result right away. Nothing is trusted from the page
// itself: the state must carry our signature, and the token must pass a standing order opened with Tranzila.

import { getD1 } from "../../db";
import { cardExpiry, readState, type CardState } from "../tranzila.ts";
import { TRIAL_DAYS } from "./billing";
import { trialDaysFor } from "./polar";
import { openStandingOrder, saveCard, type TranzilaEnv } from "./tranzila";

/** Form fields from Tranzila (POST body, or the query on a GET return). */
export async function readFields(request: Request): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [k, v] of new URL(request.url).searchParams) out[k] = v;
  if (request.method === "POST") {
    const type = request.headers.get("content-type") ?? "";
    if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
      const form = await request.formData().catch(() => null);
      form?.forEach((v, k) => { if (typeof v === "string") out[k] = v; });
    } else {
      const text = await request.text().catch(() => "");
      for (const [k, v] of new URLSearchParams(text)) out[k] = v;
    }
  }
  return out;
}

export type CardResult = { state: CardState | null; result: "saved" | "updated" | "taken" | "declined" | "invalid" | "done" };

export async function acceptCard(env: TranzilaEnv, f: Record<string, string>, now = new Date()): Promise<CardResult> {
  const state = await readState(env.TRANZILA_SECRET ?? "", f.pk || f.remarks);
  if (!state || !env.TRANZILA_SECRET) return { state: null, result: "invalid" };
  if (f.Response !== "000" || !f.TranzilaTK) return { state, result: "declined" };
  const exp = cardExpiry(f);
  if (!exp) return { state, result: "invalid" };
  const db = getD1();
  const txn = f.index || f.transaction_id || null;
  // The same card already handled (Tranzila's notice and the return both arrive).
  if (txn) {
    const seen = await db.prepare("SELECT 1 FROM tz_cards WHERE business = ? AND card_txn = ?").bind(state.b, txn).first();
    if (seen) return { state, result: "done" };
  }
  const order = await openStandingOrder(env, f.TranzilaTK, exp, state.p);
  if (!order.ok) {
    console.warn(`tranzila card check failed ${state.b}: ${order.error}`);
    return { state, result: "declined" };
  }
  // When the first charge comes: the same rule as the Polar checkout (the trial for a first subscription, or through
  // the free access an admin gave, whichever is later).
  const b = await db
    .prepare("SELECT b.comp_until, s.external_subscription FROM businesses b LEFT JOIN subscriptions s ON s.business = b.id WHERE b.id = ?")
    .bind(state.b)
    .first<{ comp_until: string | null; external_subscription: string | null }>();
  if (!b) return { state, result: "invalid" };
  const days = state.n ? 0 : trialDaysFor(!b.external_subscription, b.comp_until, TRIAL_DAYS, now.getTime());
  const firstCharge = new Date(now.getTime() + days * 86_400_000).toISOString();
  const result = await saveCard(db, {
    business: state.b, plan: state.p, mode: state.m, token: f.TranzilaTK, exp, last4: (f.ccno || order.last4 || "").slice(-4) || null,
    stoRef: order.txnId, cardTxn: txn, firstCharge, nowIso: now.toISOString(),
  });
  return { state, result };
}
