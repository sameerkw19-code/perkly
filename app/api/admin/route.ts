import { passProgram } from "../../../lib/server/balance-pass";
import { cleanLibraryCode } from "../../../lib/library-contract";
import { env } from "cloudflare:workers";
import { getD1 } from "../../../db";
import { getUser, isPlatformAdmin } from "../../../lib/server/auth";
import { fail, json, readJson, sameOrigin, str } from "../../../lib/server/http";
import { normalizeEmail } from "../../../lib/server/auth";
import { mailReady, sendMail, simpleMail } from "../../../lib/server/mailer";
import { randomToken, sha256, verifyPassword } from "../../../lib/server/crypto";
import { allow } from "../../../lib/server/rate-limit";
import { cancelAtPeriodEnd, findSubscription, getSubscription, polarConfigured } from "../../../lib/server/polar";
import { storeSubscription } from "../../../lib/server/subscription-store";
import { cancelSubscription, manualCharge, tranzilaConfigured } from "../../../lib/server/tranzila";
import { applePushReady, pushAppleBusinessNow, pushTokens } from "../../../lib/server/apple-push";
import { ensureBookingSetup } from "../../../lib/server/booking";
import { sendTemplate, waConfig } from "../../../lib/server/whatsapp";
import { WA_TEMPLATES } from "../../../lib/whatsapp.ts";
import { normalizePhone } from "../../../lib/phone";
import { customerForPass } from "../../../lib/server/apple-wallet";
import { AVG_TARGET_MAX } from "../../../lib/cashback.ts";
import { passLook } from "../../../lib/server/designs";
import { debugObjects, objectSaved, updateLoyaltyObject, walletConfig } from "../../../lib/server/google-wallet";

export const dynamic = "force-dynamic";

const MAX_COMP_DAYS = 366;
/** Free access "without an end date": a date far in the future, so every check stays a date comparison. */
const FOREVER = "9999-12-31T00:00:00.000Z";

