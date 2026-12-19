// Perkly Clinic and Perkly Vet on the server: the reminders after a vaccine or treatment's date passed, and the review
// request after a visit. Both run in the 2-minute job and go out as a notification on the client's wallet card (Apple:
// the pass's reminder field; Google: a message), like the other reminders.

import { cardLang, textsFor } from "../design";
import { israelDate } from "../library.ts";
import { parseSent } from "../vet.ts";
import { recallStageNow, recallText, recallWindow, reviewDue, reviewText, REVIEW_EVERY_DAYS, REVIEW_WINDOW_H } from "../clinic.ts";
import { liveDesign } from "./designs";
import { notifyAppleCustomers } from "./open-hours";

const PER_RUN = 300;

type Titles = Map<string, { title: string; lang: string }>;

async function titleOf(db: D1Database, cache: Titles, b: { id: string; name: string; reward: string; color: string }) {
  let t = cache.get(b.id);
  if (!t) {
    const design = await liveDesign(db, b);
    const lang = cardLang(design);
    t = { title: textsFor(design, lang).title || b.name, lang };
    cache.set(b.id, t);
  }
  return t;
}

/** The reminder field on the card, with a Google Wallet message when the client has one. */
async function toCard(db: D1Database, customer: string, business: string, google: string | null, msg: string, key: string, nowIso: string) {
  await db.prepare("UPDATE customers SET appt_msg = ?, appt_updated = ? WHERE id = ?").bind(msg, nowIso, customer).run();
  if (google) {
    await db
      .prepare("INSERT OR IGNORE INTO wallet_outbox(id, business, customer, kind, not_before, created) VALUES(?, ?, ?, 'appt', ?, ?)")
      .bind(key, business, customer, nowIso, nowIso)
      .run();
  }
}

type RecallRow = { id: string; customer: string; business: string; next: string; sent: string | null; name: string; pet: string; google_wallet: string | null; b_name: string; reward: string; color: string };

/**
 * A vaccine or treatment whose date passed without being given: a reminder a week after and three weeks after (where
 * the business turned this on). Not while the animal has an appointment coming, and never when the date moved.
 */
export async function sendVetRecalls(db: D1Database, nowIso: string): Promise<number> {
  const now = new Date(nowIso);
  const { from, to } = recallWindow(israelDate(now));
  const { results } = await db
    .prepare(
      `SELECT c.id, p.customer, c.business, c.next, c.sent, c.name, p.name AS pet, u.google_wallet, b.name AS b_name, b.reward, b.color
       FROM pet_care c JOIN pets p ON p.id = c.pet JOIN customers u ON u.id = p.customer JOIN businesses b ON b.id = c.business
       WHERE c.archived IS NULL AND p.archived IS NULL AND u.archived IS NULL AND c.next >= ?1 AND c.next <= ?2
         AND (p.appt_at IS NULL OR p.appt_at < ?3)
         AND b.vet_on = 1 AND b.recall_on = 1 AND b.archived IS NULL AND b.suspended IS NULL
       ORDER BY c.next LIMIT ?4`,
    )
    .bind(from, to, nowIso, PER_RUN)
    .all<RecallRow>();
  const titles: Titles = new Map();
  const pushed = new Set<string>();
  for (const r of results ?? []) {
    const sent = parseSent(r.sent);
    const due = recallStageNow(r.next, sent, now);
    if (!due) continue;
    const marks = [...sent, ...due.skip, ...(due.stage ? [due.stage] : [])].join(",");
    // Marked first, only if unchanged, so overlapping runs never both send.
    const m = await db.prepare("UPDATE pet_care SET sent = ? WHERE id = ? AND next = ? AND sent IS ?").bind(marks, r.id, r.next, r.sent).run();
    if (!m.meta.changes || !due.stage) continue;
    const t = await titleOf(db, titles, { id: r.business, name: r.b_name, reward: r.reward, color: r.color });
    await toCard(db, r.customer, r.business, r.google_wallet, recallText(due.stage, t.lang, t.title, r.pet, r.name, r.next, israelDate(now)), `recall:${r.id}:${r.next}:${due.stage}`, nowIso);
    pushed.add(r.customer);
  }
  if (pushed.size) {
    await notifyAppleCustomers(db, [...pushed], now);
    console.log(`vet recalls: ${pushed.size}`);
  }
  return pushed.size;
}

