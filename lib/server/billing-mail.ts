// Billing emails, for both payment providers (Polar and Tranzila): payment trouble or an ended subscription, and the
// counter kit owed on plans that include it. Sent to the business's owners and to the platform admins.

import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { mailReady, sendMail, simpleMail } from "./mailer";
import { WHATSAPP_INTL } from "../../app/landing/content";

/** A subscriber on a plan with the counter kit is owed one: the owners are asked for a delivery address, the admins are told to ship it. */
export async function tellAboutKit(business: string, name: string, plan: string, origin: string) {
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
      [`תודה שבחרתם ב${he} של Perkly.`, `ערכת הקופה (2 פוסטרים וסטנד QR) שהובטחה לכם בהרשמה מחכה למשלוח. שלחו לנו בוואטסאפ כתובת, ונשלח אותה.`],
      [`Thanks for choosing the Perkly ${en}. The counter kit (2 posters and a QR stand) promised when you signed up is ready to ship. Send us a delivery address on WhatsApp and we'll ship it.`],
      { text: "שליחת כתובת בוואטסאפ", href: wa },
    ),
  );
  const adminMails = admins.map((email) =>
    simpleMail(email, `ערכת קופה למשלוח: ${name}`, [`${name} שילם על ${he}, ומגיעה לו ערכת קופה.`, `הבעלים התבקש לשלוח כתובת בוואטסאפ. אחרי המשלוח מסמנים "נשלחה" בדף העסק.`], [`${name} paid for the ${en} and is owed a counter kit.`], { text: "לדף העסק", href: `${origin}/admin/b/${business}` }),
  );
  await Promise.all([...ownerMails, ...adminMails].map((m) => sendMail(env, m)));
}

/** Payment trouble is told by email to the business's owners and to the platform admins, not only shown on a screen. */
export async function tellAboutPayment(business: string, name: string, status: string, origin: string) {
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
