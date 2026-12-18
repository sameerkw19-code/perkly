// Perkly Travel around the client, on the server: client files, people and passports (sealed), deals, flights and
// their live data, the account, documents, and telling travelers when a flight changes. A deal is a row of trips
// (so the existing wallet cards, trip page, reminders and messages keep working); each traveler of a deal has their
// own wallet card (a customers row with trip, trv_person and trip_key) that shows their own flights.
import { randomToken, sha256 } from "./crypto";
import { refreshCard } from "./events";
import { mailReady, sendMail, simpleMail, type MailEnv } from "./mailer";
import { open, openBytes, seal, sealBytes, vaultReady, type VaultEnv } from "./vault";
import { dropAlert, lookupFlight, setAlert, sources, type FlightEnv } from "./flight-data";
import { sendSms, smsNumber, smsReady, type SmsEnv } from "./sms";
import { agencyLang, type Agency } from "./travel";
import { israelDate } from "../library";
import {
  balanceOf, changeText, diffFlight, last4, nextCheck, passportWarning, type ClientInput, type DealInput, type FlightInput, type LedgerInput, type PersonInput, type Snap,
} from "../travel-crm";

export type CrmEnv = MailEnv & VaultEnv & FlightEnv & SmsEnv & { TRAVEL_HOOK_SECRET?: string };

/** Passport photos are deleted this many days after the person's last trip ended. */
export const PHOTO_KEEP_DAYS = 90;
export const DOC_MAX = 8 * 1024 * 1024;
const PART = 700_000; // sealed (base64) parts stay under the database's value limit

// ---- Client files ----

export type ClientRow = { id: string; number: number; name: string; phone: string | null; email: string | null; address: string | null; notes: string | null; sms: number; marketing: number; created: string; updated: string };

export type ClientListRow = ClientRow & { people: number; next_flight: string | null; next_dest: string | null; balance: number; changes: number };

/** The agency's clients, newest activity first; `q` finds by name (of anyone in the file), number, phone or last digits of an ID or passport. */
export async function listClients(db: D1Database, business: string, q: string | null, today: string): Promise<ClientListRow[]> {
  const raw = q?.trim().slice(0, 40) || null;
  const like = raw ? `%${raw.replace(/[%_]/g, "")}%` : null;
  const digits = raw?.replace(/\D/g, "") || null;
  const rows = (await db.prepare(
    `SELECT c.id, c.number, c.name, c.phone, c.email, c.address, c.notes, c.sms, c.marketing, c.created, c.updated,
       (SELECT COUNT(*) FROM trv_people p WHERE p.client = c.id AND p.archived IS NULL) AS people,
       (SELECT MIN(f.dep_date) FROM trv_flights f JOIN trips t ON t.id = f.trip WHERE t.client = c.id AND f.archived IS NULL AND t.archived IS NULL AND f.dep_date >= ?2) AS next_flight,
       (SELECT t.dest FROM trips t WHERE t.client = c.id AND t.archived IS NULL AND COALESCE(t.ret_date, t.out_date) >= ?2 ORDER BY t.out_date LIMIT 1) AS next_dest,
       (SELECT COALESCE(SUM(CASE l.kind WHEN 'charge' THEN l.amount WHEN 'payment' THEN -l.amount ELSE l.amount END), 0) FROM trv_ledger l WHERE l.client = c.id AND l.voided IS NULL) AS balance,
       (SELECT COUNT(*) FROM trv_flight_events e JOIN trv_flights f ON f.id = e.flight JOIN trips t ON t.id = f.trip WHERE t.client = c.id AND e.seen IS NULL AND e.told > 0) AS changes
     FROM trv_clients c
     WHERE c.business = ?1 AND c.archived IS NULL
       AND (?3 IS NULL OR c.name LIKE ?3 OR c.email LIKE ?3 OR CAST(c.number AS TEXT) = ?4 OR (length(?4) >= 4 AND REPLACE(c.phone, '+972', '0') LIKE '%' || ?4 || '%')
         OR EXISTS (SELECT 1 FROM trv_people p WHERE p.client = c.id AND p.archived IS NULL AND (p.name LIKE ?3 OR p.name_latin LIKE ?3 OR p.phone LIKE '%' || ?4 || '%' OR p.id_last4 = ?5 OR p.passport_last4 = ?5 OR p.passport_last4 = upper(?6))))
     ORDER BY CASE WHEN next_flight IS NULL THEN 1 ELSE 0 END, next_flight, c.updated DESC LIMIT 300`,
  ).bind(business, today, like, digits ?? "-", digits && digits.length >= 4 ? digits.slice(-4) : "-", raw && raw.length >= 4 ? raw.replace(/\s/g, "").slice(-4) : "-").all<ClientListRow>()).results ?? [];
  return rows;
}

export async function clientById(db: D1Database, business: string, id: unknown): Promise<ClientRow | null> {
  if (typeof id !== "string" || !id) return null;
  return db.prepare("SELECT id, number, name, phone, email, address, notes, sms, marketing, created, updated FROM trv_clients WHERE id = ? AND business = ? AND archived IS NULL")
    .bind(id, business).first<ClientRow>();
}

