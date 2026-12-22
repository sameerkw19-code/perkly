// Perkly Workshops on the server: groups and their sessions, participants and their cards, attendance, payments,
// messages and reminders. A participant is a customers row of the business (program 'workshops') with a group and a
// private key; the key is the card secret (card_hash = sha256(key)), so /c/<key> and the wallet routes work as usual.
import { randomToken, sha256 } from "./crypto";
import { liveDesign } from "./designs";
import { cardLang } from "../design";
import { refreshCard } from "./events";
import { mailReady, sendMail, simpleMail, type MailEnv } from "./mailer";
import { israelDate } from "../library";
import { passedDueStages } from "../programs";
import {
  AHEAD_WEEKS, cancelText, cleanReminder, cleanStaff, type Audience, type Staff, dayDate, defaultReminders, fillWsText, plusDays, REMINDER_WINDOW_MS, reminderTime, scheduleDates, scheduleLine,
  sessionStart, wsWords, type Group, type GroupInput, type ParticipantInput, type Reminder, type Session, type WsState,
} from "../workshops";

export type WsBusiness = { id: string; name: string; color: string; reward: string; ws_phone: string | null };

export type Participant = {
  id: string; name: string; contact: string | null; ws_phone: string | null; email: string | null; ws_key: string | null;
  due_date: string | null; google_wallet: string | null; apple: number; present: number; held: number;
};

const GROUP_COLS = "id, name, teacher, place, days, time, minutes, start_date, end_date, sessions_total, price, course, staff";
const SESSION_COLS = "id, grp, date, time, starts_at, place, note, source, canceled";

export async function wsBusiness(db: D1Database, id: string): Promise<WsBusiness | null> {
  return db.prepare("SELECT id, name, color, reward, ws_phone FROM businesses WHERE id = ? AND program = 'workshops' AND archived IS NULL").bind(id).first<WsBusiness>();
}

/** The business's card language (Hebrew, Arabic or English): its messages follow it. */
export async function wsLang(db: D1Database, b: WsBusiness): Promise<string> {
  return cardLang(await liveDesign(db, b));
}

export async function groupById(db: D1Database, business: string, id: unknown): Promise<Group | null> {
  if (typeof id !== "string" || !id) return null;
  return db.prepare(`SELECT ${GROUP_COLS} FROM ws_groups WHERE id = ? AND business = ? AND archived IS NULL`).bind(id, business).first<Group>();
}

/** The participants of a group (or those in no group: `null`), with their attendance so far. */
export async function participants(db: D1Database, business: string, group: string | null, nowIso: string): Promise<Participant[]> {
  const where = group ? "c.ws_group = ?2" : "c.ws_group IS NULL AND ?2 IS NULL";
  return (await db.prepare(
    `SELECT c.id, c.name, c.ws_contact AS contact, c.ws_phone, c.email, c.ws_key, c.due_date, c.google_wallet,
       (SELECT COUNT(*) FROM apple_registrations r WHERE r.serial = c.id) AS apple,
       (SELECT COUNT(*) FROM ws_attendance a WHERE a.customer = c.id AND a.present = 1) AS present,
       (SELECT COUNT(*) FROM ws_sessions s WHERE s.grp = c.ws_group AND s.canceled IS NULL AND s.starts_at <= ?3 AND s.date >= substr(c.created, 1, 10)) AS held
     FROM customers c WHERE c.business = ?1 AND c.archived IS NULL AND ${where} ORDER BY c.name COLLATE NOCASE LIMIT 400`,
  ).bind(business, group, nowIso).all<Participant>()).results ?? [];
}

export type GroupRow = Group & { count: number; next: Session | null; held: number; left: number | null };

/** The business's groups, each with its participant count, next session and sessions held and left. */
export async function listGroups(db: D1Database, business: string, now: Date): Promise<GroupRow[]> {
  const nowIso = now.toISOString();
  const groups = (await db.prepare(`SELECT ${GROUP_COLS} FROM ws_groups WHERE business = ? AND archived IS NULL ORDER BY name COLLATE NOCASE`).bind(business).all<Group>()).results ?? [];
  if (!groups.length) return [];
  const [counts, sessions] = await Promise.all([
    db.prepare("SELECT ws_group AS g, COUNT(*) AS n FROM customers WHERE business = ? AND archived IS NULL AND ws_group IS NOT NULL GROUP BY ws_group").bind(business).all<{ g: string; n: number }>(),
    db.prepare(`SELECT ${SESSION_COLS} FROM ws_sessions WHERE business = ? AND canceled IS NULL ORDER BY starts_at`).bind(business).all<Session>(),
  ]);
  return groups.map((g) => {
    const mine = (sessions.results ?? []).filter((s) => s.grp === g.id);
    const ahead = mine.filter((s) => s.starts_at > nowIso);
    return {
      ...g,
      count: counts.results?.find((c) => c.g === g.id)?.n ?? 0,
      next: ahead[0] ?? null,
      held: mine.length - ahead.length,
      left: g.end_date || g.sessions_total ? ahead.length : null,
    };
  });
}