type ReviewRow = { customer: string; at: string; business: string; review_at: string | null; google_wallet: string | null; b_name: string; reward: string; color: string; review_url: string; review_hours: number };

/**
 * A review request a few hours after a visit: the client's appointment, an animal's appointment, or a vaccine or
 * treatment given (that day: history typed in later does not count). Only where the business turned it on with its review link, only to clients who agreed to receive
 * updates, and at most once in 120 days per client.
 */
export async function sendReviewRequests(db: D1Database, nowIso: string): Promise<number> {
  const now = new Date(nowIso);
  const lo = new Date(now.getTime() - REVIEW_WINDOW_H * 3_600_000).toISOString();
  const asked = new Date(now.getTime() - REVIEW_EVERY_DAYS * 86_400_000).toISOString();
  const { results } = await db
    .prepare(
      `WITH v AS (
         SELECT c.id AS customer, c.appt_at AS at FROM customers c WHERE c.appt_at >= ?1 AND c.appt_at <= ?2
         UNION ALL SELECT p.customer, p.appt_at FROM pets p WHERE p.archived IS NULL AND p.appt_at >= ?1 AND p.appt_at <= ?2
         UNION ALL SELECT p.customer, l.created FROM pet_care_log l JOIN pets p ON p.id = l.pet WHERE l.created >= ?1 AND l.created <= ?2 AND l.date >= ?5
       )
       SELECT v.customer, MAX(v.at) AS at, c.business, c.review_at, c.google_wallet, b.name AS b_name, b.reward, b.color, b.review_url, b.review_hours
       FROM v JOIN customers c ON c.id = v.customer JOIN businesses b ON b.id = c.business
       WHERE c.archived IS NULL AND c.consent_marketing = 1 AND (c.review_at IS NULL OR c.review_at < ?3)
         AND b.review_on = 1 AND b.review_url IS NOT NULL AND b.archived IS NULL AND b.suspended IS NULL
       GROUP BY v.customer LIMIT ?4`,
    )
    .bind(lo, nowIso, asked, PER_RUN, israelDate(new Date(lo)))
    .all<ReviewRow>();
  const titles: Titles = new Map();
  const pushed: string[] = [];
  for (const r of results ?? []) {
    if (!reviewDue(r.at, now, r.review_hours || 3, r.review_at)) continue;
    const m = await db.prepare("UPDATE customers SET review_at = ? WHERE id = ? AND review_at IS ?").bind(nowIso, r.customer, r.review_at).run();
    if (!m.meta.changes) continue;
    const t = await titleOf(db, titles, { id: r.business, name: r.b_name, reward: r.reward, color: r.color });
    await toCard(db, r.customer, r.business, r.google_wallet, reviewText(t.lang, t.title, r.review_url), `review:${r.customer}:${nowIso.slice(0, 10)}`, nowIso);
    pushed.push(r.customer);
  }
  if (pushed.length) {
    await notifyAppleCustomers(db, pushed, now);
    console.log(`review requests: ${pushed.length}`);
  }
  return pushed.length;
}

/** The clinic's settings for these messages, and how many review requests went out in the last 30 days. */
export async function careSettings(db: D1Database, businessId: string, nowIso: string) {
  const b = await db
    .prepare("SELECT suite, vet_on, review_on, review_url, review_hours, recall_on FROM businesses WHERE id = ?")
    .bind(businessId)
    .first<{ suite: string | null; vet_on: number; review_on: number; review_url: string | null; review_hours: number; recall_on: number }>();
  const since = new Date(Date.parse(nowIso) - 30 * 86_400_000).toISOString();
  const reviews = await db.prepare("SELECT COUNT(*) AS n FROM customers WHERE business = ? AND review_at >= ?").bind(businessId, since).first<{ n: number }>();
  const consent = await db.prepare("SELECT COUNT(*) AS n FROM customers WHERE business = ? AND archived IS NULL AND consent_marketing = 1").bind(businessId).first<{ n: number }>();
  const clients = await db.prepare("SELECT COUNT(*) AS n FROM customers WHERE business = ? AND archived IS NULL").bind(businessId).first<{ n: number }>();
  return {
    suite: b?.suite ?? null, vet: !!b?.vet_on,
    review: { on: !!b?.review_on, url: b?.review_url ?? "", hours: b?.review_hours || 3, sent30: reviews?.n ?? 0, consent: consent?.n ?? 0, clients: clients?.n ?? 0 },
    recall: { on: !!b?.recall_on },
  };
}