// Platform admin actions on one business. Every change is written to admin_log in the same batch.
// Actions: suspend (with reason), unsuspend, grant_comp (free access for N days, or forever: true), clear_comp,
// update_business (name, reward, target), transfer_owner (to an existing user by email), archive, restore,
// kit_sent (the yearly plan's counter kit was shipped), reset_data (delete every customer, stamp and reward, for test
// businesses; the admin types the business name and their password), apple_push_test (refresh the business's Apple Wallet passes
// now and return what Apple answered), owner_link (a one-time link that makes the client the owner of a business Perkly built).
export async function POST(request: Request) {
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  // Same answer as a missing route for everyone who is not an admin, checked before anything else.
  if (!user || !isPlatformAdmin(user, env)) return fail("not_found", 404);
  if (!sameOrigin(request)) return fail("bad_origin", 403, "Invalid origin");
  const body = await readJson(request);
  if (!body) return fail("bad_request", 400);

  const businessId = str(body.business, 64);
  if (!businessId) return fail("bad_request", 400);
  const business = await db.prepare("SELECT id, owner, name, archived, program, suite, lib_code FROM businesses WHERE id = ?").bind(businessId).first<{ id: string; owner: string; name: string; archived: string | null; program: string; suite: string | null; lib_code: string | null }>();
  if (!business) return fail("not_found", 404, "Business not found");

  const now = new Date();
  const nowIso = now.toISOString();
  const log = (action: string, detail: string | null) =>
    db.prepare("INSERT INTO admin_log(id, admin, business, action, detail, created) VALUES(?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), user.email, businessId, action, detail, nowIso);

  switch (body.action) {
    case "google_sync_test": {
      // Pushes the current stamps to every Google Wallet pass saved for the business and returns Google's answer.
      const config = walletConfig(env);
      if (!config) return json({ ok: true, ready: false, saved: 0, results: [] });
      // Passes Google has but our flag lost (an update before the customer tapped Save): mark them again.
      const unflagged = await db
        .prepare("SELECT id FROM customers WHERE business = ? AND google_wallet IS NULL AND archived IS NULL ORDER BY created DESC LIMIT 20")
        .bind(businessId)
        .all<{ id: string }>();
      for (const { id } of unflagged.results) {
        if (await objectSaved(config, id)) await db.prepare("UPDATE customers SET google_wallet = ? WHERE id = ?").bind(nowIso, id).run();
      }
      const rows = await db
        .prepare("SELECT id FROM customers WHERE business = ? AND google_wallet IS NOT NULL AND archived IS NULL ORDER BY created DESC LIMIT 10")
        .bind(businessId)
        .all<{ id: string }>();
      const origin = new URL(request.url).origin;
      const results = [];
      for (const { id } of rows.results) {
        const c = await customerForPass(db, id);
        if (!c) continue;
        const full = await passLook(db, { id: c.business, name: c.business_name, reward: c.reward, color: c.color }, origin, { stamps: c.stamps, target: c.target }).catch(() => undefined);
        const look = full ? (({ notice: _n, ...rest }) => rest)(full) : undefined;
        const detail: { status?: number; text?: string } = {};
        const result = await updateLoyaltyObject(config, { customerId: c.id, businessId: c.business, stamps: c.stamps, target: c.target, scanCode: c.scan_code, rewards: c.rewards, ...(await passProgram(db, c.id)), look: look as typeof full }, null, detail);
        results.push({ name: c.name, stamps: `${c.stamps}/${c.target}`, result, status: detail.status ?? 0, text: detail.text ?? "" });
      }
      return json({ ok: true, ready: true, saved: rows.results.length, results });
    }
    case "google_debug": {
      const config = walletConfig(env);
      if (!config) return json({ ok: true, ready: false });
      const rows = await db
        .prepare("SELECT id FROM customers WHERE business = ? AND archived IS NULL ORDER BY created DESC LIMIT 5")
        .bind(businessId)
        .all<{ id: string }>();
      return json({ ok: true, ready: true, ...(await debugObjects(config, businessId, rows.results.map((r) => r.id))) });
    }
    case "apple_push_test": {
      const rows = await db
        .prepare("SELECT r.push_token FROM apple_registrations r JOIN customers c ON c.id = r.serial WHERE c.business = ? LIMIT 20")
        .bind(businessId)
        .all<{ push_token: string }>();
      const results = applePushReady() ? await pushTokens(db, rows.results.map((r) => r.push_token)) : [];
      return json({ ok: true, ready: applePushReady(), devices: rows.results.length, results });
    }
    case "polar_sync": {
      // Reads this business's subscription from Polar and stores it: for a payment whose webhook never arrived
      // (e.g. paid on staging, then the business moved here).
      if (!polarConfigured(env)) return fail("billing_off", 503, "Billing is not set up");
      let row;
      try {
        row = await findSubscription(env, businessId);
      } catch (e) {
        return fail("polar_error", 502, String((e as Error).message).slice(0, 80));
      }
      if (!row) return json({ ok: true, found: false });
      await db.batch([storeSubscription(db, row, row.changedAt), log("polar_sync", `${row.status} ${row.externalSubscription}`)]);
      const now = await db.prepare("SELECT status FROM subscriptions WHERE business = ?").bind(businessId).first<{ status: string }>();
      return json({ ok: true, found: true, status: row.status, stored: now?.status ?? null });
    }
    case "polar_link": {
      // Attaches an existing Polar subscription (by its id, from the Polar dashboard) to this business: for a
      // subscription paid for the same business on another site. Later webhooks follow this link.
      if (!polarConfigured(env)) return fail("billing_off", 503, "Billing is not set up");
      const subId = str(body.subscription, 64);
      if (!subId || !/^[0-9a-f-]{36}$/i.test(subId)) return fail("bad_request", 400, "A Polar subscription id is required");
      const taken = await db.prepare("SELECT business FROM subscriptions WHERE external_subscription = ? AND business != ?").bind(subId, businessId).first<{ business: string }>();
      if (taken) return fail("subscription_taken", 409, "This subscription belongs to another business here");
      let row;
      try {
        row = await getSubscription(env, subId);
      } catch (e) {
        return fail("polar_error", 502, String((e as Error).message).slice(0, 80));
      }
      if (!row) return fail("not_found", 404, "No such subscription in Polar");
      row.business = businessId;
      await db.batch([
        // Linking by hand overrides what is stored for this business.
        db.prepare("DELETE FROM subscriptions WHERE business = ?").bind(businessId),
        storeSubscription(db, row, row.changedAt),
        log("polar_link", `${row.externalSubscription} ${row.status}`),
      ]);
      return json({ ok: true, status: row.status, periodEnd: row.currentPeriodEnd });
    }
    case "polar_unlink": {
      // Forgets a subscription that is no longer live (e.g. canceled before it was ever paid), so the owner's
      // billing page does not show "canceled" and a new checkout starts clean. A live one is never removed here.
      const sub = await db.prepare("SELECT status, external_subscription FROM subscriptions WHERE business = ?").bind(businessId).first<{ status: string; external_subscription: string | null }>();
      if (!sub) return json({ ok: true, removed: false });
      if (["active", "trialing", "past_due"].includes(sub.status)) return fail("subscription_live", 409, "The subscription is live; cancel it in Polar first");
      await db.batch([
        db.prepare("DELETE FROM subscriptions WHERE business = ?").bind(businessId),
        log("polar_unlink", `${sub.external_subscription ?? "—"} ${sub.status}`),
      ]);
      return json({ ok: true, removed: true });
    }
    case "tz_charge": {
      // A manual charge of the saved Tranzila card: any amount (up to 5,000 ₪), with a note for the invoice.
      if (!tranzilaConfigured(env)) return fail("billing_off", 503, "Tranzila is not set up");
      const amount = Math.round(Number(body.amount) * 100) / 100;
      const note = str(body.note, 120) ?? "";
      if (!(amount >= 1 && amount <= 5000) || !note) return fail("bad_details", 400, "Amount 1-5000 and a note are required");
      if (!(await allow(db, `tz-charge:${businessId}`, 5, 3600))) return fail("rate_limited", 429, "Too many charges, try again later");
      const r = await manualCharge(db, env, businessId, amount, note, user.email, nowIso);
      await log("tz_charge", `${amount} ₪ · ${note} · ${r.ok ? "paid" : "failed"}`).run();
      return r.ok ? json({ ok: true, txn: r.txnId }) : fail("charge_failed", 402, r.error);
    }
    case "tz_cancel": {
      // Ends a Tranzila subscription like the owner's cancel (or takes it back), from the admin page.
      const r = await cancelSubscription(db, businessId, now, body.undo === true);
      if (!r) return fail("not_found", 404, "No Tranzila subscription");
      await log("tz_cancel", body.undo === true ? "undo" : `ends ${r.endsAt?.slice(0, 10)}`).run();
      return json({ ok: true, endsAt: r.endsAt });
    }
    case "owner_link": {
      // A business Perkly built for a client: a personal, single-use link (14 days) that opens an account for the
      // client and makes them the owner. A new link cancels the earlier unused ones.
      const token = randomToken(24);
      const expires = new Date(now.getTime() + 14 * 86_400_000).toISOString();
      await db.batch([
        db.prepare("UPDATE invites SET revoked = ? WHERE business = ? AND role = 'owner' AND used IS NULL AND revoked IS NULL").bind(nowIso, businessId),
        db.prepare("INSERT INTO invites(id, business, role, label, created_by, created, expires, branch, email) VALUES(?, ?, 'owner', ?, ?, ?, ?, NULL, NULL)")
          .bind(await sha256(token), businessId, "owner", user.id, nowIso, expires),
        log("owner_link", `until ${expires.slice(0, 10)}`),
      ]);
      return json({ ok: true, url: `${new URL(request.url).origin}/invite/${token}`, expires });
    }
    case "owner_invite": {
      // Handing a business Perkly built to its owner: an invite that works only for this email (14 days), sent by
      // email when mail is connected. The owner opens it, sets a password, and the business becomes theirs.
      const email = normalizeEmail(body.email);
      if (!email) return fail("bad_details", 400, "Invalid email");
      if (!(await allow(db, `admin-invite:${user.id}`, 60, 86_400))) return fail("rate_limited", 429);
      const token = randomToken(24);
      const expires = new Date(now.getTime() + 14 * 86_400_000).toISOString();
      await db.batch([
        db.prepare("UPDATE invites SET revoked = ? WHERE business = ? AND role = 'owner' AND used IS NULL AND revoked IS NULL").bind(nowIso, businessId),
        db.prepare("INSERT INTO invites(id, business, role, label, created_by, created, expires, branch, email) VALUES(?, ?, 'owner', ?, ?, ?, ?, NULL, ?)")
          .bind(await sha256(token), businessId, "owner", user.id, nowIso, expires, email),
        log("owner_invite", `${email} until ${expires.slice(0, 10)}`),
      ]);
      const url = `${new URL(request.url).origin}/invite/${token}`;
      // A travel agency: Perkly Travel's words, and where it signs in from now on.
      if (business.program === "travel") {
        const origin = new URL(request.url).origin;
        const emailed = mailReady(env) && (await sendMail(env, simpleMail(
          email,
          `Perkly Travel: בחירת סיסמה ל${business.name}`,
          [`הממשק של ${business.name} ב־Perkly Travel מוכן: נסיעות, נוסעים, כרטיסים בארנק, תזכורות והודעות.`, "לוחצים על הכפתור ובוחרים סיסמה. הקישור אישי, לשימוש אחד, ותקף 14 יום.",
            `מעכשיו נכנסים בכתובת ${origin}/travel/login עם האימייל הזה והסיסמה שבחרתם.`],
          [`${business.name}'s Perkly Travel is ready. Tap the button and choose a password (personal link, one use, 14 days).`, `Then sign in at ${origin}/travel/login with this email.`],
          { text: "בחירת סיסמה", href: url },
        )));
        return json({ ok: true, url, expires, emailed });
      }
      // Classes and workshops: Perkly Workshops' words, and where it signs in from now on.
      if (business.program === "workshops") {
        const origin = new URL(request.url).origin;
        const emailed = mailReady(env) && (await sendMail(env, simpleMail(
          email,
          `Perkly Workshops: בחירת סיסמה ל${business.name}`,
          [`הממשק של ${business.name} ב־Perkly Workshops מוכן: קבוצות, משתתפים, נוכחות, תשלומים, תזכורות והודעות.`, "לוחצים על הכפתור ובוחרים סיסמה. הקישור אישי, לשימוש אחד, ותקף 14 יום.",
            `מעכשיו נכנסים בכתובת ${origin}/workshops/login עם האימייל הזה והסיסמה שבחרתם.`],
          [`${business.name}'s Perkly Workshops is ready. Tap the button and choose a password (personal link, one use, 14 days).`, `Then sign in at ${origin}/workshops/login with this email.`],
          { text: "בחירת סיסמה", href: url },
        )));
        return json({ ok: true, url, expires, emailed });
      }
      // An event organizer: Evently's words, and where it signs in from now on.
      if (business.program === "evently") {
        const origin = new URL(request.url).origin;
        const emailed = mailReady(env) && (await sendMail(env, simpleMail(
          email,
          `Evently: בחירת סיסמה ל${business.name}`,
          [`הממשק של ${business.name} ב־Evently מוכן: אירועים, מפת אולם ומקומות, דף מכירה, הזמנות, כרטיסים בארנק וסריקה בכניסה.`, "לוחצים על הכפתור ובוחרים סיסמה. הקישור אישי, לשימוש אחד, ותקף 14 יום.",
            `מעכשיו נכנסים בכתובת ${origin}/evently/login עם האימייל הזה והסיסמה שבחרתם.`],
          [`${business.name}'s Evently is ready. Tap the button and choose a password (personal link, one use, 14 days).`, `Then sign in at ${origin}/evently/login with this email.`],
          { text: "בחירת סיסמה", href: url },
        )));
        return json({ ok: true, url, expires, emailed });
      }
      // Perkly Clinic and Perkly Vet: their words, and where they sign in from now on.
      if (business.suite === "clinic" || business.suite === "vet") {
        const origin = new URL(request.url).origin;
        const product = business.suite === "vet" ? "Perkly Vet" : "Perkly Clinic";
        const what = business.suite === "vet"
          ? "תיק החיות עם החיסונים והטיפולים, תזכורות לפני המועד ואחריו, זימון תורים אונליין וכרטיס בארנק לכל לקוח"
          : "יומן התורים, זימון תורים אונליין, כרטיס בארנק לכל מטופל עם תזכורות, ובקשת ביקורת אחרי ביקור";
        const emailed = mailReady(env) && (await sendMail(env, simpleMail(
          email,
          `${product}: בחירת סיסמה ל${business.name}`,
          [`הממשק של ${business.name} ב־${product} מוכן: ${what}.`, "לוחצים על הכפתור ובוחרים סיסמה. הקישור אישי, לשימוש אחד, ותקף 14 יום.",
            `מעכשיו נכנסים בכתובת ${origin}/${business.suite}/login עם האימייל הזה והסיסמה שבחרתם.`],
          [`${business.name}'s ${product} is ready. Tap the button and choose a password (personal link, one use, 14 days).`, `Then sign in at ${origin}/${business.suite}/login with this email.`],
          { text: "בחירת סיסמה", href: url },
        )));
        return json({ ok: true, url, expires, emailed });
      }
      // A library: My Library's words, and how it signs in from now on (its email, or its library code).
      if (business.program === "library") {
        const origin = new URL(request.url).origin;
        const emailed = mailReady(env) && (await sendMail(env, simpleMail(
          email,
          `הספרייה שלי: בחירת סיסמה ל${business.name}`,
          [`הממשק "הספרייה שלי" של ${business.name} מוכן.`, "לוחצים על הכפתור ובוחרים סיסמה. הקישור אישי, לשימוש אחד, ותקף 14 יום.",
            `מעכשיו נכנסים בכתובת ${origin}/library/login עם האימייל הזה${business.lib_code ? ` או עם קוד הספרייה ${business.lib_code}` : ""}, והסיסמה שבחרתם.`],
          [`${business.name}'s My Library is ready. Tap the button and choose a password (personal link, one use, 14 days).`,
            `Then sign in at ${origin}/library/login with this email${business.lib_code ? ` or the library code ${business.lib_code}` : ""} and your password.`],
          { text: "בחירת סיסמה", href: url },
        )));
        return json({ ok: true, url, expires, emailed });
      }
      const emailed = mailReady(env) && (await sendMail(env, simpleMail(
        email,
        `${business.name} ב-Perkly: הכרטיס שלכם מוכן`,
        [`בנינו לכם את כרטיס הנאמנות הדיגיטלי של ${business.name}.`, "לוחצים על הכפתור, בוחרים סיסמה, ונכנסים ללוח של העסק.", "הקישור אישי, לשימוש אחד, ותקף 14 יום."],
        [`We built the ${business.name} digital loyalty card for you.`, "Tap the button, choose a password, and open your business dashboard.", "The link is personal, works once, and is valid for 14 days."],
        { text: "כניסה ובחירת סיסמה", href: url },
      )));
      return json({ ok: true, url, expires, emailed });
    }
    case "staff_invite": {
      // A worker added by Perkly: an invite for their email (7 days), sent by email. They choose a password and
      // give a phone and date of birth for signing in at the counter.
      if (business.archived) return fail("archived", 409);
      const email = normalizeEmail(body.email);
      const name = str(body.name, 60);
      if (!email || !name) return fail("bad_details", 400, "Name and email are required");
      if (!(await allow(db, `admin-invite:${user.id}`, 60, 86_400))) return fail("rate_limited", 429);
      const branches = (await db.prepare("SELECT id FROM branches WHERE business = ? AND archived IS NULL").bind(businessId).all<{ id: string }>()).results;
      let branch: string | null = branches.length === 1 ? branches[0].id : null;
      if (branches.length > 1) {
        if (typeof body.branch !== "string" || !branches.some((b) => b.id === body.branch)) return fail("branch_required", 400, "Choose a branch");
        branch = body.branch;
      }
      const token = randomToken(24);
      const expires = new Date(now.getTime() + 7 * 86_400_000).toISOString();
      await db.batch([
        db.prepare("INSERT INTO invites(id, business, role, label, created_by, created, expires, branch, email) VALUES(?, ?, 'staff', ?, ?, ?, ?, ?, ?)")
          .bind(await sha256(token), businessId, name, user.id, nowIso, expires, branch, email),
        log("staff_invite", email),
      ]);
      const url = `${new URL(request.url).origin}/invite/${token}`;
      const emailed = mailReady(env) && (await sendMail(env, simpleMail(
        email,
        `הוזמנת לעמדת העובד של ${business.name}`,
        [`שלום ${name}, הוזמנת לעבוד עם כרטיס הנאמנות של ${business.name} ב-Perkly.`, "לוחצים על הכפתור, בוחרים סיסמה, ומקבלים את עמדת העובד: סריקת לקוחות, חותמות ומימוש הטבות.", "הקישור אישי ותקף 7 ימים."],
        [`Hi ${name}, you're invited to the ${business.name} loyalty card on Perkly.`, "Tap the button, choose a password, and get the staff station: scan customers, give stamps and redeem rewards.", "The link is personal and valid for 7 days."],
        { text: "הצטרפות לעמדת העובד", href: url },
      )));
      return json({ ok: true, url, expires, emailed });
    }
    case "pos_key_create": {
      // A cashier key for this business (optionally for one branch). Shown once; only its hash is kept.
      const label = str(body.label, 60) || "קופה";
      const branch = str(body.branch, 64);
      if (branch && !(await db.prepare("SELECT 1 FROM branches WHERE id = ? AND business = ? AND archived IS NULL").bind(branch, businessId).first())) {
        return fail("branch_invalid", 400, "Unknown branch");
      }
      const count = await db.prepare("SELECT COUNT(*) AS n FROM pos_keys WHERE business = ? AND revoked IS NULL").bind(businessId).first<{ n: number }>();
      if ((count?.n ?? 0) >= 20) return fail("too_many", 400, "Up to 20 active keys");
      const key = "pk_" + randomToken(32);
      const id = crypto.randomUUID();
      await db.batch([
        db.prepare("INSERT INTO pos_keys(id, business, key_hash, label, branch, created, created_by) VALUES(?, ?, ?, ?, ?, ?, ?)")
          .bind(id, businessId, await sha256(key), label, branch || null, nowIso, user.id),
        // The first cashier key: from now on cards change through the cashier (Perkly can turn this off).
        ...((count?.n ?? 0) === 0 ? [db.prepare("UPDATE businesses SET pos_only = 1 WHERE id = ?").bind(businessId)] : []),
        log("pos_key_create", label),
      ]);
      return json({ ok: true, id, key, label });
    }
    case "pos_key_revoke": {
      const id = str(body.key, 64);
      const r = await db.prepare("UPDATE pos_keys SET revoked = ? WHERE id = ? AND business = ? AND revoked IS NULL").bind(nowIso, id, businessId).run();
      if (!r.meta.changes) return fail("not_found", 404, "Key not found");
      await log("pos_key_revoke", id).run();
      return json({ ok: true });
    }
    case "pos_only": {
      const on = body.on === true ? 1 : 0;
      await db.batch([db.prepare("UPDATE businesses SET pos_only = ? WHERE id = ?").bind(on, businessId), log("pos_only", on ? "on" : "off")]);
      return json({ ok: true, on: !!on });
    }
    case "booking_on": {
      // Online booking for this business (off by default). Off hides every booking screen and the booking link;
      // the appointments, people and settings stay, so switching it on again brings everything back.
      const on = body.on === true ? 1 : 0;
      if (on) await ensureBookingSetup(db, business);
      await db.batch([db.prepare("UPDATE businesses SET booking_on = ? WHERE id = ?").bind(on, businessId), log("booking_on", on ? "on" : "off")]);
      await db.prepare("UPDATE businesses SET card_updated = ? WHERE id = ?").bind(nowIso, businessId).run();
      await pushAppleBusinessNow(db, businessId);
      const key = await db.prepare("SELECT booking_key FROM businesses WHERE id = ?").bind(businessId).first<{ booking_key: string | null }>();
      return json({ ok: true, on: !!on, key: key?.booking_key ?? null });
    }
    case "wa_on": {
      // WhatsApp reminders for this business's clients (off by default). Off: nothing new is queued and what's waiting
      // is dropped; the clients' own opt-outs stay.
      const on = body.on === true ? 1 : 0;
      await db.batch([
        db.prepare("UPDATE businesses SET wa_on = ? WHERE id = ?").bind(on || null, businessId),
        ...(on ? [] : [db.prepare("UPDATE wa_outbox SET status = 'cancelled' WHERE business = ? AND status = 'queued'").bind(businessId)]),
        log("wa_on", on ? "on" : "off"),
      ]);
      return json({ ok: true, on: !!on });
    }
    case "wa_test": {
      // Sends one sample reminder now to a number the admin types (to check the token and the approved templates).
      const cfg = waConfig(env);
      if (!cfg) return json({ ok: true, ready: false });
      if (!(await allow(db, `wa_test:${user.id}`, 10, 3600))) return fail("rate_limited", 429, "Too many tests");
      const phone = normalizePhone(body.phone);
      if (!phone) return fail("bad_phone", 400, "Invalid phone");
      const lang = body.lang === "ar" || body.lang === "en" ? body.lang : "he";
      const vet = body.template === "vet";
      const params = vet
        ? [business.name, lang === "he" ? "חיסון כלבת" : lang === "ar" ? "تطعيم داء الكلب" : "Rabies vaccine", lang === "en" ? "Rex" : lang === "ar" ? "ركس" : "רקס", "1.1.2027", "https://perkly.shop/p/test"]
        : [business.name, lang === "he" ? "יום ה׳, 1.1 · 10:00" : lang === "ar" ? "الخميس 1.1 · 10:00" : "Thu 1 Jan · 10:00"];
      const r = await sendTemplate(cfg, phone, vet ? WA_TEMPLATES.vet : WA_TEMPLATES.appt, lang, params);
      await log("wa_test", r.ok ? "sent" : r.error).run();
      return json({ ok: true, ready: true, sent: r.ok, error: r.ok ? null : r.error });
    }
    case "vet_on": {
      // The vet's pet file for this business (off by default). Off hides it everywhere; the animals stay saved.
      const on = body.on === true ? 1 : 0;
      await db.batch([
        db.prepare("UPDATE businesses SET vet_on = ?, card_updated = ? WHERE id = ?").bind(on, nowIso, businessId),
        log("vet_on", on ? "on" : "off"),
      ]);
      await pushAppleBusinessNow(db, businessId);
      return json({ ok: true, on: !!on });
    }
    case "owner_designs": {
      // Whether this business's owner edits their own card design (on by default; Perkly can switch it off).
      const on = body.on === true ? 1 : 0;
      await db.batch([
        db.prepare("UPDATE businesses SET owner_designs = ? WHERE id = ?").bind(on, businessId),
        log("owner_designs", on ? "on" : "off"),
      ]);
      return json({ ok: true, on: !!on });
    }
    case "kit_sent": {
      // Yearly plan: marks the included counter kit as shipped. Only for a business that is owed one.
      const r = await db.prepare("UPDATE businesses SET kit_sent = ? WHERE id = ? AND kit_due IS NOT NULL AND kit_sent IS NULL").bind(nowIso, businessId).run();
      if (r.meta.changes !== 1) return fail("no_kit", 400, "No kit is owed");
      await db.batch([log("kit_sent", null)]);
      return json({ ok: true });
    }
    case "lib_contract": {
      // A library's contract (it pays outside the site): its last day, and whether access continues or freezes after it.
      const program = await db.prepare("SELECT program FROM businesses WHERE id = ?").bind(businessId).first<{ program: string }>();
      if (program?.program !== "library") return fail("wrong_program", 409, "Only for a library");
      const until = body.until === null || body.until === "" ? null : typeof body.until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.until) && !Number.isNaN(Date.parse(body.until)) ? body.until : undefined;
      if (until === undefined) return fail("bad_details", 400, "Invalid date");
      const after = body.after === "continue" ? "continue" : "freeze";
      await db.batch([
        db.prepare("UPDATE businesses SET lib_until = ?, lib_after = ?, lib_alerted = CASE WHEN lib_until IS ? THEN lib_alerted ELSE NULL END WHERE id = ?")
          .bind(until, after, until, businessId),
        log("lib_contract", `${until ?? "no date"} · after: ${after}`),
      ]);
      return json({ ok: true, until, after });
    }
    case "lib_code": {
      // The library's code for signing in (for example its postal code). Empty clears it.
      if (business.program !== "library") return fail("wrong_program", 409, "Only for a library");
      const code = body.code === "" || body.code === null ? null : cleanLibraryCode(body.code) || undefined;
      if (code === undefined) return fail("bad_details", 400, "Invalid code");
      if (code) {
        const taken = await db.prepare("SELECT id FROM businesses WHERE lib_code = ? AND id != ?").bind(code, businessId).first();
        if (taken) return fail("lib_code_taken", 409, "Another library has this code");
      }
      await db.batch([db.prepare("UPDATE businesses SET lib_code = ? WHERE id = ?").bind(code, businessId), log("lib_code", code ?? "cleared")]);
      return json({ ok: true, code });
    }
    case "lib_freeze": {
      // Freezes a library now (or opens it again). Its readers keep their cards; nothing new goes out.
      const program = await db.prepare("SELECT program FROM businesses WHERE id = ?").bind(businessId).first<{ program: string }>();
      if (program?.program !== "library") return fail("wrong_program", 409, "Only for a library");
      const on = body.on === true;
      await db.batch([
        db.prepare("UPDATE businesses SET lib_frozen = ? WHERE id = ?").bind(on ? nowIso : null, businessId),
        log("lib_freeze", on ? "frozen" : "open"),
      ]);
      return json({ ok: true, frozen: on });
    }
    case "suspend": {
      const reason = str(body.reason, 200);
      if (!reason) return fail("reason_required", 400, "A reason is required");
      await db.batch([
        // Keeps the original "suspended since" time if it is already suspended; the reason is updated.
        db.prepare("UPDATE businesses SET suspended = COALESCE(suspended, ?), suspend_reason = ? WHERE id = ?").bind(nowIso, reason, businessId),
        log("suspend", reason),
      ]);
      return json({ ok: true });
    }
    case "unsuspend": {
      await db.batch([
        db.prepare("UPDATE businesses SET suspended = NULL, suspend_reason = NULL WHERE id = ?").bind(businessId),
        log("unsuspend", null),
      ]);
      return json({ ok: true });
    }
    case "grant_comp": {
      // Free access without an end date (until the admin cancels it).
      if (body.forever === true) {
        await db.batch([
          db.prepare("UPDATE businesses SET comp_until = ? WHERE id = ?").bind(FOREVER, businessId),
          log("grant_comp", "no end date"),
        ]);
        return json({ ok: true, until: FOREVER });
      }
      const days = Number(body.days);
      if (!Number.isInteger(days) || days < 1 || days > MAX_COMP_DAYS) return fail("bad_details", 400, "Days must be 1–366");
      // Extends from the current grant if it is still running, otherwise from now. One statement,
      // so two grants at the same time both count. The result keeps the toISOString format.
      const [updated] = await db.batch([
        db.prepare(
          `UPDATE businesses SET comp_until = strftime('%Y-%m-%dT%H:%M:%fZ', MAX(COALESCE(comp_until, ?1), ?1), '+' || ?2 || ' days')
           WHERE id = ?3 RETURNING comp_until`,
        ).bind(nowIso, days, businessId),
        log("grant_comp", `${days} days`),
      ]);
      const until = (updated.results?.[0] as { comp_until?: string } | undefined)?.comp_until ?? null;
      return json({ ok: true, until });
    }
    case "clear_comp": {
      await db.batch([
        db.prepare("UPDATE businesses SET comp_until = NULL WHERE id = ?").bind(businessId),
        log("clear_comp", null),
      ]);
      return json({ ok: true });
    }
    case "update_business": {
      const name = str(body.name, 80);
      const reward = str(body.reward, 160);
      const target = Number(body.target);
      const kind = await db.prepare("SELECT program FROM businesses WHERE id = ?").bind(businessId).first<{ program: string }>();
      const most = kind?.program === "average" ? AVG_TARGET_MAX : 30;
      if (!name || !reward || !Number.isInteger(target) || target < 2 || target > most) return fail("bad_details", 400, "Invalid details");
      // Same rule as the owner's settings: a new target applies to new cards and to existing cards from their next round.
      await db.batch([
        db.prepare("UPDATE businesses SET name = ?, reward = ?, target = ? WHERE id = ?").bind(name, reward, target, businessId),
        log("update_business", `name="${name}", target=${target}`),
      ]);
      return json({ ok: true });
    }
    case "transfer_owner": {
      const email = normalizeEmail(body.email);
      if (!email) return fail("bad_details", 400, "Invalid email");
      const next = await db.prepare("SELECT id, email, blocked FROM users WHERE email = ?").bind(email).first<{ id: string; email: string; blocked: string | null }>();
      if (!next) return fail("user_not_found", 404, "No account with this email. They must sign up first.");
      if (next.blocked) return fail("user_blocked", 409, "This user is blocked");
      if (next.id === business.owner) return fail("already_owner", 409, "Already the owner");
      await db.batch([
        // Perkly (the admin handing the business over) leaves the team; it still manages the business as an admin.
        db.prepare("UPDATE memberships SET revoked = ? WHERE business = ? AND user = ? AND user != ? AND revoked IS NULL").bind(nowIso, businessId, user.id, next.id),
        // Any other previous owner stays on the team as staff; the new owner can remove them.
        db.prepare("UPDATE memberships SET role = 'staff' WHERE business = ? AND role = 'owner' AND user != ? AND user != ?").bind(businessId, next.id, user.id),
        db.prepare("INSERT OR IGNORE INTO memberships(id, business, user, role, created) VALUES(?, ?, ?, 'owner', ?)")
          .bind(crypto.randomUUID(), businessId, next.id, nowIso),
        db.prepare("UPDATE memberships SET role = 'owner', revoked = NULL, branch = NULL WHERE business = ? AND user = ?").bind(businessId, next.id),
        db.prepare("UPDATE businesses SET owner = ? WHERE id = ?").bind(next.id, businessId),
        log("transfer_owner", `to ${next.email}`),
      ]);
      return json({ ok: true });
    }
    case "archive": {
      const reason = str(body.reason, 200);
      if (!reason) return fail("reason_required", 400, "A reason is required");
      // Closing a business also stops its subscription from renewing (it ends with the paid period),
      // so the owner is not charged again for a business that is closed.
      const sub = await db
        .prepare("SELECT external_subscription, status FROM subscriptions WHERE business = ?")
        .bind(businessId)
        .first<{ external_subscription: string | null; status: string }>();
      const live = !!sub?.external_subscription && ["active", "trialing", "past_due"].includes(sub.status);
      const stopped = live ? await cancelAtPeriodEnd(env, sub!.external_subscription!) : null;
      await db.batch([
        db.prepare("UPDATE businesses SET archived = COALESCE(archived, ?) WHERE id = ?").bind(nowIso, businessId),
        log("archive", `${reason}${live ? (stopped ? " · subscription set to end" : " · SUBSCRIPTION NOT STOPPED") : ""}`),
      ]);
      // billing: "stopped" | "not_stopped" | "none"; the admin page warns when the subscription could not be stopped.
      return json({ ok: true, billing: live ? (stopped ? "stopped" : "not_stopped") : "none" });
    }
    case "reset_data": {
      // Starts a business over without customers: deletes for good every customer, stamp, reward, wallet registration and
      // special-day message of the business. The design, logo, team, subscription and join link stay.
      // Platform admins only (owners cannot: removed customers count toward the free limit, and this would reset it).
      // Two confirmations: the business name, and the admin's own password (5 tries an hour).
      if (str(body.confirm, 80) !== business.name) return fail("confirm_mismatch", 400, "Type the business name to confirm");
      if (!(await allow(db, `reset-data:${user.id}`, 5, 3600))) return fail("rate_limited", 429, "Too many attempts");
      const me = await db.prepare("SELECT pass_hash FROM users WHERE id = ?").bind(user.id).first<{ pass_hash: string }>();
      const password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
      if (!me || !(await verifyPassword(password, me.pass_hash))) return fail("bad_login", 401, "Wrong password");
      const before = await db
        .prepare("SELECT (SELECT COUNT(*) FROM customers WHERE business = ?1) AS customers, (SELECT COUNT(*) FROM events WHERE business = ?1) AS events")
        .bind(businessId)
        .first<{ customers: number; events: number }>();
      // One batch (a transaction), children before customers because of the foreign keys.
      await db.batch([
        db.prepare("DELETE FROM apple_registrations WHERE serial IN (SELECT id FROM customers WHERE business = ?)").bind(businessId),
        db.prepare("DELETE FROM wallet_outbox WHERE business = ?").bind(businessId),
        db.prepare("DELETE FROM rewards WHERE business = ?").bind(businessId),
        db.prepare("DELETE FROM events WHERE business = ?").bind(businessId),
        db.prepare("DELETE FROM special_days WHERE business = ?").bind(businessId),
        db.prepare("DELETE FROM member_photos WHERE business = ?").bind(businessId),
        db.prepare("DELETE FROM entry_members WHERE business = ?").bind(businessId),
        db.prepare("DELETE FROM customers WHERE business = ?").bind(businessId),
        log("reset_data", `${before?.customers ?? 0} customers, ${before?.events ?? 0} stamp/reward events deleted`),
      ]);
      return json({ ok: true, deleted: before });
    }
    case "delete_business": {
      // Deletes a closed business for good: customers, history, design, pictures, team, branches, keys and its
      // (no longer live) subscription. Only after it was closed (archived), never with a live subscription,
      // and with the business name and the admin's own password (5 tries an hour). The admin log keeps the record.
      if (!business.archived) return fail("not_archived", 409, "Close the business first");
      if (str(body.confirm, 80) !== business.name) return fail("confirm_mismatch", 400, "Type the business name to confirm");
      if (!(await allow(db, `delete-business:${user.id}`, 5, 3600))) return fail("rate_limited", 429, "Too many attempts");
      const me = await db.prepare("SELECT pass_hash FROM users WHERE id = ?").bind(user.id).first<{ pass_hash: string }>();
      const password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
      if (!me || !(await verifyPassword(password, me.pass_hash))) return fail("bad_login", 401, "Wrong password");
      const sub = await db.prepare("SELECT status FROM subscriptions WHERE business = ?").bind(businessId).first<{ status: string }>();
      if (sub && ["active", "trialing", "past_due"].includes(sub.status)) return fail("subscription_live", 409, "The subscription is live; cancel it in Polar first");
      const id = businessId;
      // One batch (a transaction), children before parents because of the foreign keys.
      await db.batch([
        db.prepare("DELETE FROM apple_registrations WHERE serial IN (SELECT id FROM customers WHERE business = ?)").bind(id),
        db.prepare("DELETE FROM wallet_outbox WHERE business = ?").bind(id),
        db.prepare("DELETE FROM rewards WHERE business = ?").bind(id),
        db.prepare("DELETE FROM events WHERE business = ?").bind(id),
        db.prepare("DELETE FROM special_days WHERE business = ?").bind(id),
        db.prepare("DELETE FROM customers WHERE business = ?").bind(id),
        db.prepare("DELETE FROM pos_keys WHERE business = ?").bind(id),
        db.prepare("DELETE FROM invites WHERE business = ?").bind(id),
        db.prepare("DELETE FROM memberships WHERE business = ?").bind(id),
        db.prepare("DELETE FROM branches WHERE business = ?").bind(id),
        db.prepare("DELETE FROM card_designs WHERE business = ?").bind(id),
        db.prepare("DELETE FROM apple_images WHERE source IN (SELECT id FROM assets WHERE business = ?)").bind(id),
        db.prepare("DELETE FROM assets WHERE business = ?").bind(id),
        db.prepare("DELETE FROM subscriptions WHERE business = ?").bind(id),
        db.prepare("DELETE FROM businesses WHERE id = ?").bind(id),
        log("delete_business", `${business.name} deleted for good`),
      ]);
      return json({ ok: true });
    }
    case "restore": {
      await db.batch([
        db.prepare("UPDATE businesses SET archived = NULL WHERE id = ?").bind(businessId),
        log("restore", null),
      ]);
      return json({ ok: true });
    }
    default:
      return fail("bad_request", 400, "Unknown action");
  }
}
