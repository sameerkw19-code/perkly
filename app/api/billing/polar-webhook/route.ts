import { storeSubscription } from "../../../../lib/server/subscription-store";
import { env, waitUntil } from "cloudflare:workers";
import { tellAboutKit, tellAboutPayment } from "../../../../lib/server/billing-mail";
import { getD1 } from "../../../../db";
import { subscriptionRow, verifyWebhook } from "../../../../lib/server/polar";
import { planOf } from "../../../../lib/server/billing";
import { KIT_ELIGIBLE_SQL, kitIncluded } from "../../../../lib/pricing";
import { applyCommitment } from "../../../../lib/server/commitment";

export const dynamic = "force-dynamic";

// Polar calls this with subscription events. Only a valid signature is accepted.
export async function POST(request: Request) {
  if (!env.POLAR_WEBHOOK_SECRET) return new Response("not configured", { status: 503 });
  const raw = await request.text();
  const valid = await verifyWebhook(
    env.POLAR_WEBHOOK_SECRET,
    {
      id: request.headers.get("webhook-id"),
      timestamp: request.headers.get("webhook-timestamp"),
      signature: request.headers.get("webhook-signature"),
    },
    raw,
  );
  if (!valid) return new Response("bad signature", { status: 403 });
  let event: { type: string; data: Record<string, unknown> };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("bad json", { status: 400 });
  }
  const row = subscriptionRow(event);
  if (row) {
    // A subscription an admin linked to another business (paid on staging, then the business moved here):
    // its metadata still names the old id, so follow the stored link.
    const known = await getD1().prepare("SELECT 1 FROM businesses WHERE id = ?").bind(row.business).first();
    if (!known && row.externalSubscription) {
      const linked = await getD1().prepare("SELECT business FROM subscriptions WHERE external_subscription = ?").bind(row.externalSubscription).first<{ business: string }>();
      if (linked) row.business = linked.business;
    }
    const before = await getD1()
      .prepare("SELECT s.status, b.name FROM businesses b LEFT JOIN subscriptions s ON s.business = b.id WHERE b.id = ?")
      .bind(row.business)
      .first<{ status: string | null; name: string }>();
    const sent = Number(request.headers.get("webhook-timestamp"));
    const changedAt = row.changedAt ?? new Date(sent * 1000).toISOString();
    try {
      // Same subscription: only a newer change applies. Another subscription (the owner subscribed
      // again) takes over only when it is live, or when the stored one is no longer live; so a late
      // "canceled" for an old subscription never ends a new paid one.
      await storeSubscription(getD1(), row, changedAt).run();
      // The one-year commitment plan: an early cancellation is held (it keeps charging two more months), then ends.
      if (planOf(row.plan, env) === "commit") {
        const done = await applyCommitment(getD1(), env, event.data, new URL(request.url).origin).catch((e) => `error ${String(e)}`);
        if (done !== "none") console.log(`commitment ${row.business}: ${done}`);
      }
      const bad = ["past_due", "unpaid", "canceled", "revoked"];
      if (before && bad.includes(row.status) && before.status !== row.status) {
        const now = await getD1().prepare("SELECT status FROM subscriptions WHERE business = ?").bind(row.business).first<{ status: string }>();
        // Only when this event actually changed the stored status (an old or out-of-order event does not).
        if (now?.status === row.status) waitUntil(tellAboutPayment(row.business, before.name, row.status, new URL(request.url).origin));
      }
      // The gift counter kit (Israel, any plan, shipped by Perkly): owed once the first payment went through
      // (active, not trialing). Set once per business, so renewals and repeated events never owe a second kit.
      const kitPlan = planOf(row.plan, env);
      if (before && row.status === "active" && kitIncluded(kitPlan)) {
        const owed = await getD1()
          .prepare(
            `UPDATE businesses SET kit_due = ? WHERE id = ? AND kit_due IS NULL AND ${KIT_ELIGIBLE_SQL}
               AND EXISTS (SELECT 1 FROM subscriptions WHERE business = ? AND external_subscription = ? AND status = 'active')`,
          )
          .bind(new Date().toISOString(), row.business, row.business, row.externalSubscription)
          .run();
        if (owed.meta.changes === 1) waitUntil(tellAboutKit(row.business, before.name, kitPlan, new URL(request.url).origin));
      }
    } catch (error) {
      // An unknown business (or a subscription already tied to another one) can never succeed,
      // so it is acknowledged instead of being retried forever.
      if (/constraint/i.test(String(error))) {
        console.warn("polar webhook ignored", event.type);
        return new Response("", { status: 202 });
      }
      throw error;
    }
  }
  return new Response("", { status: 202 });
}