/** A group's sessions from `from` (a date), with how many were marked present at each. */
export async function sessionsOf(db: D1Database, business: string, group: string, from: string, limit = 60): Promise<(Session & { marked: number; came: number })[]> {
  return (await db.prepare(
    `SELECT ${SESSION_COLS.split(", ").map((c) => "s." + c).join(", ")},
       (SELECT COUNT(*) FROM ws_attendance a WHERE a.session = s.id) AS marked,
       (SELECT COUNT(*) FROM ws_attendance a WHERE a.session = s.id AND a.present = 1) AS came
     FROM ws_sessions s WHERE s.business = ? AND s.grp = ? AND s.date >= ? ORDER BY s.starts_at LIMIT ?`,
  ).bind(business, group, from, limit).all<Session & { marked: number; came: number }>()).results ?? [];
}

/** Today's sessions of all the groups (the attendance screen opens on them). */
export async function sessionsOn(db: D1Database, business: string, date: string): Promise<(Session & { group: string; marked: number; came: number; people: number })[]> {
  return (await db.prepare(
    `SELECT ${SESSION_COLS.split(", ").map((c) => "s." + c).join(", ")}, g.name AS "group",
       (SELECT COUNT(*) FROM ws_attendance a WHERE a.session = s.id) AS marked,
       (SELECT COUNT(*) FROM ws_attendance a WHERE a.session = s.id AND a.present = 1) AS came,
       (SELECT COUNT(*) FROM customers c WHERE c.ws_group = s.grp AND c.archived IS NULL) AS people
     FROM ws_sessions s JOIN ws_groups g ON g.id = s.grp WHERE s.business = ? AND s.date = ? AND g.archived IS NULL ORDER BY s.starts_at`,
  ).bind(business, date).all<Session & { group: string; marked: number; came: number; people: number }>()).results ?? [];
}

/**
 * Brings a group's sessions in line with its schedule: regular meetings from today up to its end (or AHEAD_WEEKS
 * ahead) are added; regular meetings ahead that no longer fit (another weekday, time or end date) are removed unless
 * someone was already marked at them. Past sessions and those added by hand stay as they are.
 */
export async function syncSessions(db: D1Database, business: string, g: Group, now: Date): Promise<void> {
  const today = israelDate(now);
  const until = plusDays(today, AHEAD_WEEKS * 7);
  const want = scheduleDates(g, until).filter((d) => d >= today);
  const existing = (await db.prepare(`SELECT ${SESSION_COLS} FROM ws_sessions WHERE grp = ? AND date >= ?`).bind(g.id, today).all<Session>()).results ?? [];
  const marked = new Set(((await db.prepare("SELECT DISTINCT a.session FROM ws_attendance a JOIN ws_sessions s ON s.id = a.session WHERE s.grp = ? AND s.date >= ?").bind(g.id, today).all<{ session: string }>()).results ?? []).map((r) => r.session));
  const stmts: D1PreparedStatement[] = [];
  const keep = new Set<string>();
  for (const s of existing) {
    if (s.source !== "schedule") continue;
    if (want.includes(s.date) && s.time === g.time && !keep.has(s.date)) { keep.add(s.date); continue; }
    if (marked.has(s.id)) { keep.add(s.date); continue; }
    stmts.push(db.prepare("DELETE FROM ws_sessions WHERE id = ?").bind(s.id));
  }
  const nowIso = now.toISOString();
  for (const d of want) {
    if (keep.has(d)) continue;
    const at = sessionStart(d, g.time);
    if (!at) continue;
    stmts.push(db.prepare("INSERT INTO ws_sessions(id, business, grp, date, time, starts_at, place, source, created) VALUES(?, ?, ?, ?, ?, ?, NULL, 'schedule', ?)")
      .bind(crypto.randomUUID(), business, g.id, d, g.time, at.toISOString(), nowIso));
  }
  if (stmts.length) await db.batch(stmts);
}

/** Every day: open-ended groups get their next weeks of sessions. Run by the scheduled job. */
export async function extendSchedules(db: D1Database, now = new Date()): Promise<number> {
  const today = israelDate(now);
  const horizon = plusDays(today, (AHEAD_WEEKS - 2) * 7);
  const rows = (await db.prepare(
    `SELECT g.business, ${GROUP_COLS.split(", ").map((c) => "g." + c).join(", ")} FROM ws_groups g JOIN businesses b ON b.id = g.business
     WHERE g.archived IS NULL AND b.archived IS NULL AND b.program = 'workshops' AND g.days <> '' AND (g.end_date IS NULL OR g.end_date >= ?1)
       AND COALESCE((SELECT MAX(s.date) FROM ws_sessions s WHERE s.grp = g.id AND s.source = 'schedule'), '') < ?2 LIMIT 100`,
  ).bind(today, horizon).all<Group & { business: string }>()).results ?? [];
  for (const g of rows) await syncSessions(db, g.business, g, now);
  return rows.length;
}

/**
 * Creates or changes a group and its participants. Participants sent with an id keep their card; new ones get a card;
 * those left out leave the group (their card stays, with no group). Every participant's wallet card is refreshed.
 */