/** Opens a client file (with the client as its first person) or changes its details. */
export async function saveClient(db: D1Database, business: string, c: ClientInput, id: string | null, by: string, now: Date): Promise<string | null> {
  const nowIso = now.toISOString();
  if (id) {
    const r = await db.prepare("UPDATE trv_clients SET name = ?, phone = ?, email = ?, address = ?, notes = ?, sms = ?, marketing = ?, updated = ? WHERE id = ? AND business = ? AND archived IS NULL")
      .bind(c.name, c.phone, c.email, c.address, c.notes, c.sms, c.marketing, nowIso, id, business).run();
    return r.meta.changes ? id : null;
  }
  const cid = crypto.randomUUID();
  await db.batch([
    db.prepare(
      `INSERT INTO trv_clients(id, business, number, name, phone, email, address, notes, sms, marketing, created, updated, created_by)
       SELECT ?1, ?2, COALESCE((SELECT MAX(number) FROM trv_clients WHERE business = ?2), 1000) + 1, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10, ?11`,
    ).bind(cid, business, c.name, c.phone, c.email, c.address, c.notes, c.sms, c.marketing, nowIso, by),
    db.prepare("INSERT INTO trv_people(id, business, client, relation, name, phone, email, created, updated) VALUES(?, ?, ?, 'self', ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), business, cid, c.name, c.phone, c.email, nowIso, nowIso),
  ]);
  return cid;
}

export async function archiveClient(db: D1Database, business: string, id: string, now: Date): Promise<"ok" | "has_trips" | "not_found"> {
  const c = await clientById(db, business, id);
  if (!c) return "not_found";
  const live = await db.prepare("SELECT COUNT(*) AS n FROM trips WHERE client = ? AND archived IS NULL AND COALESCE(ret_date, out_date) >= ?").bind(id, israelDate(now)).first<{ n: number }>();
  if ((live?.n ?? 0) > 0) return "has_trips";
  await db.prepare("UPDATE trv_clients SET archived = ? WHERE id = ?").bind(now.toISOString(), id).run();
  return "ok";
}

// ---- People and passports ----

export type PersonRow = {
  id: string; relation: string; name: string; name_latin: string | null; birth_date: string | null; phone: string | null; email: string | null;
  id_last4: string | null; passport_last4: string | null; passport_country: string | null; passport_expiry: string | null; passport_photo: string | null; photo_delete_after: string | null;
};

export async function peopleOf(db: D1Database, client: string): Promise<PersonRow[]> {
  return (await db.prepare(
    `SELECT p.id, p.relation, p.name, p.name_latin, p.birth_date, p.phone, p.email, p.id_last4, p.passport_last4, p.passport_country, p.passport_expiry, p.passport_photo,
       (SELECT f.delete_after FROM trv_files f WHERE f.id = p.passport_photo) AS photo_delete_after
     FROM trv_people p WHERE p.client = ? AND p.archived IS NULL ORDER BY CASE p.relation WHEN 'self' THEN 0 WHEN 'spouse' THEN 1 WHEN 'child' THEN 2 ELSE 3 END, p.birth_date, p.created`,
  ).bind(client).all<PersonRow>()).results ?? [];
}

/** Adds a person to the file or changes one. ID and passport numbers are sealed; without the key they are refused. */
export async function savePerson(db: D1Database, env: VaultEnv, business: string, client: string, p: PersonInput, id: string | null, now: Date): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const wantsSecret = (p.id_number !== undefined && p.id_number !== null) || (p.passport_no !== undefined && p.passport_no !== null);
  if (wantsSecret && !vaultReady(env)) return { ok: false, error: "vault_not_configured" };
  const nowIso = now.toISOString();
  const sets: string[] = ["relation = ?", "name = ?", "name_latin = ?", "birth_date = ?", "phone = ?", "email = ?", "passport_country = ?", "passport_expiry = ?", "updated = ?"];
  const vals: unknown[] = [p.relation, p.name, p.name_latin, p.birth_date, p.phone, p.email, p.passport_country, p.passport_expiry, nowIso];
  if (p.id_number !== undefined) {
    sets.push("id_enc = ?", "id_last4 = ?");
    vals.push(p.id_number ? await seal(env, p.id_number) : null, p.id_number ? last4(p.id_number) : null);
  }
  if (p.passport_no !== undefined) {
    sets.push("passport_enc = ?", "passport_last4 = ?");
    vals.push(p.passport_no ? await seal(env, p.passport_no) : null, p.passport_no ? last4(p.passport_no) : null);
  }
  if (id) {
    const r = await db.prepare(`UPDATE trv_people SET ${sets.join(", ")} WHERE id = ? AND client = ? AND business = ? AND archived IS NULL`).bind(...vals, id, client, business).run();
    if (!r.meta.changes) return { ok: false, error: "not_found" };
    // The name is on the person's wallet cards.
    const cards = (await db.prepare("UPDATE customers SET name = ? WHERE trv_person = ? AND archived IS NULL RETURNING id").bind(p.name, id).all<{ id: string }>()).results ?? [];
    for (const c of cards) await refreshCard(db, c.id, now);
    return { ok: true, id };
  }
  const pid = crypto.randomUUID();
  const cols = sets.map((s) => s.split(" = ")[0]);
  await db.prepare(`INSERT INTO trv_people(id, business, client, created, ${cols.join(", ")}) VALUES(?, ?, ?, ?, ${cols.map(() => "?").join(", ")})`).bind(pid, business, client, nowIso, ...vals).run();
  return { ok: true, id: pid };
}

export async function removePerson(db: D1Database, business: string, client: string, id: string, now: Date): Promise<"ok" | "self" | "not_found"> {
  const p = await db.prepare("SELECT relation, passport_photo FROM trv_people WHERE id = ? AND client = ? AND business = ? AND archived IS NULL").bind(id, client, business).first<{ relation: string; passport_photo: string | null }>();
  if (!p) return "not_found";
  if (p.relation === "self") return "self";
  const nowIso = now.toISOString();
  await db.batch([
    db.prepare("UPDATE trv_people SET archived = ?, id_enc = NULL, passport_enc = NULL, passport_photo = NULL WHERE id = ?").bind(nowIso, id),
    db.prepare("DELETE FROM trv_flight_people WHERE person = ?").bind(id),
    db.prepare("UPDATE customers SET archived = ? WHERE trv_person = ? AND archived IS NULL").bind(nowIso, id),
    ...(p.passport_photo ? fileDeletes(db, p.passport_photo) : []),
  ]);
  return "ok";
}

async function logAccess(db: D1Database, business: string, client: string, person: string | null, what: string, by: string, now: Date) {
  await db.prepare("INSERT INTO trv_access(id, business, client, person, what, by, at) VALUES(?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), business, client, person, what, by, now.toISOString()).run();
}

/** Shows a sealed ID or passport number to the agent, and logs who saw it. */
export async function reveal(db: D1Database, env: VaultEnv, business: string, client: string, person: string, what: "id" | "passport", by: string, now: Date): Promise<string | null> {
  const row = await db.prepare(`SELECT ${what === "id" ? "id_enc" : "passport_enc"} AS v FROM trv_people WHERE id = ? AND client = ? AND business = ? AND archived IS NULL`).bind(person, client, business).first<{ v: string | null }>();
  if (!row?.v || !vaultReady(env)) return null;
  await logAccess(db, business, client, person, what === "id" ? "id_number" : "passport_number", by, now);
  return open(env, row.v);
}

// ---- Files: passport photos and documents ----

function fileDeletes(db: D1Database, file: string): D1PreparedStatement[] {
  return [db.prepare("DELETE FROM trv_file_parts WHERE file = ?").bind(file), db.prepare("DELETE FROM trv_files WHERE id = ?").bind(file)];
}

export function fileType(b: Uint8Array): string | null {
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "application/pdf";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return "image/webp";
  return null;
}

/** Keeps a file sealed. A passport photo replaces the person's earlier one. */
export async function putClientFile(
  db: D1Database, env: VaultEnv, business: string, client: string,
  f: { kind: "passport" | "doc"; person: string | null; trip: string | null; name: string; mime: string; bytes: Uint8Array<ArrayBuffer> }, by: string, now: Date,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!vaultReady(env)) return { ok: false, error: "vault_not_configured" };
  if (f.kind === "passport" && !f.person) return { ok: false, error: "bad_request" };
  const id = crypto.randomUUID();
  const parts: string[] = [];
  for (let i = 0; i < f.bytes.length; i += PART) parts.push(await sealBytes(env, f.bytes.slice(i, i + PART)));
  const nowIso = now.toISOString();
  const stmts: D1PreparedStatement[] = [
    db.prepare("INSERT INTO trv_files(id, business, client, person, trip, kind, name, mime, bytes, parts, created, created_by) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, business, client, f.person, f.trip, f.kind, f.name.replace(/[\r\n"]/g, "").slice(0, 120) || "file", f.mime, f.bytes.length, parts.length, nowIso, by),
    ...parts.map((data, idx) => db.prepare("INSERT INTO trv_file_parts(file, idx, data) VALUES(?, ?, ?)").bind(id, idx, data)),
  ];
  if (f.kind === "passport") {
    const old = await db.prepare("SELECT passport_photo FROM trv_people WHERE id = ? AND client = ?").bind(f.person, client).first<{ passport_photo: string | null }>();
    stmts.push(db.prepare("UPDATE trv_people SET passport_photo = ?, updated = ? WHERE id = ? AND client = ?").bind(id, nowIso, f.person, client));
    if (old?.passport_photo) stmts.push(...fileDeletes(db, old.passport_photo));
  }
  await db.batch(stmts);
  if (f.kind === "passport" && f.person) await schedulePhotoDelete(db, f.person, now);
  return { ok: true, id };
}

