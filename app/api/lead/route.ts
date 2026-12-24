import { env, waitUntil } from "cloudflare:workers";
import { getD1 } from "../../../db";
import { mailReady, sendMail, simpleMail, type MailEnv } from "../../../lib/server/mailer";
import { normalizeEmail } from "../../../lib/server/auth";
import { clientIp, fail, json, readJson, sameOrigin, str } from "../../../lib/server/http";
import { allow } from "../../../lib/server/rate-limit";
import { normalizePhone } from "../../../lib/phone";
import { CLIENT_STAGES, PROGRAM_LABEL, isAnyProgram, isStage, isTile, laterStage } from "../../../lib/leads";
import { isKind } from "../../../lib/start-design";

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
  // The SMS campaign's page (/sms) saves its leads the same way, with their own source, and can continue into sign-up.
  if (body.source === "start" || body.source === "sms" || body.source === "travel" || body.source === "workshops" || body.source === "evently" || body.source === "clinic" || body.source === "vet") return startLead(db, request, body);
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

const ID = /^[A-Za-z0-9-]{8,64}$/;
type AdminMailEnv = MailEnv & { PLATFORM_ADMIN_EMAILS?: string; PUBLIC_ORIGIN?: string };

/** An email to every platform admin (when mail is set up), sent after the answer. Never to the visitor. */
function tellAdmins(request: Request, subject: string, he: string[], en: string[]) {
  const e = env as unknown as AdminMailEnv;
  const admins = (e.PLATFORM_ADMIN_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!mailReady(e) || !admins.length) return;
  const origin = e.PUBLIC_ORIGIN || new URL(request.url).origin;
  waitUntil(Promise.all(admins.map((to) => sendMail(e, simpleMail(to, subject, he, en, { text: "למרכז הפניות", href: `${origin}/admin/leads` })).catch(() => undefined))).then(() => undefined));
}

/**
 * Sign-up's first step: who is signing up and how to reach them. Saved as a lead (source 'start') before the visitor
 * moves on, and the platform admins get an email, so a sign-up that stops half-way can still be followed up.
 * - The same browser sends its lead's id again when the details change: that row is updated.
 * - `requestId` (made once per form) makes a retry after a lost answer, or a double click, update instead of insert.
 * - The same phone again (another browser, a week later) continues that person's unfinished sign-up. The answer is
 *   only the id, so nothing saved before is shown to whoever typed the phone.
 * Then `action: "stage"` records each later step, and `action: "help"` a request to be called.
 */
async function startLead(db: D1Database, request: Request, body: Record<string, unknown>): Promise<Response> {
  if (body.action === "stage" || body.action === "help") return leadStep(db, request, body);
  if (!(await allow(db, `lead-start:${clientIp(request)}`, 12, 3600))) return fail("rate_limited", 429, "Too many requests");
  const business = str(body.business, 80);
  const contact = str(body.contact, 80);
  const phone = normalizePhone(body.phone);
  const emailRaw = typeof body.email === "string" ? body.email.trim() : "";
  const email = emailRaw ? normalizeEmail(emailRaw) : null;
  const lang = body.lang === "ar" ? "ar" : body.lang === "en" ? "en" : "he";
  const fields: Record<string, string> = {};
  if (!contact) fields.contact = "required";
  if (!business) fields.business = "required";
  if (!phone) fields.phone = "phone";
  if (emailRaw && !email) fields.email = "email";
  if (Object.keys(fields).length) return json({ error: "Invalid details", code: "bad_details", fields }, 400);
  const now = new Date().toISOString();
  const sms = body.source === "sms";
  // The Perkly Travel page (/travel): travel agencies asking about it.
  const travel = body.source === "travel";
  // The Perkly Workshops page (/workshops): classes and workshops asking about it.
  const workshops = body.source === "workshops";
  // The Evently page (/evently): event organizers asking about it.
  const evently = body.source === "evently";
  // The Perkly Clinic and Perkly Vet pages (/clinic, /vet): clinics and vets asking about them.
  const suite = body.source === "clinic" || body.source === "vet" ? (body.source as "clinic" | "vet") : null;
  // Marketing only with the separate box ticked; the time it was given is kept.
  const consent = body.marketing === true ? 1 : 0;
  const update = (id: string) =>
    db.prepare(
      `UPDATE leads SET business = ?, contact = ?, phone = ?, email = COALESCE(?, email), lang = ?, consent_marketing = ?,
         consent_at = CASE WHEN ? = 1 THEN COALESCE(consent_at, ?) ELSE NULL END, updated = ?
       WHERE id = ? AND source IN ('start', 'sms', 'travel', 'workshops', 'evently', 'clinic', 'vet') AND business_id IS NULL`,
    ).bind(business, contact, phone, email, lang, consent, consent, now, now, id).run();
  const own = typeof body.id === "string" && ID.test(body.id) ? body.id : null;
  if (own && (await update(own)).meta.changes) return json({ id: own });
  const requestId = typeof body.requestId === "string" && ID.test(body.requestId) ? body.requestId : null;
  if (requestId && (await update(requestId)).meta.changes) return json({ id: requestId });
  // The same phone, an unfinished sign-up from the last 60 days: continue it.
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const earlier = await db
    .prepare("SELECT id FROM leads WHERE phone = ? AND source IN ('start', 'sms', 'travel', 'workshops', 'evently', 'clinic', 'vet') AND business_id IS NULL AND created >= ? ORDER BY created DESC LIMIT 1")
    .bind(phone, since)
    .first<{ id: string }>();
  if (earlier && (await update(earlier.id)).meta.changes) return json({ id: earlier.id });
  const newId = requestId ?? crypto.randomUUID();
  const r = await db
    .prepare(
      `INSERT OR IGNORE INTO leads(id, created, updated, business, contact, phone, email, lang, source, stage, status, consent_marketing, consent_at)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, 'contact', 'new', ?, ?)`,
    )
    .bind(newId, now, now, business, contact, phone, email, lang, travel ? "travel" : workshops ? "workshops" : evently ? "evently" : suite ?? (sms ? "sms" : "start"), consent, consent ? now : null)
    .run();
  if (r.meta.changes) {
    tellAdmins(request, travel ? `סוכנות נסיעות פנתה ל־Perkly Travel: ${business}` : workshops ? `חוג או סדנה פנו ל־Perkly Workshops: ${business}` : evently ? `מארגן אירועים פנה ל־Evently: ${business}` : suite ? `${suite === "vet" ? "מרפאה וטרינרית פנתה ל־Perkly Vet" : "קליניקה פנתה ל־Perkly Clinic"}: ${business}` : sms ? `ליד חדש מקמפיין SMS: ${business}` : `ליד חדש ב־Perkly: ${business}`,
      [travel ? `${contact} (${business}) השאיר/ה פרטים בדף Perkly Travel.` : suite ? `${contact} (${business}) השאיר/ה פרטים בדף ${suite === "vet" ? "Perkly Vet" : "Perkly Clinic"}.` : sms ? `${contact} (${business}) השאיר/ה פרטים בדף קמפיין ה־SMS.` : `${contact} התחיל/ה לפתוח חשבון ל־${business}.`, `טלפון: ${phone}`, "אם ההרשמה לא תסתיים, אפשר לחזור אליו/ה. כל הפרטים והשלב שבו עצר/ה: במרכז הפניות."],
      [`${contact} started signing up ${business}.`, `Phone: ${phone}`]);
  }
  return json({ id: newId });
}

