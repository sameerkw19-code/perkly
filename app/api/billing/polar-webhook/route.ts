import { storeSubscription } from "../../../../lib/server/subscription-store";
import { env, waitUntil } from "cloudflare:workers";
import { mailReady, sendMail, simpleMail } from "../../../../lib/server/mailer";
import { getD1 } from "../../../../db";
import { subscriptionRow, verifyWebhook } from "../../../../lib/server/polar";
import { planOf } from "../../../../lib/server/billing";
import { kitIncluded } from "../../../../lib/pricing";
import { applyCommitment } from "../../../../lib/server/commitment";
import { WHATSAPP_INTL } from "../../../landing/content";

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
      // Yearly and one-year commitment plans: the counter kit is owed once the first payment went through (active, not
      // trialing). Set once per business, so renewals and repeated events never owe a second kit.
      const kitPlan = planOf(row.plan, env);
      if (before && row.status === "active" && kitIncluded(kitPlan)) {
        const owed = await getD1()
          .prepare(
            `UPDATE businesses SET kit_due = ? WHERE id = ? AND kit_due IS NULL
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

/** A subscriber on a plan with the counter kit is owed one: the owners are asked for a delivery address, the admins are told to ship it. */
async function tellAboutKit(business: string, name: string, plan: string, origin: string) {
  const he = plan === "commit" ? "מסלול ההתחייבות לשנה" : "המנוי השנתי";
  const en = plan === "commit" ? "one-year commitment plan" : "yearly plan";
  if (!mailReady(env)) return;
  const db = getD1();
  const owners = await db
    .prepare("SELECT u.email FROM memberships m JOIN users u ON u.id = m.user WHERE m.business = ? AND m.role = 'owner' AND m.revoked IS NULL")
    .bind(business)
    .all<{ email: string }>();
  const admins = (env.PLATFORM_ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const wa = `https://wa.me/${WHATSAPP_INTL}?text=${encodeURIComponent(`היי, זו כתובת המשלוח לערכת הקופה של ${name}:`)}`;
  const ownerMails = (owners.results ?? []).map((o) =>
    simpleMail(
      o.email,
      `ערכת הקופה של ${name} בדרך`,
      [`תודה שבחרתם ב${he} של Perkly.`, `ערכת הקופה (2 פוסטרים וסטנד QR) כלולה במנוי. שלחו לנו בוואטסאפ כתובת למשלוח, ונשלח אותה.`],
      [`Thanks for choosing the Perkly ${en}. The counter kit (2 posters and a QR stand) is included. Send us a delivery address on WhatsApp and we'll ship it.`],
      { text: "שליחת כתובת בוואטסאפ", href: wa },
    ),
  );
  const adminMails = admins.map((email) =>
    simpleMail(email, `ערכת קופה למשלוח: ${name}`, [`${name} שילם על ${he}, ומגיעה לו ערכת קופה.`, `הבעלים התבקש לשלוח כתובת בוואטסאפ. אחרי המשלוח מסמנים "נשלחה" בדף העסק.`], [`${name} paid for the ${en} and is owed a counter kit.`], { text: "לדף העסק", href: `${origin}/admin/b/${business}` }),
  );
  await Promise.all([...ownerMails, ...adminMails].map((m) => sendMail(env, m)));
}

/** Payment trouble is told by email to the business's owners and to the platform admins, not only shown on a screen. */
async function tellAboutPayment(business: string, name: string, status: string, origin: string) {
  if (!mailReady(env)) return;
  const db = getD1();
  const owners = await db
    .prepare("SELECT u.email FROM memberships m JOIN users u ON u.id = m.user WHERE m.business = ? AND m.role = 'owner' AND m.revoked IS NULL")
    .bind(business)
    .all<{ email: string }>();
  const admins = (env.PLATFORM_ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const failed = status === "past_due" || status === "unpaid";
  const he = failed
    ? [`התשלום על המנוי של ${name} ב-Perkly לא עבר.`, "כדי שהכרטיסים ימשיכו לעבוד בלי הפסקה, כדאי לעדכן את אמצעי התשלום."]
    : [`המנוי של ${name} ב-Perkly הסתיים.`, "אפשר לחדש אותו בכל רגע מדף המנוי."];
  const en = failed
    ? [`The payment for ${name}'s Perkly subscription did not go through. Update the payment method to keep the cards running.`]
    : [`${name}'s Perkly subscription has ended. You can renew it any time from the billing page.`];
  const subject = failed ? `התשלום ל-Perkly לא עבר (${name})` : `המנוי ל-Perkly הסתיים (${name})`;
  const to = new Set([...(owners.results ?? []).map((o) => o.email), ...admins]);
  await Promise.all([...to].map((email) => sendMail(env, simpleMail(email, subject, he, en, { text: "לדף המנוי", href: `${origin}/billing` }))));
}