/** Opens a file for the agent (and logs it). */
export async function readClientFile(db: D1Database, env: VaultEnv, business: string, client: string, id: string, by: string, now: Date): Promise<{ name: string; mime: string; bytes: Uint8Array<ArrayBuffer> } | null> {
  const f = await db.prepare("SELECT id, person, kind, name, mime, bytes, parts FROM trv_files WHERE id = ? AND client = ? AND business = ?").bind(id, client, business)
    .first<{ id: string; person: string | null; kind: string; name: string; mime: string; bytes: number; parts: number }>();
  if (!f || !vaultReady(env)) return null;
  const rows = (await db.prepare("SELECT idx, data FROM trv_file_parts WHERE file = ? ORDER BY idx").bind(id).all<{ idx: number; data: string }>()).results ?? [];
  if (rows.length !== f.parts) return null;
  const out = new Uint8Array(new ArrayBuffer(f.bytes));
  let at = 0;
  for (const r of rows) {
    const part = await openBytes(env, r.data);
    out.set(part, at);
    at += part.length;
  }
  await logAccess(db, business, client, f.person, f.kind === "passport" ? "passport_photo" : `document:${f.name}`, by, now);
  return { name: f.name, mime: f.mime, bytes: out };
}

export async function deleteClientFile(db: D1Database, business: string, client: string, id: string): Promise<boolean> {
  const f = await db.prepare("SELECT id FROM trv_files WHERE id = ? AND client = ? AND business = ?").bind(id, client, business).first();
  if (!f) return false;
  await db.batch([db.prepare("UPDATE trv_people SET passport_photo = NULL WHERE passport_photo = ?").bind(id), ...fileDeletes(db, id)]);
  return true;
}

/** A passport photo is deleted PHOTO_KEEP_DAYS after the person's last flight (a year after upload when no flight is booked). */
async function schedulePhotoDelete(db: D1Database, person: string, now: Date) {
  const last = await db.prepare("SELECT MAX(COALESCE(f.arr_date, f.dep_date)) AS d FROM trv_flight_people fp JOIN trv_flights f ON f.id = fp.flight WHERE fp.person = ? AND f.archived IS NULL").bind(person).first<{ d: string | null }>();
  const after = last?.d
    ? new Date(Date.parse(last.d + "T00:00:00Z") + PHOTO_KEEP_DAYS * 86_400_000).toISOString().slice(0, 10)
    : new Date(now.getTime() + 365 * 86_400_000).toISOString().slice(0, 10);
  await db.prepare("UPDATE trv_files SET delete_after = ? WHERE kind = 'passport' AND id = (SELECT passport_photo FROM trv_people WHERE id = ?)").bind(after, person).run();
}

// ---- Deals ----

export type DealRow = {
  id: string; dest: string; ref: string | null; status: string; price: number | null; insurance: string | null; insurer: string | null; policy: string | null;
  hotel: string | null; notes: string | null; out_date: string; ret_date: string | null; file: string | null;
};

const DEAL_COLS = "id, dest, ref, status, price, insurance, insurer, policy, hotel, notes, out_date, ret_date, file";

export async function dealsOf(db: D1Database, client: string): Promise<DealRow[]> {
  return (await db.prepare(`SELECT ${DEAL_COLS} FROM trips WHERE client = ? AND archived IS NULL ORDER BY out_date DESC`).bind(client).all<DealRow>()).results ?? [];
}

export async function dealById(db: D1Database, business: string, client: string, id: unknown): Promise<DealRow | null> {
  if (typeof id !== "string" || !id) return null;
  return db.prepare(`SELECT ${DEAL_COLS} FROM trips WHERE id = ? AND client = ? AND business = ? AND archived IS NULL`).bind(id, client, business).first<DealRow>();
}

