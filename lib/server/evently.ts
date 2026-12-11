// Evently on the server: events, ticket sections and the seats of the hall, orders and tickets, the door, and the
// ticket card. A ticket is a customers row of the organizer (program 'evently') with its own private key (evt_key):
// the key is the card secret (card_hash = sha256(key)), so the wallet routes work as for every card.
// No card payments in this version: an order is reserved, and the organizer marks it paid. A ticket that is not
// paid does not get in at the door.
import { randomCode, randomToken, sha256 } from "./crypto";
import { liveDesign } from "./designs";
import { cardLang } from "../design";
import { refreshCard } from "./events";
import { mailReady, sendMail, simpleMail, type MailEnv } from "./mailer";
import {
  evWords, money, seatText, ticketFace, whenText, type DoorResult, type EvEvent, type EventInput, type EventStatus, type Section, type SectionInput,
} from "../evently";

export type EvBusiness = { id: string; name: string; color: string; evt_phone?: string | null };

const EVENT_COLS = "id, title, subtitle, venue, address, about, date, time, doors, starts_at, status, public_key, hold_hours, max_per_order, pay_note, map";
const SECTION_COLS = "id, name, kind, price, color, capacity, rows, per_row, row_start, x, y, w, h, position";
/** A ticket that holds its place: reserved (not paid yet) or valid. */
const LIVE = "status IN ('reserved', 'valid')";

export async function evBusiness(db: D1Database, id: string): Promise<EvBusiness | null> {
  return db.prepare("SELECT id, name, color FROM businesses WHERE id = ? AND program = 'evently' AND archived IS NULL").bind(id).first<EvBusiness>();
}

export async function evLangOf(db: D1Database, b: { id: string; name: string; color: string }): Promise<string> {
  return cardLang(await liveDesign(db, b as never));
}

// ---- Events ----

export type EventRow = EvEvent & { capacity: number; sold: number; reserved: number; entered: number; paid_total: number; orders: number };

/** The organizer's events (newest first, past ones too), each with its seats, sales and entries. */
export async function listEvents(db: D1Database, business: string): Promise<EventRow[]> {
  return (await db.prepare(
    `SELECT ${EVENT_COLS.split(", ").map((c) => "e." + c).join(", ")},
       (SELECT COALESCE(SUM(s.capacity), 0) - (SELECT COUNT(*) FROM evt_seats x JOIN evt_sections y ON y.id = x.section WHERE x.event = e.id AND x.blocked = 1 AND y.archived IS NULL)
          FROM evt_sections s WHERE s.event = e.id AND s.archived IS NULL) AS capacity,
       (SELECT COUNT(*) FROM evt_tickets t WHERE t.event = e.id AND t.status = 'valid') AS sold,
       (SELECT COUNT(*) FROM evt_tickets t WHERE t.event = e.id AND t.status = 'reserved') AS reserved,
       (SELECT COUNT(*) FROM evt_tickets t WHERE t.event = e.id AND t.entered IS NOT NULL AND t.status = 'valid') AS entered,
       (SELECT COALESCE(SUM(o.total), 0) FROM evt_orders o WHERE o.event = e.id AND o.status = 'paid') AS paid_total,
       (SELECT COUNT(*) FROM evt_orders o WHERE o.event = e.id AND o.status IN ('reserved', 'paid')) AS orders
     FROM evt_events e WHERE e.business = ? AND e.archived IS NULL ORDER BY e.starts_at DESC LIMIT 200`,
  ).bind(business).all<EventRow>()).results ?? [];
}

export async function eventById(db: D1Database, business: string, id: unknown): Promise<EvEvent | null> {
  if (typeof id !== "string" || !id) return null;
  return db.prepare(`SELECT ${EVENT_COLS} FROM evt_events WHERE id = ? AND business = ? AND archived IS NULL`).bind(id, business).first<EvEvent>();
}

export type PublicEvent = { event: EvEvent; business: { id: string; name: string; color: string }; lang: string };

/** The event of a public page (/e/<key>), with its organizer and the page's language. */
export async function eventByKey(db: D1Database, key: string): Promise<PublicEvent | null> {
  if (!key || key.length > 40) return null;
  const row = await db.prepare(
    `SELECT ${EVENT_COLS.split(", ").map((c) => "e." + c).join(", ")}, b.id AS b_id, b.name AS b_name, b.color AS b_color
     FROM evt_events e JOIN businesses b ON b.id = e.business
     WHERE e.public_key = ? AND e.archived IS NULL AND b.archived IS NULL AND b.program = 'evently'`,
  ).bind(key).first<EvEvent & { b_id: string; b_name: string; b_color: string }>();
  if (!row) return null;
  const { b_id, b_name, b_color, ...event } = row;
  const business = { id: b_id, name: b_name, color: b_color };
  return { event, business, lang: await evLangOf(db, business) };
}

/** Creates or updates an event; returns its id. */
export async function saveEvent(db: D1Database, business: string, e: EventInput, startsAt: string, id: string | null, now: Date): Promise<string | null> {
  const nowIso = now.toISOString();
  const values = [e.title, e.subtitle, e.venue, e.address, e.about, e.date, e.time, e.doors, startsAt, e.hold_hours, e.max_per_order, e.pay_note];
  if (id) {
    const r = await db.prepare(
      "UPDATE evt_events SET title = ?, subtitle = ?, venue = ?, address = ?, about = ?, date = ?, time = ?, doors = ?, starts_at = ?, hold_hours = ?, max_per_order = ?, pay_note = ?, updated = ? WHERE id = ? AND business = ? AND archived IS NULL",
    ).bind(...values, nowIso, id, business).run();
    if (!r.meta.changes) return null;
    // The date or the place may have changed: every ticket shows it.
    await refreshTickets(db, id, now);
    return id;
  }
  const newId = crypto.randomUUID();
  await db.prepare(
    `INSERT INTO evt_events(id, business, title, subtitle, venue, address, about, date, time, doors, starts_at, hold_hours, max_per_order, pay_note, status, public_key, created, updated)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`,
  ).bind(newId, business, ...values, randomCode(10), nowIso, nowIso).run();
  return newId;
}

/** Opens or closes the sale, or cancels the event (canceling cancels every order and tells the buyers). */
export async function setEventStatus(db: D1Database, env: MailEnv, b: EvBusiness, id: string, status: EventStatus, now: Date): Promise<boolean> {
  const e = await eventById(db, b.id, id);
  if (!e) return false;
  if (e.status === "canceled" && status !== "canceled") return false;
  await db.prepare("UPDATE evt_events SET status = ?, updated = ? WHERE id = ? AND business = ?").bind(status, now.toISOString(), id, b.id).run();
  if (status === "canceled" && e.status !== "canceled") {
    const orders = (await db.prepare("SELECT id FROM evt_orders WHERE event = ? AND status IN ('reserved', 'paid')").bind(id).all<{ id: string }>()).results ?? [];
    for (const o of orders) await cancelOrder(db, env, b, o.id, now, "event");
  }
  return true;
}

