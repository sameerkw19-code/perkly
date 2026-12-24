// Perkly Travel on the server: trips and their passengers, the trip PDF, messages, reminders and clean-up.
// A passenger is a customers row of the agency (program 'travel') with a trip and a private key. The key is also
// the card secret (card_hash = sha256(key)), so the wallet routes and the trip page share one link: /t/<key>.
import { randomToken, sha256 } from "./crypto";
import { liveDesign } from "./designs";
import { cardLang } from "../design";
import { refreshCard } from "./events";
import { mailReady, sendMail, simpleMail, type MailEnv } from "./mailer";
import { israelDate } from "../library";
import {
  cleanReminder, currentLeg, defaultReminders, fillTravelText, FILE_KEEP_DAYS, legs, legTime, reminderTime, REMINDER_WINDOW_MS, showDate,
  travelFace, travelWords, tripEnd, tripMatches, type PassengerInput, type Reminder, type TravelFilter, type Trip, type TripInput,
} from "../travel";
import { crmWords } from "../travel-crm";

export type Agency = { id: string; name: string; color: string; reward: string; travel_phone: string | null };

export type Passenger = { id: string; name: string; email: string | null; trip_key: string; trip_sent: string | null; google_wallet: string | null; apple: number };

const TRIP_COLS = "id, ref, dest, out_flight, out_from, out_to, out_date, out_time, ret_flight, ret_from, ret_to, ret_date, ret_time, hotel, notes, file";

export async function agencyById(db: D1Database, id: string): Promise<Agency | null> {
  return db.prepare("SELECT id, name, color, reward, travel_phone FROM businesses WHERE id = ? AND program = 'travel' AND archived IS NULL").bind(id).first<Agency>();
}

/** The agency's card language (Hebrew, Arabic or English): its messages and pass texts follow it. */
export async function agencyLang(db: D1Database, a: Agency): Promise<string> {
  return cardLang(await liveDesign(db, a));
}

/** Trips of the agency with their passengers. `when`: upcoming (not ended yet), past, or all. */
export async function listTrips(db: D1Database, business: string, when: "upcoming" | "past" | "all", today: string): Promise<(Trip & { passengers: Passenger[]; file_name: string | null })[]> {
  const cond = when === "upcoming" ? "AND COALESCE(t.ret_date, t.out_date) >= ?2" : when === "past" ? "AND COALESCE(t.ret_date, t.out_date) < ?2" : "AND ?2 = ?2";
  const order = when === "past" ? "t.out_date DESC" : "t.out_date, t.out_time";
  const trips = (await db
    .prepare(`SELECT ${TRIP_COLS.split(", ").map((c) => "t." + c).join(", ")}, f.name AS file_name FROM trips t LEFT JOIN trip_files f ON f.id = t.file
       WHERE t.business = ?1 AND t.archived IS NULL ${cond} ORDER BY ${order} LIMIT 300`)
    .bind(business, today)
    .all<Trip & { file_name: string | null }>()).results ?? [];
  if (!trips.length) return [];
  const people = (await db
    .prepare(`SELECT c.id, c.name, c.email, c.trip_key, c.trip_sent, c.google_wallet, c.trip,
         (SELECT COUNT(*) FROM apple_registrations r WHERE r.serial = c.id) AS apple
       FROM customers c WHERE c.business = ? AND c.archived IS NULL AND c.trip IS NOT NULL ORDER BY c.created`)
    .bind(business)
    .all<Passenger & { trip: string }>()).results ?? [];
  return trips.map((t) => ({ ...t, passengers: people.filter((p) => p.trip === t.id).map((p) => ({ id: p.id, name: p.name, email: p.email, trip_key: p.trip_key, trip_sent: p.trip_sent, google_wallet: p.google_wallet, apple: p.apple })) }));
}

export async function tripById(db: D1Database, business: string, id: unknown): Promise<Trip | null> {
  if (typeof id !== "string" || !id) return null;
  return db.prepare(`SELECT ${TRIP_COLS} FROM trips WHERE id = ? AND business = ? AND archived IS NULL`).bind(id, business).first<Trip>();
}

/**
 * Creates or changes a trip and its passengers. Passengers sent with an id keep their card (and its key);
 * new ones get a card; those left out are removed. Every passenger's wallet card is refreshed.
 */