/** Creates or changes a deal. Its dates come from its flights once it has any; until then from the form. */
export async function saveDeal(db: D1Database, business: string, client: string, d: DealInput, dates: { start: string; end: string | null }, id: string | null, now: Date): Promise<string | null> {
  const nowIso = now.toISOString();
  if (id) {
    const r = await db.prepare(
      `UPDATE trips SET dest = ?, ref = ?, status = ?, price = ?, insurance = ?, insurer = ?, policy = ?, hotel = ?, notes = ?, updated = ?,
         out_date = CASE WHEN EXISTS (SELECT 1 FROM trv_flights f WHERE f.trip = trips.id AND f.archived IS NULL) THEN out_date ELSE ? END,
         ret_date = CASE WHEN EXISTS (SELECT 1 FROM trv_flights f WHERE f.trip = trips.id AND f.archived IS NULL) THEN ret_date ELSE ? END
       WHERE id = ? AND client = ? AND business = ? AND archived IS NULL`,
    ).bind(d.dest, d.ref, d.status, d.price, d.insurance, d.insurer, d.policy, d.hotel, d.notes, nowIso, dates.start, dates.end, id, client, business).run();
    if (!r.meta.changes) return null;
    await refreshDealCards(db, id, now);
    return id;
  }
  const tid = crypto.randomUUID();
  await db.prepare(
    `INSERT INTO trips(id, business, client, dest, ref, status, price, insurance, insurer, policy, hotel, notes, out_date, ret_date, created, updated)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(tid, business, client, d.dest, d.ref, d.status, d.price, d.insurance, d.insurer, d.policy, d.hotel, d.notes, dates.start, dates.end, nowIso, nowIso).run();
  return tid;
}

export async function removeDeal(db: D1Database, env: FlightEnv, business: string, client: string, id: string, now: Date): Promise<boolean> {
  const d = await dealById(db, business, client, id);
  if (!d) return false;
  const nowIso = now.toISOString();
  const alerts = (await db.prepare("SELECT alert_id FROM trv_flights WHERE trip = ? AND alert_id IS NOT NULL AND archived IS NULL").bind(id).all<{ alert_id: string }>()).results ?? [];
  await db.batch([
    db.prepare("UPDATE trips SET archived = ? WHERE id = ?").bind(nowIso, id),
    db.prepare("UPDATE trv_flights SET archived = ?, next_check = NULL WHERE trip = ?").bind(nowIso, id),
    db.prepare("UPDATE customers SET archived = ? WHERE trip = ? AND archived IS NULL").bind(nowIso, id),
  ]);
  for (const a of alerts) await dropAlert(env, a.alert_id);
  return true;
}

// ---- Flights ----

export type FlightRow = {
  id: string; trip: string; leg: string; ident: string; dep_date: string; dep_time: string | null; from_code: string | null; to_code: string | null; arr_date: string | null; arr_time: string | null;
  status: string; dep_sched: string | null; dep_est: string | null; dep_act: string | null; arr_sched: string | null; arr_est: string | null; arr_act: string | null;
  dep_utc: string | null; arr_utc: string | null; dep_terminal: string | null; dep_gate: string | null; arr_terminal: string | null; arr_gate: string | null; baggage: string | null;
  dep_tz: string | null; arr_tz: string | null; source: string | null; source_ref: string | null; alert_id: string | null; checked: string | null; next_check: string | null; changed: string | null;
};
const FLIGHT_COLS = `id, trip, leg, ident, dep_date, dep_time, from_code, to_code, arr_date, arr_time, status, dep_sched, dep_est, dep_act, arr_sched, arr_est, arr_act,
  dep_utc, arr_utc, dep_terminal, dep_gate, arr_terminal, arr_gate, baggage, dep_tz, arr_tz, source, source_ref, alert_id, checked, next_check, changed`;

export async function flightsOf(db: D1Database, trips: string[]): Promise<(FlightRow & { people: string[] })[]> {
  if (!trips.length) return [];
  const rows = (await db.prepare(`SELECT ${FLIGHT_COLS} FROM trv_flights WHERE trip IN (${trips.map(() => "?").join(", ")}) AND archived IS NULL ORDER BY dep_date, COALESCE(dep_time, '99:99')`)
    .bind(...trips).all<FlightRow>()).results ?? [];
  if (!rows.length) return [];
  const links = (await db.prepare(`SELECT flight, person FROM trv_flight_people WHERE flight IN (${rows.map(() => "?").join(", ")})`).bind(...rows.map((r) => r.id)).all<{ flight: string; person: string }>()).results ?? [];
  return rows.map((r) => ({ ...r, people: links.filter((l) => l.flight === r.id).map((l) => l.person) }));
}

async function flightById(db: D1Database, business: string, id: string): Promise<FlightRow | null> {
  return db.prepare(`SELECT ${FLIGHT_COLS} FROM trv_flights WHERE id = ? AND business = ? AND archived IS NULL`).bind(id, business).first<FlightRow>();
}

/**
 * Adds or changes a flight of a deal, with its travelers. The deal's dates follow its flights, every traveler gets
 * a wallet card, and the flight is looked up at once (and watched from now on).
 */
export async function saveFlight(db: D1Database, env: CrmEnv, business: string, client: string, trip: string, f: FlightInput, people: string[], id: string | null, origin: string, now: Date): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const mine = new Set(((await db.prepare("SELECT id FROM trv_people WHERE client = ? AND archived IS NULL").bind(client).all<{ id: string }>()).results ?? []).map((r) => r.id));
  const travelers = [...new Set(people)].filter((p) => mine.has(p));
  if (!travelers.length) return { ok: false, error: "no_travelers" };
  const nowIso = now.toISOString();
  let fid = id;
  if (id) {
    const old = await flightById(db, business, id);
    if (!old || old.trip !== trip) return { ok: false, error: "not_found" };
    const moved = old.ident !== f.ident || old.dep_date !== f.dep_date;
    await db.batch([
      db.prepare(
        `UPDATE trv_flights SET leg = ?, ident = ?, dep_date = ?, dep_time = ?, from_code = ?, to_code = ?, arr_date = ?, arr_time = ?, updated = ?, next_check = ?
         ${moved ? ", status = 'scheduled', dep_sched = NULL, dep_est = NULL, dep_act = NULL, arr_sched = NULL, arr_est = NULL, arr_act = NULL, dep_utc = NULL, arr_utc = NULL, dep_gate = NULL, dep_terminal = NULL, arr_gate = NULL, arr_terminal = NULL, source = NULL, source_ref = NULL, alert_id = NULL, changed = NULL" : ""}
         WHERE id = ?`,
      ).bind(f.leg, f.ident, f.dep_date, f.dep_time, f.from_code, f.to_code, f.arr_date, f.arr_time, nowIso, nowIso, id),
      db.prepare("DELETE FROM trv_flight_people WHERE flight = ?").bind(id),
      ...travelers.map((p) => db.prepare("INSERT INTO trv_flight_people(flight, person) VALUES(?, ?)").bind(id, p)),
    ]);
    if (moved && old.alert_id) await dropAlert(env, old.alert_id);
  } else {
    fid = crypto.randomUUID();
    await db.batch([
      db.prepare(
        `INSERT INTO trv_flights(id, business, trip, leg, ident, dep_date, dep_time, from_code, to_code, arr_date, arr_time, created, updated, next_check)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(fid, business, trip, f.leg, f.ident, f.dep_date, f.dep_time, f.from_code, f.to_code, f.arr_date, f.arr_time, nowIso, nowIso, nowIso),
      ...travelers.map((p) => db.prepare("INSERT INTO trv_flight_people(flight, person) VALUES(?, ?)").bind(fid, p)),
    ]);
  }
  await syncDeal(db, business, trip, now);
  // Real data now, when a source is set up: it fills the airports and times, or says the flight isn't known.
  if (sources(env).length) await refreshFlight(db, env, business, fid!, origin, now, { quiet: true });
  for (const p of travelers) await schedulePhotoDelete(db, p, now);
  return { ok: true, id: fid! };
}

export async function removeFlight(db: D1Database, env: CrmEnv, business: string, trip: string, id: string, now: Date): Promise<boolean> {
  const f = await flightById(db, business, id);
  if (!f || f.trip !== trip) return false;
  await db.batch([
    db.prepare("UPDATE trv_flights SET archived = ?, next_check = NULL WHERE id = ?").bind(now.toISOString(), id),
    db.prepare("DELETE FROM trv_flight_people WHERE flight = ?").bind(id),
  ]);
  if (f.alert_id) await dropAlert(env, f.alert_id);
  await syncDeal(db, business, trip, now);
  return true;
}

