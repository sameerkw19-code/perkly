// The events card on the server: events, bookings, the waiting list, payment, the door check and reminders.
// The rules (who gets places, what the card says) are in lib/events.ts.

import { liveDesign } from "./designs";
import { cardLang, textsFor } from "../design";
import { pushAppleBusinessNow, pushAppleCustomersNow } from "./apple-push";
import { announceText, atTheDoor, cleanEvent, cleanSeats, doorVerdict, evMessage, newStatus, promotions, remindDue, type Door, type EvStatus, type NextBooking } from "../events.ts";
import { israelDate } from "../library.ts";

type Biz = { id: string; name: string; reward: string; color: string };
export type Show = {
  id: string; title: string; date: string; time: string; starts_at: string; place: string; seats: number; price: string; note: string;
  per_booking: number; canceled: string | null;
};
export type ShowStats = Show & { held: number; paid_seats: number; unpaid_seats: number; waiting_seats: number; waiting: number; bookings: number; entered: number };
export type BookingRow = {
  id: string; show: string; customer: string; name: string; phone: string; seats: number; status: EvStatus; source: string;
  paid: string | null; entered: string | null; created: string; place?: number;
};

const LIVE = "('unpaid', 'confirmed')";
const SHOW_COLS = "s.id, s.title, s.date, s.time, s.starts_at, s.place, s.seats, s.price, s.note, s.per_booking, s.canceled";

/** Places held at an event (unpaid and confirmed), leaving out one booking when it changes its own size. */
async function taken(db: D1Database, show: string, except = ""): Promise<number> {
  const r = await db.prepare(`SELECT COALESCE(SUM(seats), 0) AS n FROM ev_bookings WHERE show = ? AND status IN ${LIVE} AND id <> ?`).bind(show, except).first<{ n: number }>();
  return r?.n ?? 0;
}

export async function getShow(db: D1Database, business: string, id: string): Promise<Show | null> {
  return db.prepare(`SELECT ${SHOW_COLS} FROM ev_shows s WHERE s.id = ? AND s.business = ?`).bind(id, business).first<Show>();
}

/** The company's events with their numbers: upcoming first (or the past ones). */
export async function listShows(db: D1Database, business: string, past: boolean, now = new Date()): Promise<ShowStats[]> {
  const since = new Date(now.getTime() - 8 * 3_600_000).toISOString();
  const { results } = await db
    .prepare(
      `SELECT ${SHOW_COLS},
         COALESCE(SUM(CASE WHEN b.status IN ${LIVE} THEN b.seats END), 0) AS held,
         COALESCE(SUM(CASE WHEN b.status = 'confirmed' THEN b.seats END), 0) AS paid_seats,
         COALESCE(SUM(CASE WHEN b.status = 'unpaid' THEN b.seats END), 0) AS unpaid_seats,
         COALESCE(SUM(CASE WHEN b.status = 'waiting' THEN b.seats END), 0) AS waiting_seats,
         COUNT(CASE WHEN b.status = 'waiting' THEN 1 END) AS waiting,
         COUNT(CASE WHEN b.status <> 'canceled' THEN 1 END) AS bookings,
         COALESCE(SUM(CASE WHEN b.entered IS NOT NULL AND b.status = 'confirmed' THEN b.seats END), 0) AS entered
       FROM ev_shows s LEFT JOIN ev_bookings b ON b.show = s.id
       WHERE s.business = ? AND ${past ? "s.starts_at < ?" : "s.starts_at >= ?"}
       GROUP BY s.id ORDER BY s.starts_at ${past ? "DESC" : "ASC"} LIMIT 200`,
    )
    .bind(business, since)
    .all<ShowStats>();
  return results ?? [];
}

