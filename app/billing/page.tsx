import { redirect } from "next/navigation";
import { getD1 } from "../../db";
import { currentUser } from "../../lib/server/page-session";
import { getMemberships } from "../../lib/server/auth";
import { env } from "cloudflare:workers";
import { billingConfigured, commitConfigured, trialDaysFor, yearlyConfigured } from "../../lib/server/polar";
import { planOf, TRIAL_DAYS } from "../../lib/server/billing";
import BillingView, { type BillingBusiness } from "./billing-view";
import { asCurrency } from "../../lib/pricing";
import { endsOn } from "../../lib/commitment";

export const dynamic = "force-dynamic";

/** When a subscription started now would first charge: after the trial, or after the free access. */
function firstChargeOf(firstTime: boolean, compUntil: string | null): string {
  const now = Date.now();
  return new Date(now + trialDaysFor(firstTime, compUntil, TRIAL_DAYS, now) * 86_400_000).toISOString();
}

// Owner's subscription page. Shows each business the owner runs and its subscription status.
// Owners can subscribe through Polar once POLAR_* secrets are set.
export default async function BillingPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const db = getD1();
  // A library pays outside the site (its contract is set by Perkly): it has no billing here.
  const memberships = (await getMemberships(db, user.id)).filter((m) => m.role === "owner" && m.program !== "library");
  const subs = await db
    .prepare(
      `SELECT b.id, b.name, b.currency, s.status, s.plan, s.current_period_end AS periodEnd, s.external_subscription AS sub, b.comp_until AS compUntil, b.kit_due AS kitDue, b.kit_sent AS kitSent, (b.kit_promised = 1 OR b.currency = 'ILS') AS kitPromised,
         s.commit_hold AS commitHold, s.commit_ending AS commitEnding, s.provider, s.ends_at AS endsAt, c.last4, c.exp_month AS expMonth, c.exp_year AS expYear
       FROM businesses b LEFT JOIN subscriptions s ON s.business = b.id LEFT JOIN tz_cards c ON c.business = b.id
       WHERE b.id IN (${memberships.map(() => "?").join(",") || "''"})`,
    )
    .bind(...memberships.map((m) => m.business))
    .all<{ id: string; name: string; currency: string; status: string | null; plan: string | null; periodEnd: string | null; sub: string | null; compUntil: string | null; kitDue: string | null; kitSent: string | null; kitPromised: number; commitHold: string | null; commitEnding: number | null; provider: string | null; endsAt: string | null; last4: string | null; expMonth: number | null; expYear: number | null }>();
  const businesses: BillingBusiness[] = subs.results.map((b) => ({
    id: b.id,
    name: b.name,
    status: b.status ?? "none",
    periodEnd: b.periodEnd,
    compUntil: b.compUntil && b.compUntil > new Date().toISOString() ? b.compUntil : null,
    plan: b.status ? planOf(b.plan, env) : null,
    // A commitment plan cancelled early: it ends by itself on this day (or at this period's end, once set to end).
    endsOn: b.provider === "tranzila" ? b.endsAt : b.commitEnding && b.periodEnd ? b.periodEnd : b.commitHold && b.periodEnd ? endsOn(b.periodEnd, b.commitHold) : null,
    tz: b.provider === "tranzila" && b.expMonth ? { last4: b.last4, exp: `${String(b.expMonth).padStart(2, "0")}/${String(b.expYear).slice(-2)}`, ending: !!b.endsAt } : null,
    kit: b.kitSent ? "sent" : b.kitDue ? "due" : b.kitPromised ? "promised" : null,
    manage: !!b.sub && b.provider !== "tranzila",
    // The same rule as the checkout: the trial runs through the free access.
    firstCharge: firstChargeOf(!b.sub, b.compUntil),
  }));
  // Prices in the owner's currency (the first business; an owner's businesses share a market).
  const currency = asCurrency(subs.results[0]?.currency);
  return <BillingView businesses={businesses} configured={billingConfigured(env)} yearly={yearlyConfigured(env, currency)} commit={commitConfigured(env, currency)} currency={currency} />;
}