/**
 * Keeps a deal in step with its flights: its dates and its first flight there and back (for the reminders and the
 * group messages), and a wallet card for each traveler (cards of people no longer flying are removed).
 */
export async function syncDeal(db: D1Database, business: string, trip: string, now: Date): Promise<void> {
  const flights = await flightsOf(db, [trip]);
  const nowIso = now.toISOString();
  if (flights.length) {
    const out = flights.find((f) => f.leg === "out") ?? flights[0];
    const ret = [...flights].reverse().find((f) => f.leg === "ret") ?? null;
    const last = flights[flights.length - 1];
    const time = (f: FlightRow) => (f.dep_sched ?? f.dep_est)?.slice(11, 16) ?? f.dep_time;
    await db.prepare(
      `UPDATE trips SET out_date = ?, out_time = ?, out_flight = ?, out_from = ?, out_to = ?, ret_date = ?, ret_time = ?, ret_flight = ?, ret_from = ?, ret_to = ?, updated = ? WHERE id = ?`,
    ).bind(out.dep_date, time(out), out.ident, out.from_code, out.to_code, ret ? ret.dep_date : last !== out ? last.arr_date ?? last.dep_date : null, ret ? time(ret) : null,
      ret?.ident ?? null, ret?.from_code ?? null, ret?.to_code ?? null, nowIso, trip).run();
  }
  // One card per traveler of the deal.
  const travelers = [...new Set(flights.flatMap((f) => f.people))];
  const cards = (await db.prepare("SELECT id, trv_person FROM customers WHERE trip = ? AND archived IS NULL").bind(trip).all<{ id: string; trv_person: string | null }>()).results ?? [];
  const stmts: D1PreparedStatement[] = [];
  for (const c of cards) if (c.trv_person && !travelers.includes(c.trv_person)) stmts.push(db.prepare("UPDATE customers SET archived = ? WHERE id = ?").bind(nowIso, c.id));
  for (const p of travelers) {
    if (cards.some((c) => c.trv_person === p)) continue;
    const person = await db.prepare("SELECT name, email, phone FROM trv_people WHERE id = ?").bind(p).first<{ name: string; email: string | null; phone: string | null }>();
    if (!person) continue;
    const cid = crypto.randomUUID();
    const key = randomToken(24);
    const scan = randomToken(16);
    stmts.push(db.prepare(
      `INSERT INTO customers(id, business, name, phone, token, stamps, target, created, card_hash, scan_code, source, trip, trip_key, email, trv_person)
       VALUES(?, ?, ?, ?, ?, 0, 1, ?, ?, ?, 'travel', ?, ?, ?, ?)`,
    ).bind(cid, business, person.name, `trip:${cid}`, scan, nowIso, await sha256(key), scan, trip, key, person.email, p));
  }
  if (stmts.length) await db.batch(stmts);
  await refreshDealCards(db, trip, now);
}

async function refreshDealCards(db: D1Database, trip: string, now: Date) {
  const cards = (await db.prepare("SELECT id FROM customers WHERE trip = ? AND archived IS NULL").bind(trip).all<{ id: string }>()).results ?? [];
  for (const c of cards) await refreshCard(db, c.id, now);
}

/** The address AeroAPI pushes this flight's events to: a token tied to the flight, not guessable. */
export async function hookToken(env: CrmEnv, flight: string): Promise<string> {
  return (await sha256(`${env.TRAVEL_HOOK_SECRET ?? env.AEROAPI_KEY ?? "perkly"}:${flight}`)).slice(0, 32);
}

/**
 * Looks a flight up again: what changed is written on the flight and its log, and the travelers are told about the
 * changes that matter (unless `quiet`, as when the agent has just typed the flight in).
 */