export async function saveGroup(db: D1Database, business: string, id: string | null, g: GroupInput, people: ParticipantInput[], now: Date): Promise<string> {
  const nowIso = now.toISOString();
  const groupId = id ?? crypto.randomUUID();
  // The instructor must be one of this business's team.
  const staff = g.staff ? await db.prepare("SELECT id FROM ws_staff WHERE id = ? AND business = ? AND archived IS NULL").bind(g.staff, business).first<{ id: string }>() : null;
  const values = [g.name, g.teacher, g.place, g.days, g.time, g.minutes, g.start_date, g.end_date, g.sessions_total, g.price, g.course, staff?.id ?? null];
  const stmts: D1PreparedStatement[] = [
    id
      ? db.prepare("UPDATE ws_groups SET name = ?, teacher = ?, place = ?, days = ?, time = ?, minutes = ?, start_date = ?, end_date = ?, sessions_total = ?, price = ?, course = ?, staff = ?, updated = ? WHERE id = ? AND business = ?")
        .bind(...values, nowIso, groupId, business)
      : db.prepare("INSERT INTO ws_groups(id, business, name, teacher, place, days, time, minutes, start_date, end_date, sessions_total, price, course, staff, created, updated) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(groupId, business, ...values, nowIso, nowIso),
  ];
  const existing = id ? ((await db.prepare("SELECT id FROM customers WHERE business = ? AND ws_group = ? AND archived IS NULL").bind(business, groupId).all<{ id: string }>()).results ?? []).map((r) => r.id) : [];
  // A participant can be moved here from no group (or another group) by sending their id.
  const sentIds = people.map((p) => p.id).filter((x): x is string => !!x);
  const movable = sentIds.length
    ? ((await db.prepare(`SELECT id FROM customers WHERE business = ? AND archived IS NULL AND id IN (${sentIds.map(() => "?").join(", ")})`).bind(business, ...sentIds).all<{ id: string }>()).results ?? []).map((r) => r.id)
    : [];
  const touched: string[] = [];
  for (const gone of existing.filter((x) => !sentIds.includes(x))) {
    stmts.push(db.prepare("UPDATE customers SET ws_group = NULL WHERE id = ? AND business = ?").bind(gone, business));
    touched.push(gone);
  }
  for (const p of people) {
    if (p.id && movable.includes(p.id)) {
      stmts.push(db.prepare("UPDATE customers SET name = ?, ws_contact = ?, ws_phone = ?, email = ?, ws_group = ? WHERE id = ? AND business = ?")
        .bind(p.name, p.contact, p.phone, p.email, groupId, p.id, business));
      touched.push(p.id);
      continue;
    }
    const cid = crypto.randomUUID();
    const key = randomToken(24);
    const scan = randomToken(16);
    // phone is required and unique per business: siblings share a parent's phone, so the card's own id stands in.
    stmts.push(db.prepare(
      `INSERT INTO customers(id, business, name, phone, token, stamps, target, created, card_hash, scan_code, source, ws_group, ws_key, ws_contact, ws_phone, email)
       VALUES(?, ?, ?, ?, ?, 0, 1, ?, ?, ?, 'workshops', ?, ?, ?, ?, ?)`,
    ).bind(cid, business, p.name, `ws:${cid}`, scan, nowIso, await sha256(key), scan, groupId, key, p.contact, p.phone, p.email));
  }
  await db.batch(stmts);
  const group = await groupById(db, business, groupId);
  if (group) await syncSessions(db, business, group, now);
  // A changed schedule changes everyone's "next session".
  const all = id ? [...new Set([...touched, ...existing])] : [];
  for (const c of all) await refreshCard(db, c, now);
  return groupId;
}

/** Removes a group. Its participants keep their cards, with no group. */
export async function removeGroup(db: D1Database, business: string, id: string, now: Date): Promise<boolean> {
  const g = await groupById(db, business, id);
  if (!g) return false;
  const people = ((await db.prepare("SELECT id FROM customers WHERE business = ? AND ws_group = ? AND archived IS NULL").bind(business, id).all<{ id: string }>()).results ?? []).map((r) => r.id);
  await db.batch([
    db.prepare("UPDATE ws_groups SET archived = ? WHERE id = ? AND business = ?").bind(now.toISOString(), id, business),
    db.prepare("UPDATE customers SET ws_group = NULL WHERE business = ? AND ws_group = ?").bind(business, id),
    db.prepare("DELETE FROM ws_sessions WHERE grp = ? AND starts_at > ? AND NOT EXISTS(SELECT 1 FROM ws_attendance a WHERE a.session = ws_sessions.id)").bind(id, now.toISOString()),
  ]);
  for (const c of people) await refreshCard(db, c, now);
  return true;
}

/** Moves a participant into a group (or out of every group: null). Their card shows the new group from now on. */
export async function moveParticipant(db: D1Database, business: string, id: string, group: string | null, now: Date): Promise<boolean> {
  const r = await db.prepare("UPDATE customers SET ws_group = ? WHERE id = ? AND business = ? AND archived IS NULL").bind(group, id, business).run();
  if (r.meta.changes) await refreshCard(db, id, now);
  return !!r.meta.changes;
}

/** Removes a participant's card (it stops working). */
export async function removeParticipant(db: D1Database, business: string, id: string, now: Date): Promise<boolean> {
  const r = await db.prepare("UPDATE customers SET archived = ? WHERE id = ? AND business = ? AND archived IS NULL").bind(now.toISOString(), id, business).run();
  return !!r.meta.changes;
}

// ---- Sessions and attendance ----

export async function sessionById(db: D1Database, business: string, id: unknown): Promise<Session | null> {
  if (typeof id !== "string" || !id) return null;
  return db.prepare(`SELECT ${SESSION_COLS} FROM ws_sessions WHERE id = ? AND business = ?`).bind(id, business).first<Session>();
}

/** Adds a session by hand (an extra meeting, or one moved to another day). */
export async function addSession(db: D1Database, business: string, g: Group, date: string, time: string, place: string | null, note: string | null, now: Date): Promise<string | null> {
  const at = sessionStart(date, time);
  if (!at) return null;
  const id = crypto.randomUUID();
  await db.prepare("INSERT INTO ws_sessions(id, business, grp, date, time, starts_at, place, note, source, created) VALUES(?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?)")
    .bind(id, business, g.id, date, time, at.toISOString(), place, note, now.toISOString()).run();
  await refreshGroup(db, business, g.id, now);
  return id;
}

async function refreshGroup(db: D1Database, business: string, group: string, now: Date): Promise<void> {
  const people = ((await db.prepare("SELECT id FROM customers WHERE business = ? AND ws_group = ? AND archived IS NULL").bind(business, group).all<{ id: string }>()).results ?? []).map((r) => r.id);
  for (const c of people) await refreshCard(db, c, now);
}

/** Cancels a session; when asked, every participant gets a notice on their card (and by email). */
export async function cancelSession(db: D1Database, env: MailEnv, b: WsBusiness, s: Session, notify: boolean, email: boolean, now: Date): Promise<number> {
  await db.prepare("UPDATE ws_sessions SET canceled = ? WHERE id = ? AND business = ?").bind(now.toISOString(), s.id, b.id).run();
  const g = await groupById(db, b.id, s.grp);
  if (!g) return 0;
  if (!notify) { await refreshGroup(db, b.id, g.id, now); return 0; }
  const lang = await wsLang(db, b);
  const today = israelDate(now);
  const people = await recipients(db, b.id, g.id);
  for (const p of people) await tell(db, env, b, p, cancelText(lang, { name: p.name, group: g.name, date: s.date, time: s.time, today }), email, now, `cancel:${s.id}`);
  return people.length;
}

export async function restoreSession(db: D1Database, business: string, s: Session, now: Date): Promise<void> {
  await db.prepare("UPDATE ws_sessions SET canceled = NULL WHERE id = ? AND business = ?").bind(s.id, business).run();
  await refreshGroup(db, business, s.grp, now);
}

/** Who was marked at a session: each participant of the group, present (1), absent (0) or not marked (null). */
export async function attendanceOf(db: D1Database, business: string, s: Session): Promise<{ id: string; name: string; present: number | null }[]> {
  return (await db.prepare(
    `SELECT c.id, c.name, a.present FROM customers c LEFT JOIN ws_attendance a ON a.customer = c.id AND a.session = ?1
     WHERE c.business = ?2 AND c.archived IS NULL AND (c.ws_group = ?3 OR a.session IS NOT NULL) ORDER BY c.name COLLATE NOCASE`,
  ).bind(s.id, business, s.grp).all<{ id: string; name: string; present: number | null }>()).results ?? [];
}

/** Saves the attendance of a session (present or absent per participant) and refreshes the cards that changed. */
export async function markAttendance(db: D1Database, business: string, s: Session, marks: { id: string; present: boolean | null }[], by: string, now: Date): Promise<number> {
  const before = new Map((await attendanceOf(db, business, s)).map((r) => [r.id, r.present]));
  const stmts: D1PreparedStatement[] = [];
  const changed: string[] = [];
  for (const m of marks) {
    if (!before.has(m.id)) continue;
    const want = m.present === null ? null : m.present ? 1 : 0;
    if (before.get(m.id) === want) continue;
    changed.push(m.id);
    stmts.push(want === null
      ? db.prepare("DELETE FROM ws_attendance WHERE session = ? AND customer = ?").bind(s.id, m.id)
      : db.prepare("INSERT OR REPLACE INTO ws_attendance(session, customer, business, present, created, created_by) VALUES(?, ?, ?, ?, ?, ?)").bind(s.id, m.id, business, want, now.toISOString(), by));
  }
  if (stmts.length) await db.batch(stmts);
  for (const c of changed) await refreshCard(db, c, now);
  return changed.length;
}

// ---- Payments ----

/** Sets (or clears) a participant's next payment date. The day before, the card reminds them (lib/server/due-reminders). */
export async function setDue(db: D1Database, business: string, customer: string, date: string | null, now: Date): Promise<boolean> {
  const sent = date ? passedDueStages("workshops", date, now).join(",") || null : null;
  const r = await db.prepare("UPDATE customers SET due_date = ?, due_sent = ?, appt_msg = NULL WHERE id = ? AND business = ? AND archived IS NULL")
    .bind(date, sent, customer, business).run();
  if (r.meta.changes) await refreshCard(db, customer, now);
  return !!r.meta.changes;
}

// ---- The card ----

/** What the card shows for one participant (the face on the web card and both wallet passes). */
export async function wsState(db: D1Database, customerId: string, now = new Date()): Promise<WsState | null> {
  const c = await db.prepare("SELECT c.ws_group, c.due_date, c.created, g.name AS grp_name, g.place AS grp_place, g.end_date, g.sessions_total FROM customers c LEFT JOIN ws_groups g ON g.id = c.ws_group AND g.archived IS NULL WHERE c.id = ?")
    .bind(customerId).first<{ ws_group: string | null; due_date: string | null; created: string; grp_name: string | null; grp_place: string | null; end_date: string | null; sessions_total: number | null }>();
  if (!c) return null;
  const nowIso = now.toISOString();
  const today = israelDate(now);
  const monthStart = `${today.slice(0, 8)}01`;
  if (!c.ws_group || !c.grp_name) {
    // Not in a group: the class card from before (lessons this month, from the station's scans and the attendance lists).
    const m = await db.prepare(
      `SELECT (SELECT COUNT(*) FROM events WHERE customer = ?1 AND kind = 'attend' AND created >= ?2) AS n`,
    ).bind(customerId, (sessionStart(monthStart, "00:00") ?? now).toISOString()).first<{ n: number }>();
    return { group: null, next: null, held: 0, present: 0, left: null, month: m?.n ?? 0, due: c.due_date };
  }
  const row = await db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM ws_sessions s WHERE s.grp = ?1 AND s.canceled IS NULL AND s.starts_at <= ?2 AND s.date >= ?3) AS held,
       (SELECT COUNT(*) FROM ws_attendance a JOIN ws_sessions s ON s.id = a.session WHERE a.customer = ?4 AND a.present = 1 AND s.grp = ?1) AS present,
       (SELECT COUNT(*) FROM ws_sessions s WHERE s.grp = ?1 AND s.canceled IS NULL AND s.starts_at > ?2) AS ahead,
       (SELECT COUNT(*) FROM ws_attendance a WHERE a.customer = ?4 AND a.present = 1 AND a.created >= ?5) AS month`,
  ).bind(c.ws_group, nowIso, c.created.slice(0, 10), customerId, (sessionStart(monthStart, "00:00") ?? now).toISOString()).first<{ held: number; present: number; ahead: number; month: number }>();
  // The next session: from an hour after it started, the one after.
  const next = await db.prepare("SELECT date, time, place FROM ws_sessions WHERE grp = ? AND canceled IS NULL AND starts_at > ? ORDER BY starts_at LIMIT 1")
    .bind(c.ws_group, new Date(now.getTime() - 3_600_000).toISOString()).first<{ date: string; time: string; place: string | null }>();
  return {
    group: c.grp_name,
    next: next ? { ...next, place: next.place ?? c.grp_place } : null,
    // Marked present at a session before they joined (moved in from another day): it counts as held too.
    held: Math.max(row?.held ?? 0, row?.present ?? 0),
    present: row?.present ?? 0,
    left: c.end_date || c.sessions_total ? row?.ahead ?? 0 : null,
    month: row?.month ?? 0,
    due: c.due_date,
  };
}

/** The back of the Apple pass: the group's details, the coming sessions and the business's phone. */
export async function wsBack(db: D1Database, customerId: string, lang: string, now = new Date()): Promise<{ key: string; label: string; value: string }[]> {
  const c = await db.prepare(
    `SELECT c.ws_group, b.ws_phone, b.name AS biz, t.name AS staff_name, ${GROUP_COLS.split(", ").map((k) => "g." + k + " AS g_" + k).join(", ")}
     FROM customers c JOIN businesses b ON b.id = c.business LEFT JOIN ws_groups g ON g.id = c.ws_group AND g.archived IS NULL
       LEFT JOIN ws_staff t ON t.id = g.staff AND t.archived IS NULL WHERE c.id = ?`,
  ).bind(customerId).first<Record<string, string | number | null>>();
  if (!c) return [];
  const w = wsWords(lang);
  const today = israelDate(now);
  const out: { key: string; label: string; value: string }[] = [];
  if (c.g_id) {
    out.push({ key: "wsGroup", label: w.group, value: c.g_course && c.g_course !== c.g_name ? `${c.g_course} · ${c.g_name}` : String(c.g_name) });
    out.push({ key: "wsSchedule", label: w.schedule, value: scheduleLine({ days: String(c.g_days ?? ""), time: String(c.g_time) }, lang) });
    if (c.g_place) out.push({ key: "wsPlace", label: w.place, value: String(c.g_place) });
    // The instructor from the team, or the name typed in groups made before the team existed.
    const teacher = c.staff_name ?? c.g_teacher;
    if (teacher) out.push({ key: "wsTeacher", label: w.teacher, value: String(teacher) });
    if (c.g_price) out.push({ key: "wsPrice", label: w.price, value: String(c.g_price) });
    const coming = (await db.prepare("SELECT date, time, canceled FROM ws_sessions WHERE grp = ? AND starts_at > ? ORDER BY starts_at LIMIT 6")
      .bind(c.g_id, new Date(now.getTime() - 3_600_000).toISOString()).all<{ date: string; time: string; canceled: string | null }>()).results ?? [];
    if (coming.length) out.push({ key: "wsComing", label: w.schedule, value: coming.map((s) => `${dayDate(s.date, lang, today)} ${s.time}${s.canceled ? ` (${w.canceled})` : ""}`).join("\n") });
  }
  if (c.ws_phone) out.push({ key: "wsPhone", label: String(c.biz), value: String(c.ws_phone) });
  return out;
}

/** The next session's start, for the pass's lock-screen time. */
export async function nextStart(db: D1Database, customerId: string, now = new Date()): Promise<Date | null> {
  const r = await db.prepare("SELECT s.starts_at FROM customers c JOIN ws_sessions s ON s.grp = c.ws_group WHERE c.id = ? AND s.canceled IS NULL AND s.starts_at > ? ORDER BY s.starts_at LIMIT 1")
    .bind(customerId, now.toISOString()).first<{ starts_at: string }>();
  return r ? new Date(r.starts_at) : null;
}

// ---- Messages and reminders ----

type Recipient = { id: string; name: string; email: string | null; google_wallet: string | null };

async function recipients(db: D1Database, business: string, group: string | null): Promise<Recipient[]> {
  return (await db.prepare(`SELECT id, name, email, google_wallet FROM customers WHERE business = ? AND archived IS NULL AND ${group ? "ws_group = ?" : "? IS NULL"}`)
    .bind(business, group).all<Recipient>()).results ?? [];
}

/** The SQL that picks an audience's participants (customers c), and its values. */
function audienceWhere(a: Audience): { sql: string; args: unknown[] } {
  if (a.kind === "group") return { sql: "c.ws_group = ?", args: [a.id] };
  if (a.kind === "course") return { sql: "c.ws_group IN (SELECT id FROM ws_groups WHERE business = c.business AND archived IS NULL AND course = ?)", args: [a.name] };
  if (a.kind === "staff") return { sql: "c.ws_group IN (SELECT id FROM ws_groups WHERE business = c.business AND archived IS NULL AND staff = ?)", args: [a.id] };
  return { sql: "1 = 1", args: [] };
}

/** An audience's participants, each with their own group (so {group} and {time} are theirs). */
async function audienceRecipients(db: D1Database, business: string, a: Audience): Promise<(Recipient & { ws_group: string | null })[]> {
  const w = audienceWhere(a);
  return (await db.prepare(`SELECT c.id, c.name, c.email, c.google_wallet, c.ws_group FROM customers c WHERE c.business = ? AND c.archived IS NULL AND ${w.sql}`)
    .bind(business, ...w.args).all<Recipient & { ws_group: string | null }>()).results ?? [];
}

/** One message on a participant's card (an iPhone notification, a Google notice), and by email when asked. */
async function tell(db: D1Database, env: MailEnv, b: WsBusiness, p: Recipient, text: string, email: boolean, now: Date, tag: string): Promise<boolean> {
  const nowIso = now.toISOString();
  await db.prepare("UPDATE customers SET lib_msg = ?, lib_msg_at = ? WHERE id = ?").bind(text, nowIso, p.id).run();
  if (p.google_wallet) {
    await db.prepare("INSERT OR IGNORE INTO wallet_outbox(id, business, customer, kind, not_before, created) VALUES(?, ?, ?, 'lib', ?, ?)")
      .bind(`ws:${tag}:${p.id}`, b.id, p.id, nowIso, nowIso).run();
  }
  await refreshCard(db, p.id, now);
  if (!email || !p.email || !mailReady(env)) return false;
  return sendMail(env, simpleMail(p.email, b.name, [text], [], undefined));
}

/** How many a message reaches: a group, a whole class, an instructor's groups, or everyone. */
export async function countRecipients(db: D1Database, business: string, a: Audience): Promise<{ people: number; emails: number }> {
  const w = audienceWhere(a);
  const r = await db.prepare(`SELECT COUNT(*) AS people, COUNT(c.email) AS emails FROM customers c WHERE c.business = ? AND c.archived IS NULL AND ${w.sql}`)
    .bind(business, ...w.args).first<{ people: number; emails: number }>();
  return { people: r?.people ?? 0, emails: r?.emails ?? 0 };
}

/**
 * Sends the business's message to an audience: one group, a whole class, an instructor's groups, or everyone. Only
 * those participants get it, each with their own name, group and next session ({group}, {date}, {time}, {place}).
 */
export async function sendMessage(db: D1Database, env: MailEnv, b: WsBusiness, a: Audience, text: string, email: boolean, by: string, now: Date) {
  const lang = await wsLang(db, b);
  const today = israelDate(now);
  const all = await audienceRecipients(db, b.id, a);
  const msgId = crypto.randomUUID();
  let emailed = 0;
  // Each participant's own group and its next session.
  const groupIds = [...new Set(all.map((p) => p.ws_group).filter((g): g is string => !!g))];
  const groups = new Map<string, Group>();
  const next = new Map<string, { date: string; time: string; place: string | null }>();
  for (const id of groupIds) {
    const g = await groupById(db, b.id, id);
    if (g) groups.set(id, g);
    const n = await db.prepare("SELECT date, time, place FROM ws_sessions WHERE grp = ? AND canceled IS NULL AND starts_at > ? ORDER BY starts_at LIMIT 1").bind(id, now.toISOString()).first<{ date: string; time: string; place: string | null }>();
    if (n) next.set(id, n);
  }
  for (const p of all) {
    const g = p.ws_group ? groups.get(p.ws_group) : undefined;
    const n = p.ws_group ? next.get(p.ws_group) : undefined;
    const t = fillWsText(text, { name: p.name, business: b.name, group: g?.name, date: n?.date, time: n?.time, place: n?.place ?? g?.place, lang, today });
    if (await tell(db, env, b, p, t, email, now, msgId)) emailed++;
  }
  if (all.length) {
    await db.prepare("INSERT INTO ws_messages(id, business, grp, course, staff, text, recipients, emailed, created, created_by) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(msgId, b.id, a.kind === "group" ? a.id : null, a.kind === "course" ? a.name : null, a.kind === "staff" ? a.id : null, text, all.length, emailed, now.toISOString(), by).run();
  }
  return { count: all.length, emailed };
}

// ---- The team and the weekly calendar ----

const STAFF_COLS = "id, name, phone, role, color";

export async function listStaff(db: D1Database, business: string): Promise<Staff[]> {
  return (await db.prepare(`SELECT ${STAFF_COLS} FROM ws_staff WHERE business = ? AND archived IS NULL ORDER BY name COLLATE NOCASE`).bind(business).all<Staff>()).results ?? [];
}

export async function staffById(db: D1Database, business: string, id: unknown): Promise<Staff | null> {
  if (typeof id !== "string" || !id) return null;
  return db.prepare(`SELECT ${STAFF_COLS} FROM ws_staff WHERE id = ? AND business = ? AND archived IS NULL`).bind(id, business).first<Staff>();
}

/** Adds a team member or changes one. */
export async function saveStaff(db: D1Database, business: string, id: string | null, p: Record<string, unknown>, now: Date): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const team = await listStaff(db, business);
  const c = cleanStaff(p, team.filter((x) => x.id !== id).map((x) => x.color));
  if (!c.ok) return c;
  const nowIso = now.toISOString();
  if (id) {
    const r = await db.prepare("UPDATE ws_staff SET name = ?, phone = ?, role = ?, color = ? WHERE id = ? AND business = ? AND archived IS NULL")
      .bind(c.staff.name, c.staff.phone, c.staff.role, c.staff.color, id, business).run();
    if (!r.meta.changes) return { ok: false, error: "not_found" };
    await refreshTeacherCards(db, business, id, now);
    return { ok: true, id };
  }
  const newId = crypto.randomUUID();
  await db.prepare("INSERT INTO ws_staff(id, business, name, phone, role, color, created) VALUES(?, ?, ?, ?, ?, ?, ?)")
    .bind(newId, business, c.staff.name, c.staff.phone, c.staff.role, c.staff.color, nowIso).run();
  return { ok: true, id: newId };
}

/** Removes a team member. Their groups stay, with no instructor until another is picked. */
export async function removeStaff(db: D1Database, business: string, id: string, now: Date): Promise<boolean> {
  const r = await db.prepare("UPDATE ws_staff SET archived = ? WHERE id = ? AND business = ? AND archived IS NULL").bind(now.toISOString(), id, business).run();
  if (!r.meta.changes) return false;
  await refreshTeacherCards(db, business, id, now);
  await db.prepare("UPDATE ws_groups SET staff = NULL WHERE business = ? AND staff = ?").bind(business, id).run();
  return true;
}

/** The instructor's name is on the back of their groups' cards: those cards update. */
async function refreshTeacherCards(db: D1Database, business: string, staff: string, now: Date): Promise<void> {
  const ids = ((await db.prepare("SELECT c.id FROM customers c JOIN ws_groups g ON g.id = c.ws_group WHERE c.business = ? AND c.archived IS NULL AND g.staff = ?")
    .bind(business, staff).all<{ id: string }>()).results ?? []).map((r) => r.id);
  for (const c of ids) await refreshCard(db, c, now);
}

export type WeekSession = Session & {
  group: string; course: string | null; staff: string | null; teacher: string | null; minutes: number; people: number; marked: number; came: number;
};

/** The week from `start` (a Sunday): every session of every group, with its class, instructor and participants. */
export async function weekSessions(db: D1Database, business: string, start: string): Promise<{ sessions: WeekSession[]; people: Record<string, { id: string; name: string }[]> }> {
  const end = plusDays(start, 7);
  const sessions = (await db.prepare(
    `SELECT ${SESSION_COLS.split(", ").map((c) => "s." + c).join(", ")}, g.name AS "group", g.course, g.staff, g.teacher, g.minutes,
       (SELECT COUNT(*) FROM customers c WHERE c.ws_group = s.grp AND c.archived IS NULL) AS people,
       (SELECT COUNT(*) FROM ws_attendance a WHERE a.session = s.id) AS marked,
       (SELECT COUNT(*) FROM ws_attendance a WHERE a.session = s.id AND a.present = 1) AS came
     FROM ws_sessions s JOIN ws_groups g ON g.id = s.grp
     WHERE s.business = ? AND s.date >= ? AND s.date < ? AND g.archived IS NULL ORDER BY s.date, s.time`,
  ).bind(business, start, end).all<WeekSession>()).results ?? [];
  // The participants of the week's groups, by group (the calendar shows who is in each session).
  const groups = [...new Set(sessions.map((s) => s.grp))];
  const people: Record<string, { id: string; name: string }[]> = {};
  if (groups.length) {
    const rows = (await db.prepare(`SELECT id, name, ws_group FROM customers WHERE business = ? AND archived IS NULL AND ws_group IN (${groups.map(() => "?").join(", ")}) ORDER BY name COLLATE NOCASE`)
      .bind(business, ...groups).all<{ id: string; name: string; ws_group: string }>()).results ?? [];
    for (const r of rows) (people[r.ws_group] ??= []).push({ id: r.id, name: r.name });
  }
  return { sessions, people };
}

/** Emails participants (with an email) the link to their card: a whole group, or only the ones given. */
export async function sendLinks(db: D1Database, env: MailEnv, b: WsBusiness, group: Group, origin: string, now: Date, only?: string[]): Promise<{ sent: number; noEmail: number }> {
  const lang = await wsLang(db, b);
  const rows = ((await db.prepare("SELECT id, name, email, ws_key FROM customers WHERE business = ? AND ws_group = ? AND archived IS NULL").bind(b.id, group.id)
    .all<{ id: string; name: string; email: string | null; ws_key: string | null }>()).results ?? []).filter((r) => !only || only.includes(r.id));
  let sent = 0;
  let noEmail = 0;
  const L = lang === "ar"
    ? { subj: `${b.name}: بطاقة ${group.name}`, hi: (n: string) => `مرحباً،`, body: (n: string) => `بطاقة ${n} في ${group.name} جاهزة: اللقاء القادم، الحضور، اللقاءات المتبقية وموعد الدفع. أضيفوها إلى محفظة الهاتف لتصلكم التذكيرات.`, btn: "فتح البطاقة" }
    : lang === "en"
    ? { subj: `${b.name}: the ${group.name} card`, hi: (n: string) => `Hi,`, body: (n: string) => `${n}'s card for ${group.name} is ready: the next session, attendance, the sessions left and the payment date. Add it to your phone's wallet to get the reminders.`, btn: "Open the card" }
    : { subj: `${b.name}: הכרטיס של ${group.name}`, hi: (n: string) => `שלום,`, body: (n: string) => `הכרטיס של ${n} ב${group.name} מוכן: המפגש הבא, נוכחות, כמה מפגשים נשארו ומועד התשלום. מוסיפים אותו לארנק של הטלפון ומקבלים את התזכורות.`, btn: "פתיחת הכרטיס" };
  for (const r of rows) {
    if (!r.email || !r.ws_key) { noEmail++; continue; }
    const first = r.name.split(" ")[0];
    if (mailReady(env) && (await sendMail(env, simpleMail(r.email, L.subj, [L.hi(first), L.body(first)], [], { text: L.btn, href: `${origin}/c/${r.ws_key}` })))) sent++;
  }
  void now;
  return { sent, noEmail };
}

/** The business's reminders; a new business gets the starting set once. */
export async function listReminders(db: D1Database, b: WsBusiness): Promise<Reminder[]> {
  const all = await db.prepare("SELECT COUNT(*) AS n FROM ws_reminders WHERE business = ?").bind(b.id).first<{ n: number }>();
  if (!all?.n) {
    const now = new Date().toISOString();
    await db.batch(defaultReminders(await wsLang(db, b)).map((r) =>
      db.prepare("INSERT INTO ws_reminders(id, business, days, at, hours, text, email, active, created) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), b.id, r.days, r.at, r.hours, r.text, r.email, r.active, now)));
  }
  return (await db.prepare("SELECT id, days, at, hours, text, email, active FROM ws_reminders WHERE business = ? AND archived IS NULL ORDER BY COALESCE(days, 0), COALESCE(-hours, 0), created")
    .bind(b.id).all<Reminder>()).results ?? [];
}

export async function saveReminder(db: D1Database, business: string, id: string | null, p: Record<string, unknown>): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const c = cleanReminder(p);
  if (!c.ok) return c;
  const r = c.r;
  if (id) {
    const done = await db.prepare("UPDATE ws_reminders SET days = ?, at = ?, hours = ?, text = ?, email = ?, active = ? WHERE id = ? AND business = ? AND archived IS NULL")
      .bind(r.days, r.at, r.hours, r.text, r.email, r.active, id, business).run();
    return done.meta.changes ? { ok: true, id } : { ok: false, error: "not_found" };
  }
  const nid = crypto.randomUUID();
  await db.prepare("INSERT INTO ws_reminders(id, business, days, at, hours, text, email, active, created) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(nid, business, r.days, r.at, r.hours, r.text, r.email, r.active, new Date().toISOString()).run();
  return { ok: true, id: nid };
}

/** The reminders whose time came (each once per session). Run by the scheduled job every few minutes. */
export async function runWsReminders(db: D1Database, env: MailEnv, now = new Date()): Promise<number> {
  const rems = (await db.prepare(
    `SELECT r.id, r.business, r.days, r.at, r.hours, r.text, r.email, r.active FROM ws_reminders r JOIN businesses b ON b.id = r.business
     WHERE r.active = 1 AND r.archived IS NULL AND b.archived IS NULL AND b.program = 'workshops'`,
  ).all<Reminder & { business: string }>()).results ?? [];
  if (!rems.length) return 0;
  const today = israelDate(now);
  let sent = 0;
  for (const biz of [...new Set(rems.map((r) => r.business))]) {
    const sessions = (await db.prepare(
      `SELECT ${SESSION_COLS.split(", ").map((c) => "s." + c).join(", ")}, g.name AS gname, g.place AS gplace FROM ws_sessions s JOIN ws_groups g ON g.id = s.grp
       WHERE s.business = ? AND s.canceled IS NULL AND g.archived IS NULL AND s.starts_at > ? AND s.starts_at < ?`,
    ).bind(biz, now.toISOString(), new Date(now.getTime() + 16 * 86_400_000).toISOString()).all<Session & { gname: string; gplace: string | null }>()).results ?? [];
    if (!sessions.length) continue;
    const b = await wsBusiness(db, biz);
    if (!b) continue;
    const lang = await wsLang(db, b);
    for (const r of rems.filter((x) => x.business === biz)) {
      for (const s of sessions) {
        const at = reminderTime(r, s);
        if (!at || at.getTime() > now.getTime() || now.getTime() - at.getTime() > REMINDER_WINDOW_MS) continue;
        // Claim it first, so two runs never send the same reminder twice.
        const claim = await db.prepare("INSERT OR IGNORE INTO ws_reminder_sent(reminder, session, sent) VALUES(?, ?, ?)").bind(r.id, s.id, now.toISOString()).run();
        if (!claim.meta.changes) continue;
        for (const p of await recipients(db, biz, s.grp)) {
          await tell(db, env, b, p, fillWsText(r.text, { name: p.name, business: b.name, group: s.gname, date: s.date, time: s.time, place: s.place ?? s.gplace, lang, today }), r.email === 1, now, `r:${r.id}:${s.id}`);
          sent++;
        }
      }
    }
  }
  return sent;
}