/** A later step of a sign-up (type of business, card type, design, account), or a request for help. */
async function leadStep(db: D1Database, request: Request, body: Record<string, unknown>): Promise<Response> {
  if (!(await allow(db, `lead-step:${clientIp(request)}`, 120, 3600))) return fail("rate_limited", 429, "Too many requests");
  const id = typeof body.id === "string" && ID.test(body.id) ? body.id : null;
  if (!id) return fail("bad_request", 400);
  const row = await db
    .prepare("SELECT stage, kind, program, help_at, business, contact, phone FROM leads WHERE id = ? AND source IN ('start', 'sms')")
    .bind(id)
    .first<{ stage: string | null; kind: string | null; program: string | null; help_at: string | null; business: string; contact: string; phone: string }>();
  if (!row) return fail("not_found", 404);
  const now = new Date().toISOString();
  const kind = isTile(body.kind) ? body.kind : row.kind;
  const program = isAnyProgram(body.program) ? body.program : row.program;
  const card = cleanCard(body.card);
  if (body.action === "help") {
    await db.prepare("UPDATE leads SET help_at = COALESCE(help_at, ?), kind = ?, program = ?, card = COALESCE(?, card), updated = ? WHERE id = ?")
      .bind(now, kind, program, card, now, id).run();
    if (!row.help_at) {
      tellAdmins(request, `ביקשו שנעזור: ${row.business}`,
        [`${row.contact} (${row.business}) ביקש/ה שנחזור אליו/ה ונעזור לפתוח את הכרטיס.`, `טלפון: ${row.phone}`, ...(program ? [`סוג הכרטיס: ${PROGRAM_LABEL[program] ?? program}`] : [])],
        [`${row.contact} (${row.business}) asked us to call and help.`, `Phone: ${row.phone}`]);
    }
    return json({ ok: true });
  }
  if (!isStage(body.stage) || !CLIENT_STAGES.includes(body.stage)) return fail("bad_request", 400);
  await db.prepare("UPDATE leads SET stage = ?, kind = ?, program = ?, card = COALESCE(?, card), updated = ? WHERE id = ?")
    .bind(laterStage(row.stage, body.stage), kind, program, card, now, id).run();
  return json({ ok: true });
}

/** The card a visitor designed, as short JSON for Perkly (only known fields, limited). */
function cleanCard(v: unknown): string | null {
  if (!v || typeof v !== "object") return null;
  const c = v as Record<string, unknown>;
  const out: Record<string, string | number> = {};
  const reward = typeof c.reward === "string" ? str(c.reward, 160) : "";
  if (reward) out.reward = reward;
  if (Number.isInteger(c.target) && (c.target as number) >= 2 && (c.target as number) <= 30) out.target = c.target as number;
  if (isKind(c.palette)) out.palette = c.palette;
  if (Number.isInteger(c.pct) && (c.pct as number) >= 1 && (c.pct as number) <= 30) out.pct = c.pct as number;
  return Object.keys(out).length ? JSON.stringify(out) : null;
}