export async function refreshFlight(db: D1Database, env: CrmEnv, business: string, id: string, origin: string, now: Date, opts: { quiet?: boolean } = {}): Promise<{ found: boolean; changes: number }> {
  const f = await flightById(db, business, id);
  if (!f) return { found: false, changes: 0 };
  const nowIso = now.toISOString();
  const got = await lookupFlight(db, env, f.ident, f.dep_date, now);
  if (!got) {
    const next = nextCheck({ status: f.status, dep_utc: f.dep_utc, dep_date: f.dep_date, dep_time: f.dep_time, arr_utc: f.arr_utc, alert: !!f.alert_id }, now);
    await db.prepare("UPDATE trv_flights SET checked = ?, next_check = ? WHERE id = ?").bind(nowIso, next?.toISOString() ?? null, id).run();
    return { found: false, changes: 0 };
  }
  const s = got.snap;
  // Keep what a backup source doesn't know (Aviationstack has no UTC instants; the zones may come from another).
  const merged: Snap = {
    ...s, dep_utc: s.dep_utc ?? f.dep_utc, arr_utc: s.arr_utc ?? f.arr_utc, dep_tz: s.dep_tz ?? f.dep_tz, arr_tz: s.arr_tz ?? f.arr_tz,
    dep_terminal: s.dep_terminal ?? f.dep_terminal, dep_gate: s.dep_gate ?? f.dep_gate, arr_terminal: s.arr_terminal ?? f.arr_terminal, arr_gate: s.arr_gate ?? f.arr_gate, ref: s.ref ?? f.source_ref,
  };
  const first = !f.checked || !f.source;
  const changes = first ? [] : diffFlight(f, merged);
  let alertId = f.alert_id;
  if (!alertId && env.AEROAPI_KEY && (got.source === "aeroapi" || Date.parse(f.dep_date + "T00:00:00Z") - now.getTime() < 3 * 86_400_000)) {
    alertId = await setAlert(env, f.ident, f.dep_date, `${origin}/api/travel/flight-hook?f=${encodeURIComponent(id)}&t=${await hookToken(env, id)}`);
  }
  const next = nextCheck({ status: merged.status, dep_utc: merged.dep_utc, dep_date: f.dep_date, dep_time: f.dep_time, arr_utc: merged.arr_utc, alert: !!alertId }, now);
  await db.prepare(
    `UPDATE trv_flights SET status = ?, dep_sched = ?, dep_est = ?, dep_act = ?, arr_sched = ?, arr_est = ?, arr_act = ?, dep_utc = ?, arr_utc = ?,
       dep_terminal = ?, dep_gate = ?, arr_terminal = ?, arr_gate = ?, baggage = ?, dep_tz = ?, arr_tz = ?, source = ?, source_ref = ?, alert_id = ?, checked = ?, next_check = ?,
       from_code = COALESCE(from_code, ?), to_code = COALESCE(to_code, ?), dep_time = COALESCE(dep_time, ?), arr_date = COALESCE(arr_date, ?), arr_time = COALESCE(arr_time, ?)
       ${changes.length ? ", changed = ?" : ""}
     WHERE id = ?`,
  ).bind(
    merged.status, merged.dep_sched, merged.dep_est, merged.dep_act, merged.arr_sched, merged.arr_est, merged.arr_act, merged.dep_utc, merged.arr_utc,
    merged.dep_terminal, merged.dep_gate, merged.arr_terminal, merged.arr_gate, merged.baggage, merged.dep_tz, merged.arr_tz, got.source, merged.ref, alertId, nowIso, next?.toISOString() ?? null,
    merged.from, merged.to, merged.dep_sched?.slice(11, 16) ?? null, merged.arr_sched?.slice(0, 10) ?? null, merged.arr_sched?.slice(11, 16) ?? null,
    ...(changes.length ? [nowIso] : []), id,
  ).run();
  if (first || changes.length) await syncDeal(db, business, f.trip, now);
  if (!changes.length) return { found: true, changes: 0 };

  // The log on the client's file, and one message to each traveler for all that matters in this change.
  const deal = await db.prepare("SELECT t.dest, t.client, b.name, b.color, b.reward, b.travel_phone, b.travel_sms_from FROM trips t JOIN businesses b ON b.id = t.business WHERE t.id = ?")
    .bind(f.trip).first<{ dest: string; client: string | null; name: string; color: string; reward: string; travel_phone: string | null; travel_sms_from: string | null }>();
  const agency = { id: business, name: deal?.name ?? "", color: deal?.color ?? "#000", reward: deal?.reward ?? "", travel_phone: deal?.travel_phone ?? null } as Agency;
  const lang = await agencyLang(db, agency);
  // "Delayed" says less than the new time: with a moved departure, the travelers get the time only.
  const moved = changes.some((c) => c.kind === "dep_time" && c.tell);
  const texts = changes.filter((c) => !(moved && c.kind === "status" && c.after === "delayed"))
    .map((c) => changeText(c, { ...f, to_code: merged.to ?? f.to_code }, deal?.dest ?? "", lang)).filter((t): t is string => !!t);
  const eventIds: string[] = [];
  const stmts: D1PreparedStatement[] = [];
  for (const c of changes) {
    const eid = crypto.randomUUID();
    eventIds.push(eid);
    const text = changeText({ ...c, tell: true }, { ...f, to_code: merged.to ?? f.to_code }, deal?.dest ?? "", lang) ?? `${f.ident}: ${c.kind} ${c.before ?? "—"} → ${c.after ?? "—"}`;
    stmts.push(db.prepare("INSERT INTO trv_flight_events(id, business, flight, kind, before, after, text, told, at) VALUES(?, ?, ?, ?, ?, ?, ?, 0, ?)").bind(eid, business, id, c.kind, c.before, c.after, text, nowIso));
  }
  await db.batch(stmts);
  if (texts.length && !opts.quiet && deal?.client) {
    const told = await tellFlight(db, env, agency, deal.client, f, [...new Set(texts)].join(" "), deal.travel_sms_from, now);
    await db.prepare(`UPDATE trv_flight_events SET told = ? WHERE id IN (${eventIds.map(() => "?").join(", ")})`).bind(told, ...eventIds).run();
  }
  return { found: true, changes: changes.length };
}

/**
 * Tells the travelers of a flight: a message on each one's wallet card (an iPhone notification, a Google notice),
 * an email and an SMS (to the person's own address and phone, else the client's, each address once). Every send
 * is logged on the client's file. Returns how many people were told.
 */