/** Removes an event from the lists. Only one with no live tickets (cancel it first). */
export async function archiveEvent(db: D1Database, business: string, id: string, now: Date): Promise<"ok" | "has_tickets" | "not_found"> {
  const live = await db.prepare(`SELECT COUNT(*) AS n FROM evt_tickets WHERE event = ? AND ${LIVE}`).bind(id).first<{ n: number }>();
  const e = await eventById(db, business, id);
  if (!e) return "not_found";
  if ((live?.n ?? 0) > 0 && e.status !== "canceled") return "has_tickets";
  await db.prepare("UPDATE evt_events SET archived = ? WHERE id = ? AND business = ?").bind(now.toISOString(), id, business).run();
  return "ok";
}

// ---- Sections and seats ----

export async function sectionsOf(db: D1Database, event: string): Promise<Section[]> {
  return (await db.prepare(`SELECT ${SECTION_COLS} FROM evt_sections WHERE event = ? AND archived IS NULL ORDER BY position, created`).bind(event).all<Section>()).results ?? [];
}

/** SQL for the label of row `ri` (0 = first), as rowLabel in lib/evently.ts: A..Z, AA..; or 1, 2, 3. */
const ROW_LABEL_SQL = "CASE WHEN ?4 = '1' THEN CAST(r.ri + 1 AS TEXT) WHEN r.ri < 26 THEN char(65 + r.ri) ELSE char(64 + r.ri / 26) || char(65 + r.ri % 26) END";

function seatInsert(db: D1Database, event: string, section: string, s: { rows: number | null; per_row: number | null; row_start: string }) {
  // One statement makes every seat (a section has up to 2000), so no statement holds more than a few values.
  return db.prepare(
    `INSERT INTO evt_seats(id, event, section, row_label, seat_no, ri, si)
     WITH RECURSIVE r(ri) AS (SELECT 0 UNION ALL SELECT ri + 1 FROM r WHERE ri + 1 < ?3),
       s(si) AS (SELECT 0 UNION ALL SELECT si + 1 FROM s WHERE si + 1 < ?5)
     SELECT lower(hex(randomblob(16))), ?1, ?2, ${ROW_LABEL_SQL}, s.si + 1, r.ri, s.si FROM r, s`,
  ).bind(event, section, s.rows ?? 0, s.row_start, s.per_row ?? 0);
}

/**
 * Adds a section, or changes one. The seats of a section that already has tickets stay as they are: only its name,
 * price, colour and place on the map change (and for standing, the capacity, never below what was sold).
 */
