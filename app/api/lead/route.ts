import { env, waitUntil } from "cloudflare:workers";
import { getD1 } from "../../../db";
import { mailReady, sendMail, simpleMail, type MailEnv } from "../../../lib/server/mailer";
import { normalizeEmail } from "../../../lib/server/auth";
import { clientIp, fail, json, readJson, sameOrigin, str } from "../../../lib/server/http";
import { allow } from "../../../lib/server/rate-limit";
import { normalizePhone } from "../../../lib/phone";

export const dynamic = "force-dynamic";

const KINDS = new Set(["cafe", "barber", "food", "icecream", "studio", "bar", "other"]);

// Public: a business owner asks to join the pilot. Stored for the platform admin (/admin).
// Field errors are returned per field so the form can show them next to the inputs.
export async function POST(request: Request) {
  const body = await readJson(request);
  if (!sameOrigin(request)) return fail("bad_origin", 403, "Invalid origin");
  if (!body) return fail("bad_request", 400, "Invalid request");
  const db = getD1();
  // The first step of sign-up (/start): name, phone and business, saved before anything else.
  if (body.source === "start") return startLead(db, request, body);
  if (!(await allow(db, `lead-ip:${clientIp(request)}`, 5, 3600))) return fail("rate_limited", 429, "Too many requests");

  const business = str(body.business, 80);
  const contact = str(body.contact, 80);
  const phone = normalizePhone(body.phone);
  const emailRaw = typeof body.email === "string" ? body.email.trim() : "";
  const email = emailRaw ? normalizeEmail(emailRaw) : null;
  const kind = typeof body.kind === "string" && KINDS.has(body.kind) ? body.kind : null;
  const city = typeof body.city === "string" ? str(body.city, 60) : null;
  const note = typeof body.note === "string" ? str(body.note, 500) : null;
  const lang = body.lang === "ar" ? "ar" : "he";

  const fields: Record<string, string> = {};
  if (!business) fields.business = "required";
  if (!contact) fields.contact = "required";
  if (!phone) fields.phone = "phone";
  if (emailRaw && !email) fields.email = "email";
  if (body.privacy !== true) fields.privacy = "required";
  if (Object.keys(fields).length) return json({ error: "Invalid details", code: "bad_details", fields }, 400);

  // The same request sent twice (double click, retry) is stored once.
  const requestId = typeof body.requestId === "string" && /^[A-Za-z0-9-]{8,64}$/.test(body.requestId) ? body.requestId : crypto.randomUUID();
  await db
    .prepare(
      `INSERT OR IGNORE INTO leads(id, created, business, contact, phone, email, kind, city, kit, note, lang, consent_marketing)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(requestId, new Date().toISOString(), business, contact, phone, email, kind, city, body.kit === true ? 1 : 0, note, lang, body.marketing === true ? 1 : 0)
    .run();
  return json({ ok: true });
}

/**
 * Sign-up's first step: who is signing up and how to reach them. Saved as a lead (source 'start') right away, and the
 * platform admins get an email, so a sign-up that stops half-way can still be followed up. The same browser sends its
 * lead's id again when the details change, and the row is updated instead of a new one.
 */
async function startLead(db: D1Database, request: Request, body: Record<string, unknown>): Promise<Response> {
  if (!(await allow(db, `lead-start:${clientIp(request)}`, 12, 3600))) return fail("rate_limited", 429, "Too many requests");
  const business = str(body.business, 80);
  const contact = str(body.contact, 80);
  const phone = normalizePhone(body.phone);
  const lang = body.lang === "ar" ? "ar" : body.lang === "en" ? "en" : "he";
  const fields: Record<string, string> = {};
  if (!contact) fields.contact = "required";
  if (!phone) fields.phone = "phone";
  if (!business) fields.business = "required";
  if (Object.keys(fields).length) return json({ error: "Invalid details", code: "bad_details", fields }, 400);
  const now = new Date().toISOString();
  const id = typeof body.id === "string" && /^[A-Za-z0-9-]{8,64}$/.test(body.id) ? body.id : null;
  if (id) {
    const r = await db
      .prepare("UPDATE leads SET business = ?, contact = ?, phone = ?, lang = ?, updated = ? WHERE id = ? AND source = 'start' AND business_id IS NULL")
      .bind(business, contact, phone, lang, now, id)
      .run();
    if (r.meta.changes) return json({ id });
  }
  const newId = crypto.randomUUID();
  await db
    .prepare("INSERT INTO leads(id, created, updated, business, contact, phone, lang, source, consent_marketing) VALUES(?, ?, ?, ?, ?, ?, ?, 'start', 0)")
    .bind(newId, now, now, business, contact, phone, lang)
    .run();
  const e = env as unknown as MailEnv & { PLATFORM_ADMIN_EMAILS?: string; PUBLIC_ORIGIN?: string };
  const admins = (e.PLATFORM_ADMIN_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (mailReady(e) && admins.length) {
    const origin = e.PUBLIC_ORIGIN || new URL(request.url).origin;
    waitUntil(Promise.all(admins.map((to) => sendMail(e, simpleMail(
      to,
      `התחיל הרשמה ב־Perkly: ${business}`,
      [`${contact} התחיל/ה לפתוח חשבון ל־${business}.`, `טלפון: ${phone}`, "אם ההרשמה לא תסתיים, אפשר לחזור אליו/ה. כל ההרשמות שהתחילו: בדף הפניות."],
      [`${contact} started signing up ${business}.`, `Phone: ${phone}`],
      { text: "לדף הפניות", href: `${origin}/admin/leads` },
    )).catch(() => undefined))).then(() => undefined));
  }
  return json({ id: newId });
}
