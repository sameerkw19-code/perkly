import { redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import { getD1 } from "../../../db";
import { currentUser } from "../../../lib/server/page-session";
import { getMembership } from "../../../lib/server/auth";
import { iframeUrl, tranzilaFor } from "../../../lib/server/tranzila";
import { chargeAmount, iframeParams, signState, type CardState, type TzPlan } from "../../../lib/tranzila";
import { trialDaysFor } from "../../../lib/server/polar";
import { TRIAL_DAYS } from "../../../lib/server/billing";

export const dynamic = "force-dynamic";
export const metadata = { referrer: "no-referrer", robots: { index: false } };

function ilDay(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", year: "numeric" }).format(d);
}

/** When a subscription started now would first charge (the trial for a first subscription, or through free access). */
function firstChargeOf(firstTime: boolean, compUntil: string | null): string {
  const now = Date.now();
  return new Date(now + trialDaysFor(firstTime, compUntil, TRIAL_DAYS, now) * 86_400_000).toISOString();
}

/** The signed state for this card page (when it was made, so a late return is refused). */
function stateNow(s: Omit<CardState, "t">): Promise<string> {
  return signState(env.TRANZILA_SECRET!, { ...s, t: Date.now() });
}

// The card step of a shekel subscription: Tranzila's own card form (on its token terminal) inside our page. The card
// is typed there, never here; Tranzila sends us a token, which we check with Tranzila before saving it.
// ?b=<business>&plan=monthly|commit&from=billing|start, or &mode=update to replace the card of a running subscription.
export default async function CardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const user = await currentUser();
  const businessId = one(q.b);
  if (!user) redirect(`/login?next=${encodeURIComponent(`/billing/card?b=${businessId}&plan=${one(q.plan)}&from=${one(q.from)}&mode=${one(q.mode)}`)}`);
  const db = getD1();
  const membership = businessId ? await getMembership(db, user.id, businessId) : null;
  if (!membership || membership.role !== "owner") redirect("/billing");
  const b = await db
    .prepare("SELECT b.name, b.currency, b.comp_until, s.status, s.plan, s.provider, s.external_subscription, s.current_period_end FROM businesses b LEFT JOIN subscriptions s ON s.business = b.id WHERE b.id = ?")
    .bind(businessId)
    .first<{ name: string; currency: string; comp_until: string | null; status: string | null; plan: string | null; provider: string | null; external_subscription: string | null; current_period_end: string | null }>();
  if (!b || !tranzilaFor(env, b.currency)) redirect("/billing");
  const live = ["active", "trialing", "past_due"].includes(b.status ?? "");
  const update = one(q.mode) === "update";
  // A new card is only for a Tranzila subscription; a new subscription only when none is running.
  if (update ? b.provider !== "tranzila" || !(live || b.status === "unpaid") : live) redirect("/billing");
  const plan: TzPlan = update ? (b.plan === "commit" ? "commit" : "monthly") : one(q.plan) === "commit" ? "commit" : "monthly";
  const from = one(q.from) === "start" ? "start" : "billing";
  const origin = (env as unknown as { PUBLIC_ORIGIN?: string }).PUBLIC_ORIGIN || "https://perkly.shop";
  const payNow = !update && one(q.now) === "1";
  const state = await stateNow({ b: businessId, p: plan, m: update ? "update" : "new", u: user.id, f: from, ...(payNow ? { n: true } : {}) });
  const src = iframeUrl(env, iframeParams({ plan, state, origin, company: b.name, contact: user.name, email: user.email }));
  const firstCharge = update ? b.current_period_end : payNow ? null : firstChargeOf(!b.external_subscription, b.comp_until);
  const price = chargeAmount(plan);
  return (
    <main className="card" lang="he" dir="rtl" style={{ maxWidth: 560, margin: "32px auto", padding: 24 }}>
      <a href={from === "start" ? `/start?b=${businessId}` : "/billing"} style={{ fontSize: 14, display: "inline-block", marginBottom: 12 }}>← חזרה</a>
      <h1 style={{ fontSize: 22, marginBottom: 8 }}>{update ? "החלפת כרטיס אשראי" : "פרטי תשלום"}</h1>
      <p style={{ marginBottom: 6 }}><strong>{b.name}</strong> · {plan === "commit" ? `התחייבות לשנה · ${price} ₪ לחודש` : `חודשי · ${price} ₪ לחודש`}</p>
      <p className="muted" style={{ marginBottom: 12, fontSize: 14 }}>
        {update
          ? "הכרטיס החדש יחויב מהחיוב הבא."
          : payNow
            ? "החיוב הראשון היום, מיד אחרי שמירת הכרטיס, ואחר כך פעם בחודש."
            : `עכשיו לא יורד כסף. החיוב הראשון ב־${ilDay(firstCharge!)}, ואחר כך פעם בחודש. אפשר לבטל לפני כן.`}
        {plan === "commit" && !update ? " בביטול לפני תום השנה החיוב ממשיך עוד חודשיים, או עד סוף השנה אם נשאר פחות." : ""}
      </p>
      <iframe
        title="טופס כרטיס אשראי מאובטח של טרנזילה"
        src={src}
        allow="payment"
        style={{ width: "100%", height: 560, border: "1px solid #e5e5e5", borderRadius: 12, background: "#fff" }}
      />
      <p className="muted" style={{ marginTop: 10, fontSize: 13 }}>
        🔒 פרטי הכרטיס מוקלדים בטופס המאובטח של טרנזילה (תקן PCI DSS) ולא נשמרים אצל Perkly.
      </p>
    </main>
  );
}