export async function saveSection(db: D1Database, business: string, event: string, s: SectionInput, id: string | null, now: Date): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const nowIso = now.toISOString();
  if (!id) {
    const count = await db.prepare("SELECT COUNT(*) AS n, COALESCE(MAX(position), -1) AS last FROM evt_sections WHERE event = ? AND archived IS NULL").bind(event).first<{ n: number; last: number }>();
    if ((count?.n ?? 0) >= 30) return { ok: false, error: "too_many_sections" };
    const sid = crypto.randomUUID();
    const stmts = [
      db.prepare(`INSERT INTO evt_sections(id, event, business, name, kind, price, color, capacity, rows, per_row, row_start, x, y, w, h, position, created)
        VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(sid, event, business, s.name, s.kind, s.price, s.color, s.capacity, s.rows, s.per_row, s.row_start, s.x, s.y, s.w, s.h, (count?.last ?? -1) + 1, nowIso),
    ];
    if (s.kind === "seats") stmts.push(seatInsert(db, event, sid, s));
    await db.batch(stmts);
    return { ok: true, id: sid };
  }
  const old = await db.prepare(`SELECT ${SECTION_COLS} FROM evt_sections WHERE id = ? AND event = ? AND business = ? AND archived IS NULL`).bind(id, event, business).first<Section>();
  if (!old) return { ok: false, error: "not_found" };
  if (old.kind !== s.kind) return { ok: false, error: "kind_fixed" };
  const live = (await db.prepare(`SELECT COUNT(*) AS n FROM evt_tickets WHERE section = ? AND ${LIVE}`).bind(id).first<{ n: number }>())?.n ?? 0;
  const gridChanged = s.kind === "seats" && (old.rows !== s.rows || old.per_row !== s.per_row || old.row_start !== s.row_start);
  if (gridChanged && live > 0) return { ok: false, error: "section_sold" };
  if (s.kind === "ga" && (s.capacity ?? 0) < live) return { ok: false, error: "below_sold" };
  const stmts = [
    db.prepare("UPDATE evt_sections SET name = ?, price = ?, color = ?, capacity = ?, rows = ?, per_row = ?, row_start = ?, x = ?, y = ?, w = ?, h = ? WHERE id = ?")
      .bind(s.name, s.price, s.color, s.capacity, s.rows, s.per_row, s.row_start, s.x, s.y, s.w, s.h, id),
  ];
  if (gridChanged) {
    stmts.push(db.prepare("DELETE FROM evt_seats WHERE section = ?").bind(id));
    stmts.push(seatInsert(db, event, id, s));
  }
  await db.batch(stmts);
  if (old.name !== s.name && live > 0) {
    const ts = (await db.prepare(`SELECT customer FROM evt_tickets WHERE section = ? AND ${LIVE}`).bind(id).all<{ customer: string }>()).results ?? [];
    for (const t of ts) await refreshCard(db, t.customer, now);
  }
  return { ok: true, id };
}

export async function removeSection(db: D1Database, business: string, event: string, id: string, now: Date): Promise<"ok" | "section_sold" | "not_found"> {
  const live = (await db.prepare(`SELECT COUNT(*) AS n FROM evt_tickets WHERE section = ? AND ${LIVE}`).bind(id).first<{ n: number }>())?.n ?? 0;
  if (live > 0) return "section_sold";
  const r = await db.prepare("UPDATE evt_sections SET archived = ? WHERE id = ? AND event = ? AND business = ? AND archived IS NULL").bind(now.toISOString(), id, event, business).run();
  return r.meta.changes ? "ok" : "not_found";
}

/** Moves a section on the map (x, y, w, h in percent), from the map editor. */
export async function placeSection(db: D1Database, event: string, id: string, p: { x: number; y: number; w: number; h: number }): Promise<boolean> {
  const r = await db.prepare("UPDATE evt_sections SET x = ?, y = ?, w = ?, h = ? WHERE id = ? AND event = ? AND archived IS NULL").bind(p.x, p.y, p.w, p.h, id, event).run();
  return !!r.meta.changes;
}

/** Holds seats back from the sale (technical seats, guests), or puts them back. Sold seats can't be held back. */
export async function blockSeats(db: D1Database, event: string, ids: string[], blocked: boolean): Promise<number> {
  const clean = [...new Set(ids.filter((x) => typeof x === "string" && /^[0-9a-f]{32}$/.test(x)))].slice(0, 90);
  if (!clean.length) return 0;
  const r = await db.prepare(
    `UPDATE evt_seats SET blocked = ? WHERE event = ? AND id IN (${clean.map(() => "?").join(", ")})
       AND NOT EXISTS (SELECT 1 FROM evt_tickets t WHERE t.seat = evt_seats.id AND t.status IN ('reserved', 'valid'))`,
  ).bind(blocked ? 1 : 0, event, ...clean).run();
  return r.meta.changes ?? 0;
}

export type SeatState = { id: string; section: string; row_label: string; seat_no: number; ri: number; si: number; state: "free" | "blocked" | "taken" };
export type SectionState = Section & { left: number; sold: number };

/** The map of an event as the buyer and the organizer see it: each section with what is left, and each seat's state. */
export async function seatMap(db: D1Database, event: string): Promise<{ sections: SectionState[]; seats: SeatState[] }> {
  const [sections, seats, counts] = await Promise.all([
    sectionsOf(db, event),
    db.prepare(
      `SELECT x.id, x.section, x.row_label, x.seat_no, x.ri, x.si,
         CASE WHEN EXISTS (SELECT 1 FROM evt_tickets t WHERE t.seat = x.id AND t.status IN ('reserved', 'valid')) THEN 'taken' WHEN x.blocked = 1 THEN 'blocked' ELSE 'free' END AS state
       FROM evt_seats x JOIN evt_sections s ON s.id = x.section WHERE x.event = ? AND s.archived IS NULL ORDER BY x.section, x.ri, x.si`,
    ).bind(event).all<SeatState>(),
    db.prepare(`SELECT section, COUNT(*) AS n FROM evt_tickets WHERE event = ? AND ${LIVE} GROUP BY section`).bind(event).all<{ section: string; n: number }>(),
  ]);
  const list = seats.results ?? [];
  return {
    seats: list,
    sections: sections.map((s) => {
      const sold = counts.results?.find((c) => c.section === s.id)?.n ?? 0;
      const left = s.kind === "ga" ? Math.max(0, (s.capacity ?? 0) - sold) : list.filter((x) => x.section === s.id && x.state === "free").length;
      return { ...s, sold, left };
    }),
  };
}

// ---- Orders ----

export type OrderItem = { section: string; seat?: string | null; qty?: number };
export type Buyer = { name: string; phone: string; email: string | null; consent_terms: boolean; consent_marketing: boolean; note?: string | null };

export type ReserveResult =
  | { ok: true; order: { id: string; key: string; ref: string; status: string; total: number }; replayed?: boolean }
  | { ok: false; error: "not_on_sale" | "closed" | "canceled" | "over" | "empty" | "too_many" | "bad_item" | "seat_taken" | "sold_out" | "bad_buyer" };

/** Cleans a buyer's details from a form: a name, a phone (digits, + and spaces), an optional email. */
export function cleanBuyer(p: Record<string, unknown>, requireTerms: boolean): Buyer | null {
  const name = typeof p.name === "string" ? p.name.replace(/\s+/g, " ").trim().slice(0, 60) : "";
  const phone = typeof p.phone === "string" ? p.phone.replace(/[^\d+]/g, "").slice(0, 16) : "";
  const email = typeof p.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim()) ? p.email.trim().toLowerCase().slice(0, 120) : null;
  if (name.length < 2 || phone.replace(/\D/g, "").length < 9) return null;
  if (typeof p.email === "string" && p.email.trim() && !email) return null;
  if (requireTerms && p.consent_terms !== true) return null;
  const note = typeof p.note === "string" ? p.note.trim().slice(0, 200) || null : null;
  return { name, phone, email, consent_terms: p.consent_terms === true, consent_marketing: p.consent_marketing === true, note };
}

/** Releases the orders whose time to pay ran out: their seats go back on sale. Returns how many. */
export async function expireHolds(db: D1Database, now: Date, event?: string): Promise<number> {
  const nowIso = now.toISOString();
  const where = event ? "AND event = ?2" : "AND ?2 IS NULL";
  const due = (await db.prepare(`SELECT id FROM evt_orders WHERE status = 'reserved' AND hold_until IS NOT NULL AND hold_until <= ?1 ${where} LIMIT 200`).bind(nowIso, event ?? null).all<{ id: string }>()).results ?? [];
  if (!due.length) return 0;
  for (let i = 0; i < due.length; i += 50) {
    const ids = due.slice(i, i + 50).map((d) => d.id);
    const marks = ids.map(() => "?").join(", ");
    const [released] = await db.batch<{ customer: string }>([
      db.prepare(`UPDATE evt_tickets SET status = 'canceled' WHERE status = 'reserved' AND order_id IN (${marks}) RETURNING customer`).bind(...ids),
      db.prepare(`UPDATE evt_orders SET status = 'expired', canceled_at = ? WHERE status = 'reserved' AND id IN (${marks})`).bind(nowIso, ...ids),
    ]);
    // A card already in a wallet shows that the reservation ran out.
    for (const t of released.results ?? []) await refreshCard(db, t.customer, now);
  }
  return due.length;
}

/**
 * Reserves tickets: one order with its tickets, all or nothing. Seats are protected by the unique index on a live
 * seat, and standing places by a capacity check inside the same transaction, so two buyers never get the same place.
 * `request` (the page's id for this order) makes a repeat answer with the same order. A free order is valid at once;
 * an order from the organizer's desk can be marked paid at once.
 */
export async function reserve(
  db: D1Database,
  e: EvEvent,
  business: string,
  items: OrderItem[],
  buyer: Buyer,
  opts: { request: string | null; source: "public" | "desk"; paid?: boolean; by?: string | null },
  now: Date,
): Promise<ReserveResult> {
  if (opts.request) {
    const prev = await db.prepare("SELECT id, key, ref, status, total, event FROM evt_orders WHERE request = ?").bind(opts.request).first<{ id: string; key: string; ref: string; status: string; total: number; event: string }>();
    if (prev && prev.event === e.id) return { ok: true, order: { id: prev.id, key: prev.key, ref: prev.ref, status: prev.status, total: prev.total }, replayed: true };
    if (prev) return { ok: false, error: "bad_item" };
  }
  if (e.status === "canceled") return { ok: false, error: "canceled" };
  if (opts.source === "public") {
    if (e.status === "draft") return { ok: false, error: "not_on_sale" };
    if (e.status === "closed") return { ok: false, error: "closed" };
  }
  if (Date.parse(e.starts_at) + 6 * 3_600_000 < now.getTime()) return { ok: false, error: "over" };

  const sections = await sectionsOf(db, e.id);
  // One line per ticket: a seat, or one standing place.
  const lines: { section: Section; seat: string | null }[] = [];
  for (const it of items) {
    const sec = sections.find((s) => s.id === it.section);
    if (!sec) return { ok: false, error: "bad_item" };
    if (sec.kind === "seats") {
      if (typeof it.seat !== "string" || !it.seat) return { ok: false, error: "bad_item" };
      if (lines.some((l) => l.seat === it.seat)) return { ok: false, error: "bad_item" };
      lines.push({ section: sec, seat: it.seat });
    } else {
      const qty = Number(it.qty ?? 1);
      if (!Number.isInteger(qty) || qty < 1 || qty > 50) return { ok: false, error: "bad_item" };
      for (let i = 0; i < qty; i++) lines.push({ section: sec, seat: null });
    }
  }
  if (!lines.length) return { ok: false, error: "empty" };
  const max = opts.source === "desk" ? 50 : e.max_per_order;
  if (lines.length > max) return { ok: false, error: "too_many" };
  const seatIds = lines.map((l) => l.seat).filter((x): x is string => !!x);
  if (seatIds.length) {
    const found = (await db.prepare(`SELECT id, section FROM evt_seats WHERE event = ? AND id IN (${seatIds.map(() => "?").join(", ")})`).bind(e.id, ...seatIds).all<{ id: string; section: string }>()).results ?? [];
    for (const l of lines) if (l.seat && found.find((f) => f.id === l.seat)?.section !== l.section.id) return { ok: false, error: "bad_item" };
  }
  await expireHolds(db, now, e.id);

  const nowIso = now.toISOString();
  const total = lines.reduce((sum, l) => sum + l.section.price, 0);
  const paid = total === 0 || !!opts.paid;
  const holdUntil = paid ? null : new Date(Math.min(now.getTime() + e.hold_hours * 3_600_000, Math.max(now.getTime() + 3_600_000, Date.parse(e.starts_at)))).toISOString();
  const orderId = crypto.randomUUID();
  const orderKey = randomToken(18);
  const ref = randomCode(6).toUpperCase();
  const stmts: D1PreparedStatement[] = [
    db.prepare(
      `INSERT INTO evt_orders(id, event, business, ref, key, request, name, phone, email, status, total, tickets, hold_until, source, note, consent_terms, consent_marketing, created, paid_at, paid_by)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(orderId, e.id, business, ref, orderKey, opts.request, buyer.name, buyer.phone, buyer.email, paid ? "paid" : "reserved", total, lines.length, holdUntil, opts.source,
      buyer.note ?? null, buyer.consent_terms ? nowIso : null, buyer.consent_marketing ? 1 : 0, nowIso, paid ? nowIso : null, paid ? (opts.by ?? (total === 0 ? "free" : null)) : null),
  ];
  for (const l of lines) {
    const tid = crypto.randomUUID();
    const cid = crypto.randomUUID();
    const key = randomToken(24);
    const scan = randomToken(16);
    // phone is required and unique per business: a buyer may hold many tickets, so the ticket's own id stands in.
    stmts.push(db.prepare(
      `INSERT INTO customers(id, business, name, phone, token, stamps, target, created, card_hash, scan_code, source, evt_key, email, consent_marketing)
       VALUES(?, ?, ?, ?, ?, 0, 1, ?, ?, ?, 'evently', ?, ?, ?)`,
    ).bind(cid, business, buyer.name, `evt:${tid}`, scan, nowIso, await sha256(key), scan, key, buyer.email, buyer.consent_marketing ? 1 : 0));
    // The section is set only when there is room (standing) or the seat is for sale; otherwise it is NULL, which the
    // table refuses, and the whole order is undone. A seat already live fails on the unique seat index.
    const room = l.seat
      ? "EXISTS (SELECT 1 FROM evt_seats WHERE id = ?3 AND section = ?2 AND blocked = 0)"
      : `(SELECT COUNT(*) FROM evt_tickets WHERE section = ?2 AND ${LIVE}) < (SELECT capacity FROM evt_sections WHERE id = ?2 AND archived IS NULL)`;
    stmts.push(db.prepare(
      `INSERT INTO evt_tickets(id, order_id, event, business, section, seat, number, holder, customer, status, created)
       SELECT ?1, ?4, ?5, ?6, CASE WHEN ${room} THEN ?2 ELSE NULL END, ?3,
         CAST((SELECT COALESCE(MAX(CAST(number AS INTEGER)), 1000) + 1 FROM evt_tickets WHERE event = ?5) AS TEXT), ?7, ?8, ?9, ?10`,
    ).bind(tid, l.section.id, l.seat, orderId, e.id, business, buyer.name, cid, paid ? "valid" : "reserved", nowIso));
  }
  try {
    await db.batch(stmts);
  } catch (err) {
    const msg = String((err as Error)?.message ?? err);
    if (/evt_tickets\.seat|UNIQUE.*seat/i.test(msg)) return { ok: false, error: "seat_taken" };
    if (/NOT NULL.*evt_tickets\.section/i.test(msg)) return { ok: false, error: seatIds.length ? "seat_taken" : "sold_out" };
    if (opts.request && /evt_orders\.request|UNIQUE.*request/i.test(msg)) {
      // The same order came twice at once: answer with the one that was made.
      const prev = await db.prepare("SELECT id, key, ref, status, total FROM evt_orders WHERE request = ?").bind(opts.request).first<{ id: string; key: string; ref: string; status: string; total: number }>();
      if (prev) return { ok: true, order: prev, replayed: true };
    }
    throw err;
  }
  return { ok: true, order: { id: orderId, key: orderKey, ref, status: paid ? "paid" : "reserved", total } };
}

export type OrderRow = {
  id: string; ref: string; key: string; name: string; phone: string; email: string | null; status: string; total: number; tickets: number;
  hold_until: string | null; source: string; note: string | null; consent_marketing: number; created: string; paid_at: string | null; entered: number; seats: string | null;
};

/** The orders of an event, newest first; `q` finds by name, phone or order number. */
export async function listOrders(db: D1Database, event: string, status: string | null, q: string | null): Promise<OrderRow[]> {
  const like = q ? `%${q.replace(/[%_]/g, "")}%` : null;
  return (await db.prepare(
    `SELECT o.id, o.ref, o.key, o.name, o.phone, o.email, o.status, o.total, o.tickets, o.hold_until, o.source, o.note, o.consent_marketing, o.created, o.paid_at,
       (SELECT COUNT(*) FROM evt_tickets t WHERE t.order_id = o.id AND t.entered IS NOT NULL AND t.status = 'valid') AS entered,
       (SELECT group_concat(CASE WHEN x.id IS NULL THEN s.name ELSE s.name || ' ' || x.row_label || '-' || x.seat_no END, ', ')
          FROM evt_tickets t JOIN evt_sections s ON s.id = t.section LEFT JOIN evt_seats x ON x.id = t.seat WHERE t.order_id = o.id) AS seats
     FROM evt_orders o WHERE o.event = ?1 AND (?2 IS NULL OR o.status = ?2)
       AND (?3 IS NULL OR o.name LIKE ?3 OR o.phone LIKE ?3 OR o.ref LIKE ?3)
     ORDER BY o.created DESC LIMIT 500`,
  ).bind(event, status, like).all<OrderRow>()).results ?? [];
}

export type TicketRow = { id: string; number: string; holder: string; status: string; entered: string | null; section: string; section_name: string; row_label: string | null; seat_no: number | null; key: string | null; price: number };

export async function ticketsOfOrder(db: D1Database, orderId: string): Promise<TicketRow[]> {
  return (await db.prepare(
    `SELECT t.id, t.number, t.holder, t.status, t.entered, t.section, s.name AS section_name, x.row_label, x.seat_no, c.evt_key AS key, s.price
     FROM evt_tickets t JOIN evt_sections s ON s.id = t.section LEFT JOIN evt_seats x ON x.id = t.seat LEFT JOIN customers c ON c.id = t.customer
     WHERE t.order_id = ? ORDER BY s.position, x.ri, x.si, t.number`,
  ).bind(orderId).all<TicketRow>()).results ?? [];
}

export type BuyerOrder = { order: OrderRow & { event: string }; event: EvEvent; business: { id: string; name: string; color: string }; tickets: TicketRow[]; lang: string };

/** A buyer's order page (/o/<key>). Expired holds are released first, so the page shows the truth. */
export async function orderByKey(db: D1Database, key: string, now: Date): Promise<BuyerOrder | null> {
  if (!key || key.length > 40) return null;
  const head = await db.prepare("SELECT id, event, business FROM evt_orders WHERE key = ?").bind(key).first<{ id: string; event: string; business: string }>();
  if (!head) return null;
  await expireHolds(db, now, head.event);
  const order = await db.prepare(
    `SELECT o.id, o.event, o.ref, o.key, o.name, o.phone, o.email, o.status, o.total, o.tickets, o.hold_until, o.source, o.note, o.consent_marketing, o.created, o.paid_at, 0 AS entered, NULL AS seats
     FROM evt_orders o WHERE o.id = ?`,
  ).bind(head.id).first<OrderRow & { event: string }>();
  const event = await db.prepare(`SELECT ${EVENT_COLS} FROM evt_events WHERE id = ?`).bind(head.event).first<EvEvent>();
  const business = await db.prepare("SELECT id, name, color FROM businesses WHERE id = ? AND archived IS NULL").bind(head.business).first<{ id: string; name: string; color: string }>();
  if (!order || !event || !business) return null;
  return { order, event, business, tickets: await ticketsOfOrder(db, order.id), lang: await evLangOf(db, business) };
}

async function orderOf(db: D1Database, business: string, id: string) {
  return db.prepare("SELECT id, event, key, ref, name, email, status, total, tickets FROM evt_orders WHERE id = ? AND business = ?").bind(id, business)
    .first<{ id: string; event: string; key: string; ref: string; name: string; email: string | null; status: string; total: number; tickets: number }>();
}

async function refreshOrderCards(db: D1Database, orderId: string, now: Date) {
  const ts = (await db.prepare("SELECT customer FROM evt_tickets WHERE order_id = ?").bind(orderId).all<{ customer: string }>()).results ?? [];
  for (const t of ts) await refreshCard(db, t.customer, now);
}

async function refreshTickets(db: D1Database, event: string, now: Date) {
  const ts = (await db.prepare(`SELECT customer FROM evt_tickets WHERE event = ? AND ${LIVE}`).bind(event).all<{ customer: string }>()).results ?? [];
  for (const t of ts) await refreshCard(db, t.customer, now);
}

/** A short message on the ticket cards of an order (wallet notification), and by email when there is one. */
async function tellOrder(db: D1Database, env: MailEnv, b: EvBusiness, orderId: string, text: string, now: Date, tag: string, email: string | null, link?: { text: string; href: string }) {
  const nowIso = now.toISOString();
  const ts = (await db.prepare("SELECT t.customer, c.google_wallet FROM evt_tickets t JOIN customers c ON c.id = t.customer WHERE t.order_id = ?").bind(orderId).all<{ customer: string; google_wallet: string | null }>()).results ?? [];
  for (const t of ts) {
    await db.prepare("UPDATE customers SET lib_msg = ?, lib_msg_at = ? WHERE id = ?").bind(text, nowIso, t.customer).run();
    if (t.google_wallet) {
      await db.prepare("INSERT OR IGNORE INTO wallet_outbox(id, business, customer, kind, not_before, created) VALUES(?, ?, ?, 'lib', ?, ?)")
        .bind(`evt:${tag}:${t.customer}`, b.id, t.customer, nowIso, nowIso).run();
    }
    await refreshCard(db, t.customer, now);
  }
  if (email && mailReady(env)) await sendMail(env, simpleMail(email, b.name, [text], [], link)).catch(() => false);
}

/** The organizer marks an order paid: its tickets become valid. A released order is reserved again if its places are free. */
export async function markPaid(db: D1Database, env: MailEnv, b: EvBusiness, id: string, by: string, now: Date, origin?: string): Promise<"ok" | "already" | "not_found" | "taken"> {
  const o = await orderOf(db, b.id, id);
  if (!o) return "not_found";
  if (o.status === "paid") return "already";
  if (o.status === "canceled") return "not_found";
  const nowIso = now.toISOString();
  if (o.status === "expired") {
    // The money came after the hold ran out: take the places back, if nobody took them meanwhile.
    try {
      await db.batch([
        db.prepare("UPDATE evt_tickets SET status = 'valid' WHERE order_id = ? AND status = 'canceled'").bind(id),
        db.prepare("UPDATE evt_orders SET status = 'paid', paid_at = ?, paid_by = ?, hold_until = NULL, canceled_at = NULL WHERE id = ?").bind(nowIso, by, id),
      ]);
    } catch {
      return "taken";
    }
    // Standing places may have been sold meanwhile: check the capacity after the fact and undo when over.
    const over = await db.prepare(
      `SELECT 1 AS x FROM evt_sections s WHERE s.kind = 'ga' AND s.id IN (SELECT section FROM evt_tickets WHERE order_id = ?1)
         AND (SELECT COUNT(*) FROM evt_tickets t WHERE t.section = s.id AND t.status IN ('reserved', 'valid')) > s.capacity LIMIT 1`,
    ).bind(id).first();
    if (over) {
      await db.batch([
        db.prepare("UPDATE evt_tickets SET status = 'canceled' WHERE order_id = ?").bind(id),
        db.prepare("UPDATE evt_orders SET status = 'expired', paid_at = NULL, paid_by = NULL, canceled_at = ? WHERE id = ?").bind(nowIso, id),
      ]);
      return "taken";
    }
  } else {
    await db.batch([
      db.prepare("UPDATE evt_tickets SET status = 'valid' WHERE order_id = ? AND status = 'reserved'").bind(id),
      db.prepare("UPDATE evt_orders SET status = 'paid', paid_at = ?, paid_by = ?, hold_until = NULL WHERE id = ? AND status = 'reserved'").bind(nowIso, by, id),
    ]);
  }
  const e = await db.prepare(`SELECT ${EVENT_COLS} FROM evt_events WHERE id = ?`).bind(o.event).first<EvEvent>();
  const lang = await evLangOf(db, b);
  const w = evWords(lang);
  if (e) await tellOrder(db, env, b, id, `${w.paidTitle} ${e.title} · ${whenText(e, lang)}`, now, `paid:${id}`, o.email, origin ? { text: w.openTicket, href: `${origin}/o/${o.key}` } : undefined);
  return "ok";
}

/** Cancels an order: its places go back on sale and the cards say so. `why`: the organizer, or the whole event. */
export async function cancelOrder(db: D1Database, env: MailEnv, b: EvBusiness, id: string, now: Date, why: "desk" | "event" = "desk"): Promise<"ok" | "not_found"> {
  const o = await orderOf(db, b.id, id);
  if (!o || o.status === "canceled") return "not_found";
  const nowIso = now.toISOString();
  await db.batch([
    db.prepare("UPDATE evt_tickets SET status = 'canceled' WHERE order_id = ?").bind(id),
    db.prepare("UPDATE evt_orders SET status = 'canceled', canceled_at = ? WHERE id = ?").bind(nowIso, id),
  ]);
  const e = await db.prepare(`SELECT ${EVENT_COLS} FROM evt_events WHERE id = ?`).bind(o.event).first<EvEvent>();
  if (e && o.status !== "expired") {
    const lang = await evLangOf(db, b);
    const w = evWords(lang);
    const text = why === "event" ? `${w.eventCanceled}: ${e.title} · ${whenText(e, lang)}` : `${w.order} ${o.ref}: ${w.canceled} · ${e.title}`;
    await tellOrder(db, env, b, id, text, now, `cancel:${id}`, o.email);
  } else {
    await refreshOrderCards(db, id, now);
  }
  return "ok";
}

/** Changes the name on one ticket (a friend comes instead). */
export async function renameTicket(db: D1Database, business: string, id: string, holder: string, now: Date): Promise<boolean> {
  const name = holder.replace(/\s+/g, " ").trim().slice(0, 60);
  if (name.length < 2) return false;
  const t = await db.prepare("UPDATE evt_tickets SET holder = ? WHERE id = ? AND business = ? RETURNING customer").bind(name, id, business).first<{ customer: string }>();
  if (!t) return false;
  await db.prepare("UPDATE customers SET name = ? WHERE id = ?").bind(name, t.customer).run();
  await refreshCard(db, t.customer, now);
  return true;
}

// ---- The door ----

export type DoorAnswer = {
  result: DoorResult; replayed?: boolean;
  ticket?: { number: string; holder: string; section: string; seat: string | null; entered: string | null; order_ref: string };
  counts: { entered: number; valid: number };
};

/** What the door's camera read: "perkly:<code>", the ticket page link (/tk/<key>), the key itself, or a ticket number. */
function codeOf(raw: string): { scan?: string; key?: string; number?: string } {
  const t = raw.trim();
  const m = /^perkly:([A-Za-z0-9_-]{8,64})$/.exec(t);
  if (m) return { scan: m[1] };
  const u = /\/tk\/([A-Za-z0-9_-]{16,64})(?:[/?#]|$)/.exec(t);
  if (u) return { key: u[1] };
  if (/^\d{4,7}$/.test(t)) return { number: t };
  if (/^[A-Za-z0-9_-]{16,64}$/.test(t)) return { scan: t, key: t };
  return {};
}

async function doorCounts(db: D1Database, event: string) {
  const r = await db.prepare("SELECT COUNT(*) AS valid, COUNT(entered) AS entered FROM evt_tickets WHERE event = ? AND status = 'valid'").bind(event).first<{ valid: number; entered: number }>();
  return { entered: r?.entered ?? 0, valid: r?.valid ?? 0 };
}

/**
 * Checks a ticket in at the door, once. `scanId` is the door's id for this scan: a repeat (a lost answer) gets the
 * same answer and is not counted twice. A ticket of another event of the same organizer is refused, as is a ticket
 * not paid or canceled; a ticket that already came in says when.
 */
export async function doorScan(db: D1Database, business: string, event: string, raw: string, scanId: string, by: string | null, now: Date): Promise<DoorAnswer> {
  const nowIso = now.toISOString();
  const prev = await db.prepare("SELECT ticket, result FROM evt_scans WHERE id = ? AND business = ?").bind(scanId, business).first<{ ticket: string | null; result: DoorResult }>();
  const c = codeOf(raw);
  type Hit = { id: string; event: string; number: string; holder: string; status: string; entered: string | null; section_name: string; row_label: string | null; seat_no: number | null; order_ref: string };
  const pick = `SELECT t.id, t.event, t.number, t.holder, t.status, t.entered, s.name AS section_name, x.row_label, x.seat_no, o.ref AS order_ref
     FROM evt_tickets t JOIN evt_sections s ON s.id = t.section LEFT JOIN evt_seats x ON x.id = t.seat JOIN evt_orders o ON o.id = t.order_id`;
  let hit: Hit | null = null;
  if (prev?.ticket) hit = await db.prepare(`${pick} WHERE t.id = ?`).bind(prev.ticket).first<Hit>();
  else if (c.number) hit = await db.prepare(`${pick} WHERE t.event = ? AND t.number = ? AND t.business = ?`).bind(event, c.number, business).first<Hit>();
  else if (c.scan || c.key) {
    hit = await db.prepare(`${pick} JOIN customers cu ON cu.id = t.customer WHERE t.business = ?1 AND (cu.scan_code = ?2 OR cu.evt_key = ?3) LIMIT 1`)
      .bind(business, c.scan ?? "-", c.key ?? "-").first<Hit>();
  }
  const show = (h: Hit, entered: string | null) => ({ number: h.number, holder: h.holder, section: h.section_name, seat: h.row_label ? `${h.row_label}-${h.seat_no}` : null, entered, order_ref: h.order_ref });
  if (prev) return { result: prev.result, replayed: true, ...(hit ? { ticket: show(hit, hit.entered) } : {}), counts: await doorCounts(db, event) };

  let result: DoorResult;
  let entered = hit?.entered ?? null;
  if (!hit) result = "unknown";
  else if (hit.event !== event) result = "other_event";
  else if (hit.status === "canceled") result = "canceled";
  else if (hit.status !== "valid") result = "unpaid";
  else if (hit.entered) result = "already";
  else {
    // Only one door wins a ticket: the update counts only if nobody marked it first.
    const r = await db.prepare("UPDATE evt_tickets SET entered = ? WHERE id = ? AND entered IS NULL AND status = 'valid'").bind(nowIso, hit.id).run();
    if (r.meta.changes) { result = "ok"; entered = nowIso; } else {
      result = "already";
      entered = (await db.prepare("SELECT entered FROM evt_tickets WHERE id = ?").bind(hit.id).first<{ entered: string | null }>())?.entered ?? null;
    }
  }
  await db.prepare("INSERT OR IGNORE INTO evt_scans(id, event, business, ticket, result, at, by) VALUES(?, ?, ?, ?, ?, ?, ?)")
    .bind(scanId, event, business, hit?.id ?? null, result, nowIso, by).run();
  return { result, ...(hit ? { ticket: show(hit, entered) } : {}), counts: await doorCounts(db, event) };
}

/** Lets a ticket in again (marked by mistake). */
export async function undoEntry(db: D1Database, business: string, ticket: string): Promise<boolean> {
  const r = await db.prepare("UPDATE evt_tickets SET entered = NULL WHERE id = ? AND business = ?").bind(ticket, business).run();
  return !!r.meta.changes;
}

// ---- The audience ----

export type AudienceRow = { number: string; holder: string; section: string; seat: string | null; status: string; entered: string | null; order_ref: string; buyer: string; phone: string; email: string | null; marketing: number; price: number };

export async function audience(db: D1Database, event: string): Promise<AudienceRow[]> {
  return (await db.prepare(
    `SELECT t.number, t.holder, s.name AS section, CASE WHEN x.id IS NULL THEN NULL ELSE x.row_label || '-' || x.seat_no END AS seat, t.status, t.entered,
       o.ref AS order_ref, o.name AS buyer, o.phone, o.email, o.consent_marketing AS marketing, s.price
     FROM evt_tickets t JOIN evt_sections s ON s.id = t.section LEFT JOIN evt_seats x ON x.id = t.seat JOIN evt_orders o ON o.id = t.order_id
     WHERE t.event = ? AND t.status IN ('reserved', 'valid') ORDER BY s.position, x.ri, x.si, t.number LIMIT 20000`,
  ).bind(event).all<AudienceRow>()).results ?? [];
}

/** The audience as a CSV file (opens in Excel with Hebrew intact). Cells that start like a formula are made text. */
export function audienceCsv(rows: AudienceRow[], lang: string): string {
  const w = evWords(lang);
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = [w.number, w.holder, lang === "en" ? "Section" : lang === "ar" ? "القسم" : "אזור", w.seat, lang === "en" ? "Status" : lang === "ar" ? "الحالة" : "מצב", w.used, w.order,
    lang === "en" ? "Buyer" : lang === "ar" ? "المشتري" : "מזמין", w.phone, "Email", lang === "en" ? "News OK" : lang === "ar" ? "موافقة على التحديثات" : "אישור עדכונים", lang === "en" ? "Price" : lang === "ar" ? "السعر" : "מחיר"];
  const lines = rows.map((r) => [r.number, r.holder, r.section, r.seat ?? "", r.status === "valid" ? w.valid : w.reserved, r.entered ? r.entered.slice(0, 16).replace("T", " ") : "", r.order_ref, r.buyer, r.phone, r.email ?? "", r.marketing ? "✓" : "", (r.price / 100).toFixed(2)].map(cell).join(","));
  return "﻿" + [head.map(cell).join(","), ...lines].join("\r\n");
}

// ---- The ticket card ----

export type TicketCard = {
  ticket: { id: string; number: string; holder: string; status: string; entered: string | null; scan_code: string; key: string };
  section: { name: string; color: string; price: number }; seat: { row_label: string; seat_no: number } | null;
  event: EvEvent; business: { id: string; name: string; color: string }; order: { ref: string; key: string; status: string }; lang: string;
};

async function cardWhere(db: D1Database, where: string, value: string): Promise<TicketCard | null> {
  const r = await db.prepare(
    `SELECT t.id, t.number, t.holder, t.status, t.entered, c.scan_code, c.evt_key, s.name AS s_name, s.color AS s_color, s.price AS s_price, x.row_label, x.seat_no,
       t.event AS e_id, o.ref AS o_ref, o.key AS o_key, o.status AS o_status, b.id AS b_id, b.name AS b_name, b.color AS b_color
     FROM evt_tickets t JOIN customers c ON c.id = t.customer JOIN evt_sections s ON s.id = t.section LEFT JOIN evt_seats x ON x.id = t.seat
       JOIN evt_orders o ON o.id = t.order_id JOIN businesses b ON b.id = t.business
     WHERE ${where} AND b.archived IS NULL`,
  ).bind(value).first<{ id: string; number: string; holder: string; status: string; entered: string | null; scan_code: string; evt_key: string; s_name: string; s_color: string; s_price: number; row_label: string | null; seat_no: number | null; e_id: string; o_ref: string; o_key: string; o_status: string; b_id: string; b_name: string; b_color: string }>();
  if (!r) return null;
  const event = await db.prepare(`SELECT ${EVENT_COLS} FROM evt_events WHERE id = ?`).bind(r.e_id).first<EvEvent>();
  if (!event) return null;
  const business = { id: r.b_id, name: r.b_name, color: r.b_color };
  return {
    ticket: { id: r.id, number: r.number, holder: r.holder, status: r.status, entered: r.entered, scan_code: r.scan_code, key: r.evt_key },
    section: { name: r.s_name, color: r.s_color, price: r.s_price },
    seat: r.row_label !== null && r.seat_no !== null ? { row_label: r.row_label, seat_no: r.seat_no } : null,
    event, business, order: { ref: r.o_ref, key: r.o_key, status: r.o_status }, lang: await evLangOf(db, business),
  };
}

export const ticketByKey = (db: D1Database, key: string) => (key && key.length <= 64 ? cardWhere(db, "c.evt_key = ?", key) : Promise.resolve(null));
export const ticketByCustomer = (db: D1Database, customer: string) => cardWhere(db, "t.customer = ?", customer);

/** The ticket's state in a word for the card: valid, waiting for payment, canceled, or already in. */
function stateWord(card: TicketCard): string {
  const w = evWords(card.lang);
  if (card.ticket.status === "canceled") return card.event.status === "canceled" ? w.eventCanceled : w.canceled;
  if (card.ticket.status === "reserved") return w.reserved;
  if (card.ticket.entered) return w.used;
  return w.valid;
}

/** The Google pass: the event and the seat on the front, the ticket page as a link. */
export async function evGoogle(db: D1Database, customerId: string, origin?: string | null) {
  const card = await ticketByCustomer(db, customerId);
  if (!card) return {};
  const seat = seatText(card.lang, card.section.name, card.seat);
  const face = ticketFace(card.event, seat, card.ticket.status, card.lang);
  return {
    face,
    extraLinks: origin ? [{ id: "ticket", uri: `${origin}/tk/${card.ticket.key}`, description: evWords(card.lang).openTicket }] : [],
  };
}

const w3c = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/** The Apple pass: an event ticket with the event, the date, the seat and the holder, and the QR the door scans. */
export async function evApple(db: D1Database, customerId: string, origin: string) {
  const card = await ticketByCustomer(db, customerId);
  if (!card) return null;
  const w = evWords(card.lang);
  const e = card.event;
  const ar = card.lang === "ar";
  const lab = (s: string) => (ar ? {} : { label: s });
  const msg = await db.prepare("SELECT lib_msg, lib_msg_at FROM customers WHERE id = ?").bind(customerId).first<{ lib_msg: string | null; lib_msg_at: string | null }>();
  const now = Date.now();
  const recent = msg?.lib_msg && msg.lib_msg_at && now - Date.parse(msg.lib_msg_at) < 14 * 86_400_000 ? msg.lib_msg : null;
  const start = Date.parse(e.starts_at);
  const page = `${origin}/tk/${card.ticket.key}`;
  const link = (k: string, label: string, url: string) => ({ key: k, label, value: url, attributedValue: `<a href="${url.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">${label.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</a>` });
  const state = stateWord(card);
  const valid = card.ticket.status === "valid";
  return {
    organizer: card.business.name,
    description: `${card.business.name} · ${e.title}`.slice(0, 120),
    top: {
      relevantDate: w3c(start),
      relevantDates: [{ startDate: w3c(start - 4 * 3_600_000), endDate: w3c(start + 4 * 3_600_000) }],
      ...(e.status === "canceled" || card.ticket.status === "canceled" ? { voided: true } : {}),
      // The door scans the code only on a ticket that is paid; until then the card shows how to finish the order.
      barcodes: valid
        ? [{ format: "PKBarcodeFormatQR", message: "perkly:" + card.ticket.scan_code, messageEncoding: "iso-8859-1", altText: `${w.number} ${card.ticket.number}` }]
        : [{ format: "PKBarcodeFormatQR", message: `${origin}/o/${card.order.key}`, messageEncoding: "iso-8859-1", altText: state }],
    },
    body: {
      headerFields: [{ key: "when", ...lab(w.when), value: `${e.date.slice(8, 10)}.${e.date.slice(5, 7)} · ${e.time}`, changeMessage: "%@", textAlignment: "PKTextAlignmentRight" }],
      primaryFields: [{ key: "event", ...lab(w.event), value: e.title.slice(0, 40), changeMessage: "%@" }],
      secondaryFields: [
        { key: "section", ...lab(card.seat ? card.section.name : w.ticket), value: card.seat ? `${w.row} ${card.seat.row_label} · ${w.seat} ${card.seat.seat_no}` : card.section.name, changeMessage: "%@" },
        { key: "state", ...lab(w.number), value: valid && !card.ticket.entered ? card.ticket.number : state, changeMessage: "%@", textAlignment: "PKTextAlignmentRight" },
      ],
      auxiliaryFields: [
        { key: "holder", ...lab(w.holder), value: card.ticket.holder.slice(0, 40) },
        ...(e.venue ? [{ key: "venue", ...lab(w.where), value: e.venue.slice(0, 40) }] : []),
        ...(e.doors ? [{ key: "doors", ...lab(w.doors), value: e.doors, textAlignment: "PKTextAlignmentRight" }] : []),
      ],
      backFields: [
        ...(recent ? [{ key: "message", label: card.business.name, value: recent, changeMessage: "%@" }] : []),
        link("ticket", w.openTicket, page),
        { key: "whenBack", label: w.when, value: whenText(e, card.lang) },
        ...(e.venue || e.address ? [{ key: "where", label: w.where, value: [e.venue, e.address].filter(Boolean).join(", ") }] : []),
        { key: "seatBack", label: w.ticket, value: `${seatText(card.lang, card.section.name, card.seat)} · ${money(card.section.price, card.lang)}` },
        { key: "orderBack", label: w.order, value: card.order.ref },
        ...(!valid && card.ticket.status === "reserved" ? [{ key: "pay", label: w.howToPay, value: e.pay_note || w.notValidYet }] : []),
        ...(e.about ? [{ key: "about", label: w.event, value: e.about }] : []),
        { key: "by", label: w.organizer, value: `${card.business.name} · Evently by Perkly` },
      ],
    },
  };
}

/** Releases expired holds of every event (the scheduled job). */
export async function runEventlyJobs(db: D1Database, now: Date): Promise<void> {
  await expireHolds(db, now);
}