async function tellFlight(db: D1Database, env: CrmEnv, agency: Agency, client: string, f: FlightRow, text: string, smsFrom: string | null, now: Date): Promise<number> {
  const nowIso = now.toISOString();
  const c = await db.prepare("SELECT phone, email, sms FROM trv_clients WHERE id = ?").bind(client).first<{ phone: string | null; email: string | null; sms: number }>();
  const people = (await db.prepare(
    `SELECT p.id, p.name, p.phone, p.email, cu.id AS card, cu.google_wallet FROM trv_flight_people fp JOIN trv_people p ON p.id = fp.person
       LEFT JOIN customers cu ON cu.trv_person = p.id AND cu.trip = ? AND cu.archived IS NULL
     WHERE fp.flight = ? AND p.archived IS NULL`,
  ).bind(f.trip, f.id).all<{ id: string; name: string; phone: string | null; email: string | null; card: string | null; google_wallet: string | null }>()).results ?? [];
  const sentEmail = new Set<string>(), sentSms = new Set<string>();
  const log: D1PreparedStatement[] = [];
  const note = (person: string, channel: string, dest: string | null, status: string, error: string | null) =>
    log.push(db.prepare("INSERT INTO trv_notices(id, business, client, person, flight, channel, dest, status, error, text, at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), agency.id, client, person, f.id, channel, dest, status, error, text, nowIso));
  const mask = (v: string) => (v.includes("@") ? v.replace(/^(.).*(@.*)$/, "$1•••$2") : "•••" + v.slice(-4));
  for (const p of people) {
    const first = p.name.split(" ")[0];
    const personal = `${first}, ${text}`;
    if (p.card) {
      await db.prepare("UPDATE customers SET lib_msg = ?, lib_msg_at = ? WHERE id = ?").bind(personal, nowIso, p.card).run();
      if (p.google_wallet) {
        await db.prepare("INSERT OR IGNORE INTO wallet_outbox(id, business, customer, kind, not_before, created) VALUES(?, ?, ?, 'lib', ?, ?)")
          .bind(`trvf:${f.id}:${nowIso}:${p.card}`, agency.id, p.card, nowIso, nowIso).run();
      }
      await refreshCard(db, p.card, now);
      note(p.id, "wallet", null, "sent", null);
    }
    const email = p.email ?? c?.email ?? null;
    if (email && !sentEmail.has(email)) {
      sentEmail.add(email);
      const ok = mailReady(env) && (await sendMail(env, simpleMail(email, `${agency.name}: ${f.ident}`, [personal, agency.travel_phone ? `${agency.name} · ${agency.travel_phone}` : agency.name], [], undefined)));
      note(p.id, "email", mask(email), ok ? "sent" : "failed", ok ? null : mailReady(env) ? "send_failed" : "not_configured");
    }
    const phone = smsNumber(p.phone ?? c?.phone ?? null);
    if (phone && c?.sms !== 0 && !sentSms.has(phone)) {
      sentSms.add(phone);
      if (smsReady(env)) {
        const err = await sendSms(env, phone, `${personal} ${agency.name}${agency.travel_phone ? " " + agency.travel_phone : ""}`, `trv-${f.id.slice(0, 8)}-${p.id.slice(0, 8)}`, smsFrom);
        note(p.id, "sms", mask(phone), err ? "failed" : "sent", err);
      } else note(p.id, "sms", mask(phone), "skipped", "not_configured");
    }
  }
  if (log.length) await db.batch(log);
  return people.length;
}

/** The flights whose time to look again came (the scheduled job, every few minutes). */
export async function runFlightChecks(db: D1Database, env: CrmEnv, origin: string, now: Date, max = 25): Promise<number> {
  if (!sources(env).length) return 0;
  const due = (await db.prepare(
    `SELECT f.id, f.business FROM trv_flights f JOIN trips t ON t.id = f.trip JOIN businesses b ON b.id = f.business
     WHERE f.archived IS NULL AND t.archived IS NULL AND b.archived IS NULL AND f.next_check IS NOT NULL AND f.next_check <= ? ORDER BY f.next_check LIMIT ?`,
  ).bind(now.toISOString(), max).all<{ id: string; business: string }>()).results ?? [];
  for (const d of due) {
    try {
      await refreshFlight(db, env, d.business, d.id, origin, now);
    } catch (e) {
      console.error("flight check failed:", e);
      await db.prepare("UPDATE trv_flights SET next_check = ? WHERE id = ?").bind(new Date(now.getTime() + 30 * 60_000).toISOString(), d.id).run();
    }
  }
  return due.length;
}

/** A push from AeroAPI: if the token matches, the flight is looked at again now. */
export async function onFlightHook(db: D1Database, env: CrmEnv, flight: string, token: string, origin: string, now: Date): Promise<boolean> {
  if (!flight || token !== (await hookToken(env, flight))) return false;
  const f = await db.prepare("SELECT business FROM trv_flights WHERE id = ? AND archived IS NULL").bind(flight).first<{ business: string }>();
  if (!f) return true;
  await refreshFlight(db, env, f.business, flight, origin, now);
  return true;
}

/** Deletes passport photos whose time came. */
export async function purgePassportPhotos(db: D1Database, now: Date): Promise<number> {
  const today = israelDate(now);
  const rows = (await db.prepare("SELECT id FROM trv_files WHERE kind = 'passport' AND delete_after IS NOT NULL AND delete_after < ? LIMIT 50").bind(today).all<{ id: string }>()).results ?? [];
  for (const r of rows) await db.batch([db.prepare("UPDATE trv_people SET passport_photo = NULL WHERE passport_photo = ?").bind(r.id), ...fileDeletes(db, r.id)]);
  return rows.length;
}

// ---- The account ----

export type LedgerRow = { id: string; trip: string | null; kind: string; amount: number; method: string | null; date: string; reference: string | null; note: string | null; created: string; voided: string | null };

export async function ledgerOf(db: D1Database, client: string): Promise<LedgerRow[]> {
  return (await db.prepare("SELECT id, trip, kind, amount, method, date, reference, note, created, voided FROM trv_ledger WHERE client = ? ORDER BY date DESC, created DESC LIMIT 500").bind(client).all<LedgerRow>()).results ?? [];
}

export async function addLedger(db: D1Database, business: string, client: string, r: LedgerInput, by: string, now: Date): Promise<string | null> {
  if (r.trip && !(await dealById(db, business, client, r.trip))) return null;
  const id = crypto.randomUUID();
  await db.prepare("INSERT INTO trv_ledger(id, business, client, trip, kind, amount, method, date, reference, note, created, created_by) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, business, client, r.trip, r.kind, r.amount, r.method, r.date, r.reference, r.note, now.toISOString(), by).run();
  return id;
}

/** A line entered by mistake is voided, not deleted: the account keeps its history. */
export async function voidLedger(db: D1Database, business: string, client: string, id: string, by: string, now: Date): Promise<boolean> {
  const r = await db.prepare("UPDATE trv_ledger SET voided = ?, voided_by = ? WHERE id = ? AND client = ? AND business = ? AND voided IS NULL").bind(now.toISOString(), by, id, client, business).run();
  return !!r.meta.changes;
}

// ---- The whole file ----

export async function clientFile(db: D1Database, env: CrmEnv, business: string, id: string, today: string) {
  const client = await clientById(db, business, id);
  if (!client) return null;
  const [people, deals, ledger, files, notices, access] = await Promise.all([
    peopleOf(db, id),
    dealsOf(db, id),
    ledgerOf(db, id),
    db.prepare("SELECT id, person, trip, kind, name, mime, bytes, created, delete_after FROM trv_files WHERE client = ? ORDER BY created DESC").bind(id).all<{ id: string; person: string | null; trip: string | null; kind: string; name: string; mime: string; bytes: number; created: string; delete_after: string | null }>(),
    db.prepare("SELECT id, person, flight, channel, dest, status, error, text, at FROM trv_notices WHERE client = ? ORDER BY at DESC LIMIT 100").bind(id).all<{ id: string; person: string | null; flight: string | null; channel: string; dest: string | null; status: string; error: string | null; text: string; at: string }>(),
    db.prepare("SELECT a.what, a.person, a.at, COALESCE(u.name, u.email, a.by) AS who FROM trv_access a LEFT JOIN users u ON u.id = a.by WHERE a.client = ? ORDER BY a.at DESC LIMIT 30").bind(id).all<{ what: string; person: string | null; at: string; who: string }>(),
  ]);
  const flights = await flightsOf(db, deals.map((d) => d.id));
  const events = flights.length
    ? (await db.prepare(`SELECT id, flight, kind, before, after, text, told, seen, at FROM trv_flight_events WHERE flight IN (${flights.map(() => "?").join(", ")}) ORDER BY at DESC LIMIT 60`)
      .bind(...flights.map((f) => f.id)).all<{ id: string; flight: string; kind: string; before: string | null; after: string | null; text: string; told: number; seen: string | null; at: string }>()).results ?? []
    : [];
  const cards = deals.length
    ? (await db.prepare(`SELECT id, trip, trv_person, trip_key, google_wallet, (SELECT COUNT(*) FROM apple_registrations r WHERE r.serial = customers.id) AS apple FROM customers WHERE trip IN (${deals.map(() => "?").join(", ")}) AND archived IS NULL`)
      .bind(...deals.map((d) => d.id)).all<{ id: string; trip: string; trv_person: string | null; trip_key: string; google_wallet: string | null; apple: number }>()).results ?? []
    : [];
  // Passports that won't do for an upcoming trip.
  const warnings: { person: string; trip: string; kind: "expired" | "short" | "missing" }[] = [];
  for (const d of deals) {
    if ((d.ret_date ?? d.out_date) < today || d.status === "canceled") continue;
    const travelers = new Set(flights.filter((f) => f.trip === d.id).flatMap((f) => f.people));
    for (const p of people.filter((x) => travelers.has(x.id))) {
      const w = p.passport_expiry ? passportWarning(p.passport_expiry, d.out_date, d.ret_date ?? d.out_date) : "missing";
      if (w) warnings.push({ person: p.id, trip: d.id, kind: w });
    }
  }
  return {
    client, people, deals, flights, events, ledger, account: balanceOf(ledger), files: files.results ?? [], notices: notices.results ?? [], access: access.results ?? [], cards, warnings,
    vault: vaultReady(env),
  };
}

export async function markSeen(db: D1Database, business: string, client: string, now: Date): Promise<void> {
  await db.prepare(
    `UPDATE trv_flight_events SET seen = ? WHERE seen IS NULL AND business = ? AND flight IN (SELECT f.id FROM trv_flights f JOIN trips t ON t.id = f.trip WHERE t.client = ?)`,
  ).bind(now.toISOString(), business, client).run();
}

/** All the agency's flights in the coming days (the flights board), with their clients and travelers. */
export async function flightsBoard(db: D1Database, business: string, from: string, to: string) {
  return (await db.prepare(
    `SELECT f.id, f.trip, f.ident, f.dep_date, f.dep_time, f.from_code, f.to_code, f.status, f.dep_sched, f.dep_est, f.dep_act, f.arr_sched, f.arr_est, f.dep_gate, f.dep_terminal, f.changed, f.checked, f.source,
       t.dest, c.id AS client, c.name AS client_name, c.number AS client_number,
       (SELECT group_concat(p.name, ', ') FROM trv_flight_people fp JOIN trv_people p ON p.id = fp.person WHERE fp.flight = f.id) AS travelers,
       (SELECT COUNT(*) FROM trv_flight_events e WHERE e.flight = f.id AND e.seen IS NULL AND e.told > 0) AS unseen
     FROM trv_flights f JOIN trips t ON t.id = f.trip JOIN trv_clients c ON c.id = t.client
     WHERE f.business = ? AND f.archived IS NULL AND t.archived IS NULL AND f.dep_date BETWEEN ? AND ?
     ORDER BY f.dep_date, COALESCE(f.dep_est, f.dep_sched, f.dep_date || ' ' || COALESCE(f.dep_time, '99:99')) LIMIT 400`,
  ).bind(business, from, to).all()).results ?? [];
}

/** The latest flight changes of the agency (the changes feed). */
export async function recentChanges(db: D1Database, business: string, limit = 50) {
  return (await db.prepare(
    `SELECT e.id, e.kind, e.before, e.after, e.text, e.told, e.seen, e.at, f.ident, f.dep_date, c.id AS client, c.name AS client_name, c.number AS client_number
     FROM trv_flight_events e JOIN trv_flights f ON f.id = e.flight JOIN trips t ON t.id = f.trip JOIN trv_clients c ON c.id = t.client
     WHERE e.business = ? ORDER BY e.at DESC LIMIT ?`,
  ).bind(business, limit).all()).results ?? [];
}

// ---- Bringing over the trips made before client files ----

/**
 * Turns the agency's trips that have no client file into client files: one file per trip, named after its first
 * passenger, with every passenger as a person of the file, the trip as a deal and its flights (there and back) with
 * all its passengers. The passengers keep their wallet cards. Idempotent; the agency can split files later.
 */
export async function adoptOldTrips(db: D1Database, business: string, by: string, now: Date): Promise<number> {
  const trips = (await db.prepare("SELECT id, out_flight, out_from, out_to, out_date, out_time, ret_flight, ret_from, ret_to, ret_date, ret_time FROM trips WHERE business = ? AND client IS NULL AND archived IS NULL LIMIT 100")
    .bind(business).all<{ id: string; out_flight: string | null; out_from: string | null; out_to: string | null; out_date: string; out_time: string | null; ret_flight: string | null; ret_from: string | null; ret_to: string | null; ret_date: string | null; ret_time: string | null }>()).results ?? [];
  const nowIso = now.toISOString();
  for (const t of trips) {
    const pax = (await db.prepare("SELECT id, name, email FROM customers WHERE trip = ? AND archived IS NULL ORDER BY created").bind(t.id).all<{ id: string; name: string; email: string | null }>()).results ?? [];
    const cid = crypto.randomUUID();
    const stmts: D1PreparedStatement[] = [
      db.prepare(
        `INSERT INTO trv_clients(id, business, number, name, email, created, updated, created_by)
         SELECT ?1, ?2, COALESCE((SELECT MAX(number) FROM trv_clients WHERE business = ?2), 1000) + 1, ?3, ?4, ?5, ?5, ?6`,
      ).bind(cid, business, pax[0]?.name ?? "לקוח", pax[0]?.email ?? null, nowIso, by),
      db.prepare("UPDATE trips SET client = ? WHERE id = ? AND client IS NULL").bind(cid, t.id),
    ];
    const pids: string[] = [];
    pax.forEach((p, i) => {
      const pid = crypto.randomUUID();
      pids.push(pid);
      stmts.push(db.prepare("INSERT INTO trv_people(id, business, client, relation, name, email, created, updated) VALUES(?, ?, ?, ?, ?, ?, ?, ?)").bind(pid, business, cid, i === 0 ? "self" : "other", p.name, p.email, nowIso, nowIso));
      stmts.push(db.prepare("UPDATE customers SET trv_person = ? WHERE id = ?").bind(pid, p.id));
    });
    if (!pax.length) stmts.push(db.prepare("INSERT INTO trv_people(id, business, client, relation, name, created, updated) VALUES(?, ?, ?, 'self', 'לקוח', ?, ?)").bind(crypto.randomUUID(), business, cid, nowIso, nowIso));
    const legs = [
      t.out_flight ? { leg: "out", ident: t.out_flight, date: t.out_date, time: t.out_time, from: t.out_from, to: t.out_to } : null,
      t.ret_flight && t.ret_date ? { leg: "ret", ident: t.ret_flight, date: t.ret_date, time: t.ret_time, from: t.ret_from, to: t.ret_to } : null,
    ].filter((x): x is NonNullable<typeof x> => !!x);
    for (const l of legs) {
      const fid = crypto.randomUUID();
      stmts.push(db.prepare(
        `INSERT INTO trv_flights(id, business, trip, leg, ident, dep_date, dep_time, from_code, to_code, created, updated, next_check) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(fid, business, t.id, l.leg, l.ident.toUpperCase().replace(/\s+/g, ""), l.date, l.time, l.from, l.to, nowIso, nowIso, nowIso));
      for (const pid of pids) stmts.push(db.prepare("INSERT INTO trv_flight_people(flight, person) VALUES(?, ?)").bind(fid, pid));
    }
    await db.batch(stmts);
  }
  return trips.length;
}