export async function saveTrip(db: D1Database, business: string, id: string | null, t: TripInput, passengers: PassengerInput[], now: Date): Promise<string> {
  const nowIso = now.toISOString();
  const tripId = id ?? crypto.randomUUID();
  const values = [t.ref, t.dest, t.out_flight, t.out_from, t.out_to, t.out_date, t.out_time, t.ret_flight, t.ret_from, t.ret_to, t.ret_date, t.ret_time, t.hotel, t.notes];
  const stmts: D1PreparedStatement[] = [
    id
      ? db.prepare(`UPDATE trips SET ref = ?, dest = ?, out_flight = ?, out_from = ?, out_to = ?, out_date = ?, out_time = ?, ret_flight = ?, ret_from = ?, ret_to = ?,
           ret_date = ?, ret_time = ?, hotel = ?, notes = ?, updated = ? WHERE id = ? AND business = ?`).bind(...values, nowIso, tripId, business)
      : db.prepare(`INSERT INTO trips(id, business, ref, dest, out_flight, out_from, out_to, out_date, out_time, ret_flight, ret_from, ret_to, ret_date, ret_time, hotel, notes, created, updated)
           VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tripId, business, ...values, nowIso, nowIso),
  ];
  const existing = id
    ? (await db.prepare("SELECT id FROM customers WHERE business = ? AND trip = ? AND archived IS NULL").bind(business, tripId).all<{ id: string }>()).results.map((r) => r.id)
    : [];
  const keep = new Set(passengers.map((p) => p.id).filter((x): x is string => !!x && existing.includes(x)));
  for (const gone of existing.filter((x) => !keep.has(x))) {
    stmts.push(db.prepare("UPDATE customers SET archived = ? WHERE id = ? AND business = ?").bind(nowIso, gone, business));
  }
  const touched: string[] = [];
  for (const p of passengers) {
    if (p.id && keep.has(p.id)) {
      stmts.push(db.prepare("UPDATE customers SET name = ?, email = ? WHERE id = ? AND business = ?").bind(p.name, p.email, p.id, business));
      touched.push(p.id);
      continue;
    }
    const cid = crypto.randomUUID();
    const key = randomToken(24);
    const scan = randomToken(16);
    // phone is required and unique per business: a passenger has none here, so the card's own id stands in.
    stmts.push(db.prepare(
      `INSERT INTO customers(id, business, name, phone, token, stamps, target, created, card_hash, scan_code, source, trip, trip_key, email)
       VALUES(?, ?, ?, ?, ?, 0, 1, ?, ?, ?, 'travel', ?, ?, ?)`,
    ).bind(cid, business, p.name, `trip:${cid}`, scan, nowIso, await sha256(key), scan, tripId, key, p.email));
    touched.push(cid);
  }
  await db.batch(stmts);
  if (id) for (const c of touched) await refreshCard(db, c, now);
  return tripId;
}

/** Removes a trip: its passengers' cards and its PDF. */
export async function removeTrip(db: D1Database, business: string, id: string, now: Date): Promise<boolean> {
  const t = await tripById(db, business, id);
  if (!t) return false;
  await db.batch([
    db.prepare("UPDATE trips SET archived = ?, file = NULL WHERE id = ? AND business = ?").bind(now.toISOString(), id, business),
    db.prepare("UPDATE customers SET archived = ? WHERE business = ? AND trip = ? AND archived IS NULL").bind(now.toISOString(), business, id),
    ...(t.file ? fileDeletes(db, t.file) : []),
  ]);
  return true;
}

// ---- The trip PDF ----

export const FILE_MAX = 8 * 1024 * 1024;
const PART = 1_500_000;

function fileDeletes(db: D1Database, file: string): D1PreparedStatement[] {
  return [db.prepare("DELETE FROM trip_file_parts WHERE file = ?").bind(file), db.prepare("DELETE FROM trip_files WHERE id = ?").bind(file)];
}

/** Whether the bytes are a PDF (by its first bytes, not the name the browser sent). */
export function isPdf(bytes: Uint8Array): boolean {
  return bytes.length > 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
}

/** Puts the trip's PDF (replacing the earlier one). The passengers' cards show the link from now on. */
export async function putFile(db: D1Database, business: string, trip: Trip, name: string, bytes: Uint8Array, now: Date): Promise<string> {
  const id = crypto.randomUUID();
  const parts = Math.ceil(bytes.length / PART);
  const stmts: D1PreparedStatement[] = [
    db.prepare("INSERT INTO trip_files(id, business, trip, name, bytes, parts, created) VALUES(?, ?, ?, ?, ?, ?, ?)").bind(id, business, trip.id, name.slice(0, 120), bytes.length, parts, now.toISOString()),
  ];
  for (let i = 0; i < parts; i++) stmts.push(db.prepare("INSERT INTO trip_file_parts(file, idx, data) VALUES(?, ?, ?)").bind(id, i, bytes.slice(i * PART, (i + 1) * PART)));
  stmts.push(db.prepare("UPDATE trips SET file = ?, updated = ? WHERE id = ?").bind(id, now.toISOString(), trip.id));
  if (trip.file) stmts.push(...fileDeletes(db, trip.file));
  await db.batch(stmts);
  return id;
}

export async function dropFile(db: D1Database, trip: Trip, now: Date): Promise<void> {
  if (!trip.file) return;
  await db.batch([db.prepare("UPDATE trips SET file = NULL, updated = ? WHERE id = ?").bind(now.toISOString(), trip.id), ...fileDeletes(db, trip.file)]);
}

export async function readFile(db: D1Database, file: string): Promise<{ name: string; bytes: Uint8Array<ArrayBuffer> } | null> {
  const f = await db.prepare("SELECT name, bytes, parts FROM trip_files WHERE id = ?").bind(file).first<{ name: string; bytes: number; parts: number }>();
  if (!f) return null;
  const rows = (await db.prepare("SELECT idx, data FROM trip_file_parts WHERE file = ? ORDER BY idx").bind(file).all<{ idx: number; data: ArrayBuffer }>()).results ?? [];
  if (rows.length !== f.parts) return null;
  const out = new Uint8Array(new ArrayBuffer(f.bytes));
  let at = 0;
  for (const r of rows) {
    const part = new Uint8Array(r.data);
    out.set(part, at);
    at += part.length;
  }
  return { name: f.name, bytes: out };
}

// ---- The passenger's side ----

/** A flight of the passenger, with what the flight data says now (client files only). */
export type CardFlight = {
  id: string; leg: string; ident: string; dep_date: string; dep_time: string | null; from_code: string | null; to_code: string | null; arr_date: string | null; arr_time: string | null;
  status: string; dep_sched: string | null; dep_est: string | null; dep_act: string | null; arr_sched: string | null; arr_est: string | null; arr_act: string | null; dep_utc: string | null;
  dep_terminal: string | null; dep_gate: string | null; arr_terminal: string | null; arr_gate: string | null; baggage: string | null;
};

export type TravelCard = { passenger: { id: string; name: string; business: string; scan_code: string }; trip: Trip; agency: Agency; lang: string; flights: CardFlight[] };

/** A flight's departure as the card shows it: the best time known now (actual, estimated, scheduled, typed). */
export const cardDepTime = (f: CardFlight) => (f.dep_act ?? f.dep_est ?? f.dep_sched)?.slice(11, 16) ?? f.dep_time;
export const cardDepDate = (f: CardFlight) => (f.dep_act ?? f.dep_est ?? f.dep_sched)?.slice(0, 10) ?? f.dep_date;

/** The flight the card shows now: the first one that hasn't left more than three hours ago (else the last). */
export function currentFlight(flights: CardFlight[], now: Date): CardFlight | null {
  if (!flights.length) return null;
  for (const f of flights) {
    if (f.status === "canceled") continue;
    const left = f.dep_utc ? Date.parse(f.dep_utc) : Date.parse(`${f.dep_date}T${f.dep_time ?? "12:00"}:00Z`) - 2 * 3_600_000;
    if (now.getTime() < left + 3 * 3_600_000) return f;
  }
  return flights[flights.length - 1];
}

/** The passenger's card by their key (the trip page, the PDF and the wallet passes). */
export async function cardByKey(db: D1Database, key: string): Promise<TravelCard | null> {
  if (!key || key.length > 100) return null;
  const c = await db
    .prepare("SELECT c.id, c.name, c.business, c.scan_code, c.trip, c.trv_person FROM customers c JOIN businesses b ON b.id = c.business WHERE c.trip_key = ? AND c.archived IS NULL AND b.archived IS NULL AND b.program = 'travel'")
    .bind(key)
    .first<{ id: string; name: string; business: string; scan_code: string; trip: string; trv_person: string | null }>();
  return c ? cardOf(db, c) : null;
}

export async function cardByCustomer(db: D1Database, customerId: string): Promise<TravelCard | null> {
  const c = await db.prepare("SELECT id, name, business, scan_code, trip, trv_person FROM customers WHERE id = ? AND archived IS NULL AND trip IS NOT NULL").bind(customerId).first<{ id: string; name: string; business: string; scan_code: string; trip: string; trv_person: string | null }>();
  return c ? cardOf(db, c) : null;
}

async function cardOf(db: D1Database, c: { id: string; name: string; business: string; scan_code: string; trip: string; trv_person: string | null }): Promise<TravelCard | null> {
  const [trip, agency] = await Promise.all([tripById(db, c.business, c.trip), agencyById(db, c.business)]);
  if (!trip || !agency) return null;
  // A traveler of a client file: their own flights, with the live data, make the trip they see.
  const flights = c.trv_person
    ? (await db.prepare(
      `SELECT f.id, f.leg, f.ident, f.dep_date, f.dep_time, f.from_code, f.to_code, f.arr_date, f.arr_time, f.status, f.dep_sched, f.dep_est, f.dep_act, f.arr_sched, f.arr_est, f.arr_act, f.dep_utc,
         f.dep_terminal, f.dep_gate, f.arr_terminal, f.arr_gate, f.baggage
       FROM trv_flights f JOIN trv_flight_people fp ON fp.flight = f.id WHERE fp.person = ? AND f.trip = ? AND f.archived IS NULL ORDER BY f.dep_date, COALESCE(f.dep_time, '99:99')`,
    ).bind(c.trv_person, c.trip).all<CardFlight>()).results ?? []
    : [];
  let view = trip;
  if (flights.length) {
    const out = flights.find((f) => f.leg !== "ret") ?? flights[0];
    const ret = [...flights].reverse().find((f) => f.leg === "ret") ?? null;
    view = {
      ...trip, out_flight: out.ident, out_from: out.from_code, out_to: out.to_code, out_date: cardDepDate(out), out_time: cardDepTime(out),
      ret_flight: ret?.ident ?? null, ret_from: ret?.from_code ?? null, ret_to: ret?.to_code ?? null, ret_date: ret ? cardDepDate(ret) : null, ret_time: ret ? cardDepTime(ret) : null,
    };
  }
  return { passenger: { id: c.id, name: c.name, business: c.business, scan_code: c.scan_code }, trip: view, agency, lang: await agencyLang(db, agency), flights };
}

/** The passenger's key (for building links from a customer id: the pass, the Google links). */
export async function keyOf(db: D1Database, customerId: string): Promise<string | null> {
  return (await db.prepare("SELECT trip_key FROM customers WHERE id = ?").bind(customerId).first<{ trip_key: string | null }>())?.trip_key ?? null;
}

/** The Google pass: the current flight on the front, and the trip page as a link. */
export async function travelGoogle(db: D1Database, customerId: string, origin?: string | null) {
  const card = await cardByCustomer(db, customerId);
  if (!card) return {};
  const key = await keyOf(db, customerId);
  const w = travelWords(card.lang);
  const now = new Date();
  const cur = currentFlight(card.flights, now);
  const face = travelFace(card.trip, card.lang, now);
  if (cur) {
    const crm = crmWords(card.lang);
    face.label = `${cur.leg === "ret" ? w.ret : w.out}${cur.status !== "scheduled" && cur.status !== "unknown" ? " · " + crm.status[cur.status] : ""}`;
    face.value = `${showDate(cardDepDate(cur))}${cardDepTime(cur) ? ` · ${cardDepTime(cur)}` : ""}`;
    face.sub = [cur.ident, cur.from_code && cur.to_code ? `${cur.from_code} → ${cur.to_code}` : null, cur.dep_gate ? `${crm.gate} ${cur.dep_gate}` : null].filter(Boolean).join(" · ");
  }
  return {
    face,
    extraLinks: origin && key ? [{ id: "trip", uri: `${origin}/t/${key}`, description: w.details }] : [],
  };
}

// ---- Messages and reminders ----

type Recipient = { id: string; name: string; email: string | null; google_wallet: string | null; trip: string };

/** One message on a passenger's card (an iPhone notification, a Google notice), and by email when asked. */
async function tell(db: D1Database, env: MailEnv, agency: Agency, p: Recipient, text: string, email: boolean, now: Date, tag: string): Promise<boolean> {
  const nowIso = now.toISOString();
  await db.prepare("UPDATE customers SET lib_msg = ?, lib_msg_at = ? WHERE id = ?").bind(text, nowIso, p.id).run();
  if (p.google_wallet) {
    await db.prepare("INSERT OR IGNORE INTO wallet_outbox(id, business, customer, kind, not_before, created) VALUES(?, ?, ?, 'lib', ?, ?)")
      .bind(`travel:${tag}:${p.id}`, agency.id, p.id, nowIso, nowIso).run();
  }
  await refreshCard(db, p.id, now);
  if (!email || !p.email || !mailReady(env)) return false;
  return sendMail(env, simpleMail(p.email, agency.name, [text], [], undefined));
}

/** Passengers of the agency's trips that match the group (trips not over more than a week ago). */
export async function recipients(db: D1Database, business: string, f: TravelFilter, today: string): Promise<{ trip: Trip; people: Recipient[] }[]> {
  const since = israelDate(new Date(Date.parse(today + "T12:00:00Z") - 7 * 86_400_000));
  const trips = ((await db.prepare(`SELECT ${TRIP_COLS} FROM trips WHERE business = ? AND archived IS NULL AND COALESCE(ret_date, out_date) >= ?`).bind(business, since).all<Trip>()).results ?? [])
    .filter((t) => tripMatches(t, f));
  if (!trips.length) return [];
  const people = (await db.prepare("SELECT id, name, email, google_wallet, trip FROM customers WHERE business = ? AND archived IS NULL AND trip IS NOT NULL").bind(business).all<Recipient>()).results ?? [];
  return trips.map((t) => ({ trip: t, people: people.filter((p) => p.trip === t.id) })).filter((g) => g.people.length);
}

/** Sends the agency's message to a group (each passenger gets it with their own name and flight). */
export async function sendMessage(db: D1Database, env: MailEnv, agency: Agency, text: string, f: TravelFilter, email: boolean, by: string, now: Date) {
  const groups = await recipients(db, agency.id, f, israelDate(now));
  const msgId = crypto.randomUUID();
  let count = 0;
  let emailed = 0;
  for (const g of groups) {
    const leg = currentLeg(g.trip, now);
    for (const p of g.people) {
      count++;
      if (await tell(db, env, agency, p, fillTravelText(text, { name: p.name, agency: agency.name, t: g.trip, leg }), email, now, msgId)) emailed++;
    }
  }
  if (count) {
    await db.prepare("INSERT INTO trip_messages(id, business, text, filter, recipients, emailed, created, created_by) VALUES(?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(msgId, agency.id, text, JSON.stringify(f), count, emailed, now.toISOString(), by).run();
  }
  return { count, emailed };
}

/** Emails each passenger (with an email) the link to their card. `only`: just these passengers. */
export async function sendLinks(db: D1Database, env: MailEnv, agency: Agency, trip: Trip, origin: string, now: Date, only?: string[]): Promise<{ sent: number; noEmail: number }> {
  const lang = await agencyLang(db, agency);
  const rows = ((await db.prepare("SELECT id, name, email, trip_key FROM customers WHERE business = ? AND trip = ? AND archived IS NULL").bind(agency.id, trip.id)
    .all<{ id: string; name: string; email: string | null; trip_key: string }>()).results ?? []).filter((r) => !only || only.includes(r.id));
  let sent = 0;
  let noEmail = 0;
  const L = lang === "ar"
    ? { subj: `${agency.name}: بطاقة رحلتك إلى ${trip.dest}`, hi: (n: string) => `مرحباً ${n},`, body: `بطاقة رحلتك إلى ${trip.dest} (${showDate(trip.out_date)}) جاهزة: الرحلة، التواريخ، تفاصيل السفر وهاتف الوكالة. أضيفوها إلى محفظة الهاتف لتصلكم التذكيرات.`, btn: "فتح بطاقة الرحلة" }
    : lang === "en"
    ? { subj: `${agency.name}: your card for ${trip.dest}`, hi: (n: string) => `Hi ${n},`, body: `Your card for ${trip.dest} (${showDate(trip.out_date)}) is ready: the flight, the dates, the trip details and the agency's phone. Add it to your phone's wallet to get the reminders.`, btn: "Open your trip card" }
    : { subj: `${agency.name}: הכרטיס לנסיעה ל${trip.dest}`, hi: (n: string) => `שלום ${n},`, body: `הכרטיס לנסיעה ל${trip.dest} (${showDate(trip.out_date)}) מוכן: הטיסה, התאריכים, פרטי הנסיעה והטלפון של הסוכנות. מוסיפים אותו לארנק של הטלפון ומקבלים את התזכורות.`, btn: "פתיחת כרטיס הנסיעה" };
  for (const r of rows) {
    if (!r.email) { noEmail++; continue; }
    const first = r.name.split(" ")[0];
    const ok = mailReady(env) && (await sendMail(env, simpleMail(r.email, L.subj, [L.hi(first), L.body], lang === "he" ? [] : [], { text: L.btn, href: `${origin}/t/${r.trip_key}` })));
    if (ok) {
      sent++;
      await db.prepare("UPDATE customers SET trip_sent = ? WHERE id = ?").bind(now.toISOString(), r.id).run();
    }
  }
  return { sent, noEmail };
}

/** The agency's reminders; a new agency gets the starting set once. */
export async function listReminders(db: D1Database, agency: Agency): Promise<Reminder[]> {
  const all = await db.prepare("SELECT COUNT(*) AS n FROM trip_reminders WHERE business = ?").bind(agency.id).first<{ n: number }>();
  if (!all?.n) {
    const now = new Date().toISOString();
    await db.batch(defaultReminders(await agencyLang(db, agency)).map((r) =>
      db.prepare("INSERT INTO trip_reminders(id, business, anchor, days, at, hours, text, email, active, created) VALUES(?, ?, ?, ?, ?, ?, ?, ?, 1, ?)")
        .bind(crypto.randomUUID(), agency.id, r.anchor, r.days, r.at, r.hours, r.text, r.email, now)));
  }
  return (await db.prepare("SELECT id, anchor, days, at, hours, text, email, active FROM trip_reminders WHERE business = ? AND archived IS NULL ORDER BY CASE anchor WHEN 'out' THEN 0 ELSE 1 END, COALESCE(days, 0), COALESCE(-hours, 0), created")
    .bind(agency.id).all<Reminder>()).results ?? [];
}

export async function saveReminder(db: D1Database, business: string, id: string | null, p: Record<string, unknown>): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const c = cleanReminder(p);
  if (!c.ok) return c;
  const r = c.r;
  if (id) {
    const done = await db.prepare("UPDATE trip_reminders SET anchor = ?, days = ?, at = ?, hours = ?, text = ?, email = ?, active = ? WHERE id = ? AND business = ? AND archived IS NULL")
      .bind(r.anchor, r.days, r.at, r.hours, r.text, r.email, r.active, id, business).run();
    return done.meta.changes ? { ok: true, id } : { ok: false, error: "not_found" };
  }
  const nid = crypto.randomUUID();
  await db.prepare("INSERT INTO trip_reminders(id, business, anchor, days, at, hours, text, email, active, created) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(nid, business, r.anchor, r.days, r.at, r.hours, r.text, r.email, r.active, new Date().toISOString()).run();
  return { ok: true, id: nid };
}

/** The reminders whose time came (each once per trip). Run by the cron every few minutes. */
export async function runTravelReminders(db: D1Database, env: MailEnv, now = new Date()): Promise<number> {
  const today = israelDate(now);
  const from = israelDate(new Date(now.getTime() - 62 * 86_400_000));
  const to = israelDate(new Date(now.getTime() + 62 * 86_400_000));
  const rems = (await db.prepare(
    `SELECT r.id, r.business, r.anchor, r.days, r.at, r.hours, r.text, r.email, r.active FROM trip_reminders r JOIN businesses b ON b.id = r.business
     WHERE r.active = 1 AND r.archived IS NULL AND b.archived IS NULL AND b.program = 'travel'`,
  ).all<Reminder & { business: string }>()).results ?? [];
  if (!rems.length) return 0;
  let sent = 0;
  const agencies = new Map<string, Agency | null>();
  for (const biz of [...new Set(rems.map((r) => r.business))]) {
    const trips = (await db.prepare(`SELECT ${TRIP_COLS} FROM trips WHERE business = ? AND archived IS NULL AND (out_date BETWEEN ?2 AND ?3 OR ret_date BETWEEN ?2 AND ?3)`)
      .bind(biz, from, to).all<Trip>()).results ?? [];
    if (!trips.length) continue;
    if (!agencies.has(biz)) agencies.set(biz, await agencyById(db, biz));
    const agency = agencies.get(biz);
    if (!agency) continue;
    for (const r of rems.filter((x) => x.business === biz)) {
      for (const t of trips) {
        const at = reminderTime(r, t);
        if (!at || at.getTime() > now.getTime() || now.getTime() - at.getTime() > REMINDER_WINDOW_MS) continue;
        // Claim it first, so two runs never send the same reminder twice.
        const claim = await db.prepare("INSERT OR IGNORE INTO trip_reminder_sent(reminder, trip, sent) VALUES(?, ?, ?)").bind(r.id, t.id, now.toISOString()).run();
        if (!claim.meta.changes) continue;
        const leg = legs(t).find((l) => l.kind === r.anchor);
        const people = (await db.prepare("SELECT id, name, email, google_wallet, trip FROM customers WHERE business = ? AND trip = ? AND archived IS NULL").bind(biz, t.id).all<Recipient>()).results ?? [];
        for (const p of people) {
          await tell(db, env, agency, p, fillTravelText(r.text, { name: p.name, agency: agency.name, t, leg }), r.email === 1, now, `r:${r.id}:${t.id}`);
          sent++;
        }
      }
    }
  }
  void today;
  return sent;
}

/** Deletes trip PDFs 30 days after the trip ended (the card stays, without the PDF link). */
export async function purgeTravelFiles(db: D1Database, now = new Date()): Promise<number> {
  const before = israelDate(new Date(now.getTime() - FILE_KEEP_DAYS * 86_400_000));
  const rows = (await db.prepare("SELECT id, file FROM trips WHERE file IS NOT NULL AND COALESCE(ret_date, out_date) < ? LIMIT 50").bind(before).all<{ id: string; file: string }>()).results ?? [];
  for (const r of rows) {
    await db.batch([db.prepare("UPDATE trips SET file = NULL WHERE id = ?").bind(r.id), ...fileDeletes(db, r.file)]);
  }
  return rows.length;
}

export { tripEnd };

/** W3C dates without milliseconds, as Apple's examples use them. */
const w3c = (ms: number) => new Date(ms).toISOString().slice(0, 19) + "Z";

/**
 * The Apple pass of a passenger: an airline-style boarding pass (PKTransitTypeAir) showing the current flight, the
 * QR opens the passenger's trip page, and the iPhone puts the card on the lock screen around the flight time.
 */
export async function travelApple(db: D1Database, customerId: string, origin: string) {
  const card = await cardByCustomer(db, customerId);
  if (!card) return null;
  const key = await keyOf(db, customerId);
  const msg = await db.prepare("SELECT lib_msg, lib_msg_at FROM customers WHERE id = ?").bind(customerId).first<{ lib_msg: string | null; lib_msg_at: string | null }>();
  const t = card.trip;
  const w = travelWords(card.lang);
  const ar = card.lang === "ar";
  // Wallet spaces out the letters of a label on the front, which breaks Arabic words: no labels there in Arabic.
  const lab = (s: string) => (ar ? {} : { label: s });
  const now = new Date();
  const cur = currentFlight(card.flights, now);
  const leg = cur
    ? { kind: cur.leg === "ret" ? ("ret" as const) : ("out" as const), flight: cur.ident, from: cur.from_code, to: cur.to_code, date: cardDepDate(cur), time: cardDepTime(cur) }
    : currentLeg(t, now);
  const [out, ret] = legs(t);
  const crm = crmWords(card.lang);
  // What the flight data says, when it says something worth seeing on the front.
  const live = cur && (cur.status !== "scheduled" && cur.status !== "unknown" || cur.dep_gate || cur.dep_terminal)
    ? [cur.status !== "scheduled" && cur.status !== "unknown" ? crm.status[cur.status] : null, cur.dep_terminal ? `${crm.terminal} ${cur.dep_terminal}` : null, cur.dep_gate ? `${crm.gate} ${cur.dep_gate}` : null].filter(Boolean).join(" · ")
    : null;
  const at = legTime(leg);
  const page = key ? `${origin}/t/${key}` : origin;
  const when = (l: typeof leg) => `${showDate(l.date)}${l.time ? ` · ${l.time}` : ""}`;
  const flightLine = (l: typeof leg) => [l.flight, l.from && l.to ? `${l.from} → ${l.to}` : null, when(l)].filter(Boolean).join(" · ");
  const recent = msg?.lib_msg && msg.lib_msg_at && now.getTime() - Date.parse(msg.lib_msg_at) < 14 * 86_400_000 ? msg.lib_msg : null;
  const link = (k: string, label: string, url: string) => ({ key: k, label, value: url, attributedValue: `<a href="${url.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">${label.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</a>` });
  return {
    agency: card.agency.name,
    description: `${card.agency.name} · ${t.dest}`.slice(0, 120),
    top: {
      ...(at ? { relevantDate: w3c(at.getTime()), relevantDates: [{ startDate: w3c(at.getTime() - 4 * 3_600_000), endDate: w3c(at.getTime() + 3_600_000) }] } : {}),
      barcodes: [{ format: "PKBarcodeFormatQR", message: page, messageEncoding: "iso-8859-1", altText: w.details }],
    },
    body: {
      transitType: "PKTransitTypeAir",
      headerFields: [{ key: "when", ...lab(leg.kind === "out" ? w.out : w.ret), value: when(leg), changeMessage: "%@", textAlignment: "PKTextAlignmentRight" }],
      primaryFields: [
        { key: "from", ...lab(leg.kind === "out" ? w.out : w.ret), value: leg.from ?? "✈" },
        { key: "to", ...lab(t.dest), value: leg.to ?? t.dest, changeMessage: `${w.dest}: %@` },
      ],
      secondaryFields: [
        { key: "passenger", ...lab(w.passenger), value: card.passenger.name.slice(0, 40) },
        { key: "flight", ...lab(w.flight), value: leg.flight ?? "—", changeMessage: `${w.flight}: %@`, textAlignment: "PKTextAlignmentRight" },
      ],
      auxiliaryFields: [
        ...(live ? [{ key: "live", ...lab(crm.flightStatus), value: live, changeMessage: "%@" }] : []),
        ...(leg.kind === "out" && ret ? [{ key: "back", ...lab(w.ret), value: when(ret) }] : []),
        ...(t.hotel ? [{ key: "hotel", ...lab(w.hotel), value: t.hotel.slice(0, 40) }] : []),
      ],
      backFields: [
        ...(recent ? [{ key: "message", label: w.trip, value: recent, changeMessage: "%@" }] : []),
        link("trip", w.details, page),
        ...(card.agency.travel_phone ? [{ key: "phone", label: w.phone, value: card.agency.travel_phone }] : []),
        ...(card.flights.length > 2
          ? card.flights.map((f, i) => ({ key: `f${i}`, label: f.leg === "ret" ? w.ret : w.out, value: [f.ident, f.from_code && f.to_code ? `${f.from_code} → ${f.to_code}` : null, `${showDate(cardDepDate(f))}${cardDepTime(f) ? ` · ${cardDepTime(f)}` : ""}`].filter(Boolean).join(" · ") }))
          : [{ key: "out", label: w.out, value: flightLine(out) }, ...(ret ? [{ key: "ret", label: w.ret, value: flightLine(ret) }] : [])]),
        ...(t.hotel ? [{ key: "hotelBack", label: w.hotel, value: t.hotel }] : []),
        ...(t.notes ? [{ key: "notes", label: w.trip, value: t.notes }] : []),
        { key: "about", label: card.agency.name, value: "Perkly Travel" },
      ],
    },
  };
}