/** Create or edit an event. More places (or no limit) let the waiting list in. */
export async function saveShow(db: D1Database, biz: Biz, raw: Record<string, unknown>, id: string | null, now = new Date()): Promise<{ ok: true; id: string } | { ok: false; code: string }> {
  const c = cleanEvent(raw);
  if (!c.ok) return c;
  const e = c.event;
  const nowIso = now.toISOString();
  if (id) {
    const old = await getShow(db, biz.id, id);
    if (!old) return { ok: false, code: "not_found" };
    if (old.canceled) return { ok: false, code: "ev_canceled" };
    // Fewer places than already held: refused (the staff cancel bookings first).
    if (e.seats !== 0 && e.seats < (await taken(db, id))) return { ok: false, code: "ev_below_held" };
    await db
      .prepare("UPDATE ev_shows SET title = ?, date = ?, time = ?, starts_at = ?, place = ?, seats = ?, price = ?, note = ?, per_booking = ?, updated = ? WHERE id = ? AND business = ?")
      .bind(e.title, e.date, e.time, c.startsAt, e.place, e.seats, e.price, e.note, e.perBooking, nowIso, id, biz.id)
      .run();
    await promote(db, biz, id, now);
    return { ok: true, id };
  }
  const newId = crypto.randomUUID();
  await db
    .prepare("INSERT INTO ev_shows(id, business, title, date, time, starts_at, place, seats, price, note, per_booking, created, updated) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(newId, biz.id, e.title, e.date, e.time, c.startsAt, e.place, e.seats, e.price, e.note, e.perBooking, nowIso, nowIso)
    .run();
  return { ok: true, id: newId };
}

/**
 * A new event, announced on every member's card: name, date and time, place, price and details (lib/events.ts
 * announceText), in the card's language. Google passes get it through the outbox, iPhones by one push to the business.
 * Returns how many members it went to.
 */
export async function announceShow(db: D1Database, biz: Biz, showId: string, now = new Date()): Promise<number> {
  const show = await getShow(db, biz.id, showId);
  if (!show || show.canceled) return 0;
  const design = await liveDesign(db, biz);
  const lang = cardLang(design);
  const text = announceText(lang, { biz: textsFor(design, lang).title || biz.name, title: show.title, at: show.starts_at, place: show.place, price: show.price, note: show.note });
  const nowIso = now.toISOString();
  const [members] = await db.batch([
    db.prepare("UPDATE customers SET lib_msg = ?, lib_msg_at = ? WHERE business = ? AND archived IS NULL").bind(text, nowIso, biz.id),
    db.prepare(
      `INSERT OR IGNORE INTO wallet_outbox(id, business, customer, kind, not_before, created)
       SELECT 'evnew:' || ?1 || ':' || id, business, id, 'lib', ?2, ?2 FROM customers WHERE business = ?3 AND archived IS NULL AND google_wallet IS NOT NULL`,
    ).bind(showId, nowIso, biz.id),
  ]);
  await pushAppleBusinessNow(db, biz.id).catch(() => {});
  return members.meta.changes ?? 0;
}

/** Cancel an event: every live booking ends, and its member is told on the card. */
export async function cancelShow(db: D1Database, biz: Biz, id: string, now = new Date()): Promise<boolean> {
  const show = await getShow(db, biz.id, id);
  if (!show || show.canceled) return false;
  const nowIso = now.toISOString();
  const { results } = await db.prepare("SELECT id, customer FROM ev_bookings WHERE show = ? AND status <> 'canceled'").bind(id).all<{ id: string; customer: string }>();
  await db.batch([
    db.prepare("UPDATE ev_shows SET canceled = ?, updated = ? WHERE id = ? AND canceled IS NULL").bind(nowIso, nowIso, id),
    db.prepare("UPDATE ev_bookings SET status = 'canceled', updated = ? WHERE show = ? AND status <> 'canceled'").bind(nowIso, id),
  ]);
  for (const b of results ?? []) await tell(db, biz, b.customer, "canceled", show, now);
  return true;
}

/** The bookings at one event, in order: the ticket holders, the ones waiting for payment, the waiting list. */
export async function showBookings(db: D1Database, business: string, show: string): Promise<BookingRow[]> {
  const { results } = await db
    .prepare(
      `SELECT b.id, b.show, b.customer, c.name, c.phone, b.seats, b.status, b.source, b.paid, b.entered, b.created
       FROM ev_bookings b JOIN customers c ON c.id = b.customer
       WHERE b.show = ? AND b.business = ? AND b.status <> 'canceled'
       ORDER BY CASE b.status WHEN 'confirmed' THEN 0 WHEN 'unpaid' THEN 1 ELSE 2 END, b.created LIMIT 2000`,
    )
    .bind(show, business)
    .all<BookingRow>();
  let place = 0;
  return (results ?? []).map((r) => (r.status === "waiting" ? { ...r, place: ++place } : r));
}

/**
 * Book places for a member (from the card, or by the staff). A member's live booking at this event changes size
 * instead of a second one. `paid`: the staff took the payment. Returns the booking's status.
 */
export async function book(
  db: D1Database, biz: Biz, showId: string, customer: string, rawSeats: unknown, opts: { source: "member" | "staff"; paid?: boolean }, now = new Date(),
): Promise<{ ok: true; id: string; status: EvStatus; seats: number } | { ok: false; code: string }> {
  const r = await bookRaw(db, biz, showId, customer, rawSeats, opts, now);
  if (r.ok) await refreshCard(db, customer, now);
  return r;
}

async function bookRaw(
  db: D1Database, biz: Biz, showId: string, customer: string, rawSeats: unknown, opts: { source: "member" | "staff"; paid?: boolean }, now: Date,
): Promise<{ ok: true; id: string; status: EvStatus; seats: number } | { ok: false; code: string }> {
  const show = await getShow(db, biz.id, showId);
  if (!show || show.canceled) return { ok: false, code: "ev_not_found" };
  if (Date.parse(show.starts_at) < now.getTime() - (opts.source === "staff" ? 8 * 3_600_000 : 0)) return { ok: false, code: "ev_past" };
  const seats = cleanSeats(rawSeats, opts.source === "staff" ? 50 : show.per_booking);
  if (!seats) return { ok: false, code: "ev_seats" };
  const priced = show.price.trim() !== "";
  const nowIso = now.toISOString();
  const mine = await db.prepare("SELECT id, seats, status, created FROM ev_bookings WHERE show = ? AND customer = ? AND status <> 'canceled'").bind(showId, customer).first<{ id: string; seats: number; status: EvStatus; created: string }>();

  if (mine) {
    if (mine.status === "waiting") {
      await db.prepare("UPDATE ev_bookings SET seats = ?, updated = ? WHERE id = ?").bind(seats, nowIso, mine.id).run();
      await promote(db, biz, showId, now);
      const after = await db.prepare("SELECT status FROM ev_bookings WHERE id = ?").bind(mine.id).first<{ status: EvStatus }>();
      return { ok: true, id: mine.id, status: after?.status ?? "waiting", seats };
    }
    // More places for a held booking: only if they are free now (guarded, so two at once can't overbook).
    const r = await db
      .prepare(
        `UPDATE ev_bookings SET seats = ?2, updated = ?3, status = CASE WHEN ?4 = 1 AND status = 'unpaid' THEN 'confirmed' ELSE status END,
           paid = CASE WHEN ?4 = 1 AND status = 'unpaid' THEN ?3 ELSE paid END
         WHERE id = ?1 AND (?5 = 0 OR ?2 <= seats OR (SELECT COALESCE(SUM(seats), 0) FROM ev_bookings WHERE show = ?6 AND status IN ${LIVE} AND id <> ?1) + ?2 <= ?5)`,
      )
      .bind(mine.id, seats, nowIso, opts.paid ? 1 : 0, show.seats, showId)
      .run();
    if (!r.meta.changes) return { ok: false, code: "ev_no_room" };
    if (seats < mine.seats) await promote(db, biz, showId, now);
    const after = await db.prepare("SELECT status FROM ev_bookings WHERE id = ?").bind(mine.id).first<{ status: EvStatus }>();
    return { ok: true, id: mine.id, status: after?.status ?? mine.status, seats };
  }

  const ahead = await db.prepare("SELECT COUNT(*) AS n FROM ev_bookings WHERE show = ? AND status = 'waiting'").bind(showId).first<{ n: number }>();
  const id = crypto.randomUUID();
  let status = newStatus(show.seats, await taken(db, showId), seats, priced, !!opts.paid, ahead?.n ?? 0);
  if (status !== "waiting") {
    // Guarded: the places must still be free when the row goes in.
    const r = await db
      .prepare(
        `INSERT INTO ev_bookings(id, show, business, customer, seats, status, source, paid, created, updated)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9
         WHERE ?10 = 0 OR (SELECT COALESCE(SUM(seats), 0) FROM ev_bookings WHERE show = ?2 AND status IN ${LIVE}) + ?5 <= ?10`,
      )
      .bind(id, showId, biz.id, customer, seats, status, opts.source, status === "confirmed" && priced ? nowIso : null, nowIso, show.seats)
      .run()
      .catch(() => null);
    if (r?.meta.changes) return { ok: true, id, status, seats };
    status = "waiting";
  }
  const w = await db
    .prepare("INSERT INTO ev_bookings(id, show, business, customer, seats, status, source, created, updated) VALUES(?, ?, ?, ?, ?, 'waiting', ?, ?, ?)")
    .bind(id, showId, biz.id, customer, seats, opts.source, nowIso, nowIso)
    .run()
    .catch(() => null);
  if (!w?.meta.changes) return { ok: false, code: "ev_busy" };
  return { ok: true, id, status, seats };
}

/** The staff mark a booking paid: its places become the ticket, and the member is told. */
export async function markPaid(db: D1Database, biz: Biz, bookingId: string, now = new Date()): Promise<{ ok: boolean; code?: string }> {
  const b = await db
    .prepare(`SELECT b.customer, b.seats AS booked, b.status, ${SHOW_COLS} FROM ev_bookings b JOIN ev_shows s ON s.id = b.show WHERE b.id = ? AND b.business = ?`)
    .bind(bookingId, biz.id)
    .first<Show & { customer: string; booked: number; status: EvStatus }>();
  if (!b) return { ok: false, code: "not_found" };
  if (b.status === "waiting") return { ok: false, code: "ev_waiting" };
  if (b.status !== "unpaid") return { ok: true };
  const nowIso = now.toISOString();
  const r = await db.prepare("UPDATE ev_bookings SET status = 'confirmed', paid = ?, updated = ? WHERE id = ? AND status = 'unpaid'").bind(nowIso, nowIso, bookingId).run();
  if (r.meta.changes) await tell(db, biz, b.customer, "paid", b, now, b.booked);
  return { ok: true };
}

/** Cancel one booking (the member's own, or by the staff): its places go to the waiting list. */
export async function cancelBooking(db: D1Database, biz: Biz, bookingId: string, customer: string | null, now = new Date()): Promise<boolean> {
  const b = await db.prepare("SELECT show, status, customer FROM ev_bookings WHERE id = ?1 AND business = ?2 AND (?3 IS NULL OR customer = ?3)").bind(bookingId, biz.id, customer).first<{ show: string; status: EvStatus; customer: string }>();
  if (!b || b.status === "canceled") return false;
  // A member can't cancel a paid ticket from the card (a refund goes through the company).
  if (customer && b.status === "confirmed") return false;
  const nowIso = now.toISOString();
  await db.prepare("UPDATE ev_bookings SET status = 'canceled', updated = ? WHERE id = ? AND status <> 'canceled'").bind(nowIso, bookingId).run();
  await refreshCard(db, b.customer, now);
  if (b.status !== "waiting") await promote(db, biz, b.show, now);
  return true;
}

/** Let the waiting list in, in order, as far as the free places go. Each member moved up is told. */
export async function promote(db: D1Database, biz: Biz, showId: string, now = new Date()): Promise<number> {
  const show = await getShow(db, biz.id, showId);
  if (!show || show.canceled) return 0;
  const { results } = await db.prepare("SELECT id, customer, seats FROM ev_bookings WHERE show = ? AND status = 'waiting' ORDER BY created").bind(showId).all<{ id: string; customer: string; seats: number }>();
  const ids = promotions(show.seats, await taken(db, showId), results ?? []);
  const priced = show.price.trim() !== "";
  const nowIso = now.toISOString();
  let n = 0;
  for (const id of ids) {
    const w = results!.find((x) => x.id === id)!;
    const r = await db
      .prepare(
        `UPDATE ev_bookings SET status = ?, updated = ? WHERE id = ? AND status = 'waiting'
           AND (?4 = 0 OR (SELECT COALESCE(SUM(seats), 0) FROM ev_bookings WHERE show = ?5 AND status IN ${LIVE}) + ?6 <= ?4)`,
      )
      .bind(priced ? "unpaid" : "confirmed", nowIso, id, show.seats, showId, w.seats)
      .run();
    if (!r.meta.changes) break;
    n++;
    await tell(db, biz, w.customer, "promoted", show, now);
  }
  return n;
}

/** The door: let a booking in (once). */
export async function enter(db: D1Database, business: string, bookingId: string, now = new Date()): Promise<{ ok: boolean; code?: string; entered?: string }> {
  const b = await db.prepare("SELECT status, entered FROM ev_bookings WHERE id = ? AND business = ?").bind(bookingId, business).first<{ status: EvStatus; entered: string | null }>();
  if (!b) return { ok: false, code: "not_found" };
  const v = doorVerdict(b);
  if (v === "entered") return { ok: true, entered: b.entered! };
  if (v !== "ok") return { ok: false, code: v === "unpaid" ? "ev_unpaid" : v === "waiting" ? "ev_waiting" : "ev_canceled" };
  const nowIso = now.toISOString();
  await db.prepare("UPDATE ev_bookings SET entered = ? WHERE id = ? AND entered IS NULL AND status = 'confirmed'").bind(nowIso, bookingId).run();
  return { ok: true, entered: nowIso };
}

export type DoorItem = { booking: string | null; show: string; title: string; at: string; place: string; price: string; seats: number; verdict: Door | "none"; entered: string | null };

/** What the staff see at the door for one member: their bookings at events happening about now, and those events. */
export async function door(db: D1Database, business: string, customer: string, now = new Date()): Promise<{ items: DoorItem[]; upcoming: Show[] }> {
  const from = new Date(now.getTime() - 8 * 3_600_000).toISOString();
  const { results: shows } = await db
    .prepare(`SELECT ${SHOW_COLS} FROM ev_shows s WHERE s.business = ? AND s.canceled IS NULL AND s.starts_at >= ? ORDER BY s.starts_at LIMIT 50`)
    .bind(business, from)
    .all<Show>();
  const { results: mine } = await db
    .prepare("SELECT id, show, seats, status, entered FROM ev_bookings WHERE customer = ? AND business = ? AND status <> 'canceled'")
    .bind(customer, business)
    .all<{ id: string; show: string; seats: number; status: EvStatus; entered: string | null }>();
  const items: DoorItem[] = [];
  for (const s of shows ?? []) {
    if (!atTheDoor(s.starts_at, now)) continue;
    const b = (mine ?? []).find((m) => m.show === s.id);
    items.push({ booking: b?.id ?? null, show: s.id, title: s.title, at: s.starts_at, place: s.place, price: s.price, seats: b?.seats ?? 0, verdict: b ? doorVerdict(b) : "none", entered: b?.entered ?? null });
  }
  return { items, upcoming: (shows ?? []).filter((s) => Date.parse(s.starts_at) > now.getTime()) };
}

export type MemberShow = Show & { left: number | null; full: boolean; mine: { id: string; seats: number; status: EvStatus; place?: number } | null };

/** The member's view on the card: the upcoming events, places left, and their own booking at each. */
export async function memberShows(db: D1Database, business: string, customer: string, now = new Date()): Promise<MemberShow[]> {
  const { results } = await db
    .prepare(
      `SELECT ${SHOW_COLS}, (SELECT COALESCE(SUM(seats), 0) FROM ev_bookings WHERE show = s.id AND status IN ${LIVE}) AS held,
         (SELECT COUNT(*) FROM ev_bookings WHERE show = s.id AND status = 'waiting') AS waiting
       FROM ev_shows s WHERE s.business = ? AND s.canceled IS NULL AND s.starts_at > ? ORDER BY s.starts_at LIMIT 30`,
    )
    .bind(business, now.toISOString())
    .all<Show & { held: number; waiting: number }>();
  const { results: mine } = await db
    .prepare(
      `SELECT b.id, b.show, b.seats, b.status,
         (SELECT COUNT(*) FROM ev_bookings w WHERE w.show = b.show AND w.status = 'waiting' AND w.created <= b.created) AS place
       FROM ev_bookings b WHERE b.customer = ? AND b.status <> 'canceled'`,
    )
    .bind(customer)
    .all<{ id: string; show: string; seats: number; status: EvStatus; place: number }>();
  return (results ?? []).map(({ held, waiting, ...s }) => {
    const m = (mine ?? []).find((x) => x.show === s.id);
    const left = s.seats === 0 ? null : Math.max(0, s.seats - held);
    return { ...s, left, full: s.seats !== 0 && (left === 0 || waiting > 0), mine: m ? { id: m.id, seats: m.seats, status: m.status, ...(m.status === "waiting" ? { place: m.place } : {}) } : null };
  });
}

/** The member's next booking, for the face of the card (web, Apple and Google). */
export async function nextBooking(db: D1Database, customer: string, now = new Date()): Promise<NextBooking | null> {
  const r = await db
    .prepare(
      `SELECT s.title, s.starts_at AS at, b.seats, b.status,
         (SELECT COUNT(*) FROM ev_bookings w WHERE w.show = b.show AND w.status = 'waiting' AND w.created <= b.created) AS place
       FROM ev_bookings b JOIN ev_shows s ON s.id = b.show
       WHERE b.customer = ? AND b.status <> 'canceled' AND s.canceled IS NULL AND s.starts_at >= ?
       ORDER BY s.starts_at LIMIT 1`,
    )
    .bind(customer, new Date(now.getTime() - 4 * 3_600_000).toISOString())
    .first<{ title: string; at: string; seats: number; status: EvStatus; place: number }>();
  return r ? { title: r.title, at: r.at, seats: r.seats, status: r.status, ...(r.status === "waiting" ? { place: r.place } : {}) } : null;
}

/** The member's wallet passes show the new face: iPhones fetch the pass again, Google passes by the background job. */
export async function refreshCard(db: D1Database, customer: string, now = new Date()): Promise<void> {
  // The iPhone asks what changed since its last copy: the card's change time moves, or it gets "nothing new".
  await db.prepare("UPDATE customers SET appt_updated = ? WHERE id = ?").bind(now.toISOString(), customer).run();
  await db
    .prepare(
      `INSERT INTO wallet_outbox(id, business, customer, kind, not_before, created)
       SELECT 'sync:' || id, business, id, 'sync', ?1, ?1 FROM customers WHERE id = ?2 AND google_wallet IS NOT NULL
       ON CONFLICT(id) DO UPDATE SET done = NULL, result = NULL, attempts = 0, not_before = excluded.not_before`,
    )
    .bind(now.toISOString(), customer)
    .run();
  await pushAppleCustomersNow(db, [customer]).catch(() => {});
}

/** A message on the member's wallet card: Google through the outbox, the iPhone by a push. */
async function tell(db: D1Database, biz: Biz, customer: string, kind: "promoted" | "paid" | "remind" | "canceled", show: Show, now: Date, seats?: number, today?: boolean) {
  const design = await liveDesign(db, biz);
  const lang = cardLang(design);
  const text = evMessage(kind, lang, { biz: textsFor(design, lang).title || biz.name, title: show.title, at: show.starts_at, seats, priced: show.price.trim() !== "", today });
  const nowIso = now.toISOString();
  const c = await db.prepare("UPDATE customers SET lib_msg = ?, lib_msg_at = ? WHERE id = ? AND archived IS NULL RETURNING google_wallet").bind(text, nowIso, customer).first<{ google_wallet: string | null }>();
  if (!c) return;
  if (c.google_wallet) {
    await db.prepare("INSERT OR IGNORE INTO wallet_outbox(id, business, customer, kind, not_before, created) VALUES(?, ?, ?, 'lib', ?, ?)")
      .bind(`ev:${kind}:${show.id}:${customer}:${nowIso}`, biz.id, customer, nowIso, nowIso).run();
  }
  await refreshCard(db, customer, now);
}

/** The day-before reminder, once per booking (unpaid and confirmed). Run by the cron. */
export async function eventReminders(db: D1Database, now = new Date()): Promise<number> {
  const until = new Date(now.getTime() + 24 * 3_600_000).toISOString();
  const { results } = await db
    .prepare(
      `SELECT bk.id AS booking, bk.customer, ${SHOW_COLS}, z.id AS biz, z.name, z.reward, z.color
       FROM ev_bookings bk JOIN ev_shows s ON s.id = bk.show JOIN businesses z ON z.id = bk.business
       WHERE bk.status IN ${LIVE} AND bk.reminded IS NULL AND s.canceled IS NULL AND s.starts_at > ? AND s.starts_at <= ?
         AND z.archived IS NULL AND z.suspended IS NULL LIMIT 300`,
    )
    .bind(now.toISOString(), until)
    .all<Show & { booking: string; customer: string; biz: string; name: string; reward: string; color: string }>();
  let n = 0;
  for (const r of results ?? []) {
    if (!remindDue(r.starts_at, now)) continue;
    const claim = await db.prepare("UPDATE ev_bookings SET reminded = ? WHERE id = ? AND reminded IS NULL").bind(now.toISOString(), r.booking).run();
    if (!claim.meta.changes) continue;
    n++;
    const today = israelDate(new Date(r.starts_at)) === israelDate(now);
    await tell(db, { id: r.biz, name: r.name, reward: r.reward, color: r.color }, r.customer, "remind", r, now, undefined, today);
  }
  return n;
}
