import { env } from "cloudflare:workers";
import { getD1 } from "../../../db";
import { getMemberships, getRole, getUser, isPlatformAdmin, type User } from "../../../lib/server/auth";
import { fail, json, sameOrigin } from "../../../lib/server/http";
import { allow } from "../../../lib/server/rate-limit";
import { pushAppleBusiness } from "../../../lib/server/apple-push";
import { israelDate } from "../../../lib/library";
import { mailReady, type MailEnv } from "../../../lib/server/mailer";
import { audienceOf, cleanGroup, cleanParticipants, dateOf, plusDays, timeOf, weekStart, type Audience } from "../../../lib/workshops";
import {
  addSession, attendanceOf, cancelSession, countRecipients, groupById, listGroups, listReminders, markAttendance, participants, removeGroup, removeParticipant,
  moveParticipant, restoreSession, saveGroup, saveReminder, sendLinks, sendMessage, sessionById, sessionsOf, sessionsOn, setDue, wsBusiness, wsLang, type WsBusiness,
  listStaff, removeStaff, saveStaff, staffById, weekSessions,
} from "../../../lib/server/workshops";

export const dynamic = "force-dynamic";

// Perkly Workshops: the business's screens (/workshops). GET loads the business (or one group, or one session);
// POST runs one action. Owners, managers and staff of the business (and Perkly's admins) use it.

async function businessFor(db: D1Database, user: User, wanted: string | null): Promise<{ b: WsBusiness; role: string } | { error: Response }> {
  const admin = isPlatformAdmin(user, env);
  const mine = (await getMemberships(db, user.id)).filter((m) => m.program === "workshops");
  const id = wanted ?? mine[0]?.business ?? null;
  if (!id) return { error: fail("no_business", 404, "No workshops business here") };
  const role = admin ? "owner" : await getRole(db, user.id, id);
  if (!role) return { error: fail("not_found", 404) };
  const b = await wsBusiness(db, id);
  if (!b) return { error: fail("not_found", 404) };
  return { b, role };
}

export async function GET(request: Request) {
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("signin", 401);
  const url = new URL(request.url);
  const found = await businessFor(db, user, url.searchParams.get("business"));
  if ("error" in found) return found.error;
  const { b, role } = found;
  const now = new Date();
  const nowIso = now.toISOString();
  const today = israelDate(now);

  // One group: its participants (with attendance) and its sessions from two months back.
  const groupId = url.searchParams.get("group");
  if (groupId) {
    const g = await groupById(db, b.id, groupId);
    if (!g) return fail("not_found", 404);
    const [people, sessions] = await Promise.all([participants(db, b.id, g.id, nowIso), sessionsOf(db, b.id, g.id, plusDays(today, -60), 120)]);
    return json({ group: g, participants: people, sessions, today, now: nowIso });
  }
  // One session: who was marked.
  const sessionId = url.searchParams.get("session");
  if (sessionId) {
    const s = await sessionById(db, b.id, sessionId);
    if (!s) return fail("not_found", 404);
    const g = await groupById(db, b.id, s.grp);
    return json({ session: s, group: g ? { id: g.id, name: g.name } : null, people: await attendanceOf(db, b.id, s) });
  }
  // The weekly calendar: one week (from its Sunday), every session with its class, instructor and participants.
  const week = url.searchParams.get("week");
  if (week !== null) {
    const start = weekStart(dateOf(week) ?? today);
    return json({ start, today, ...(await weekSessions(db, b.id, start)) });
  }
  const day = dateOf(url.searchParams.get("day")) ?? today;
  const [groups, todays, unassigned, reminders, messages, lang, mine, staff] = await Promise.all([
    listGroups(db, b.id, now),
    sessionsOn(db, b.id, day),
    participants(db, b.id, null, nowIso),
    listReminders(db, b),
    db.prepare(`SELECT m.id, m.text, m.grp, g.name AS grp_name, m.course, t.name AS staff_name, m.recipients, m.emailed, m.created
       FROM ws_messages m LEFT JOIN ws_groups g ON g.id = m.grp LEFT JOIN ws_staff t ON t.id = m.staff WHERE m.business = ? ORDER BY m.created DESC LIMIT 20`)
      .bind(b.id).all<{ id: string; text: string; grp: string | null; grp_name: string | null; course: string | null; staff_name: string | null; recipients: number; emailed: number; created: string }>(),
    wsLang(db, b),
    getMemberships(db, user.id),
    listStaff(db, b.id),
  ]);
  return json({
    me: { name: user.name, email: user.email },
    business: { id: b.id, name: b.name, phone: b.ws_phone, lang },
    role,
    businesses: mine.filter((m) => m.program === "workshops").map((m) => ({ id: m.business, name: m.businessName })),
    groups,
    staff,
    day,
    sessions: todays,
    unassigned,
    reminders,
    messages: messages.results ?? [],
    today,
    mail: mailReady(env as unknown as MailEnv),
  });
}

/** The message's audience, checked to belong to this business (a group or instructor of another business is refused). */
async function checkAudience(db: D1Database, business: string, body: Record<string, unknown>): Promise<Audience | null> {
  const a = audienceOf(body);
  if (!a) return null;
  if (a.kind === "group") return (await groupById(db, business, a.id)) ? a : null;
  if (a.kind === "staff") return (await staffById(db, business, a.id)) ? a : null;
  return a;
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("bad_origin", 403);
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("signin", 401);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") return fail("bad_request", 400);
  const found = await businessFor(db, user, typeof body.business === "string" ? body.business : null);
  if ("error" in found) return found.error;
  const { b, role } = found;
  if (!(await allow(db, `workshops:${user.id}`, 900, 3600))) return fail("rate_limited", 429);
  const now = new Date();
  const origin = new URL(request.url).origin;
  const mailEnv = env as unknown as MailEnv;
  const manager = role === "owner" || role === "manager";
  switch (body.action) {
    case "save_group": {
      const g = cleanGroup((body.group ?? {}) as Record<string, unknown>);
      if (!g.ok) return fail(g.error, 400);
      const p = cleanParticipants(body.participants);
      if (!p.ok) return fail(p.error, 400);
      const id = typeof body.id === "string" && body.id ? body.id : null;
      if (id && !(await groupById(db, b.id, id))) return fail("not_found", 404);
      return json({ ok: true, id: await saveGroup(db, b.id, id, g.group, p.list, now) });
    }
    case "remove_group": {
      if (!manager) return fail("forbidden", 403);
      if (typeof body.id !== "string" || !(await removeGroup(db, b.id, body.id, now))) return fail("not_found", 404);
      return json({ ok: true });
    }
    case "remove_participant": {
      if (!manager) return fail("forbidden", 403);
      if (typeof body.id !== "string" || !(await removeParticipant(db, b.id, body.id, now))) return fail("not_found", 404);
      return json({ ok: true });
    }
    case "move": {
      // A participant into a group (a card from the class card before, or a move between groups), or out of it.
      const g = body.group ? await groupById(db, b.id, body.group) : null;
      if (body.group && !g) return fail("not_found", 404);
      if (typeof body.id !== "string" || !(await moveParticipant(db, b.id, body.id, g?.id ?? null, now))) return fail("not_found", 404);
      return json({ ok: true });
    }
    case "add_session": {
      const g = await groupById(db, b.id, body.group);
      if (!g) return fail("not_found", 404);
      const date = dateOf(body.date);
      const time = timeOf(body.time) ?? g.time;
      if (!date) return fail("bad_date", 400);
      const text = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, n) : null);
      const id = await addSession(db, b.id, g, date, time, text(body.place, 80), text(body.note, 160), now);
      return id ? json({ ok: true, id }) : fail("bad_time", 400);
    }
    case "cancel_session": {
      const s = await sessionById(db, b.id, body.id);
      if (!s) return fail("not_found", 404);
      if (s.canceled) return json({ ok: true, told: 0 });
      return json({ ok: true, told: await cancelSession(db, mailEnv, b, s, body.notify !== false, body.email === true, now) });
    }
    case "restore_session": {
      const s = await sessionById(db, b.id, body.id);
      if (!s) return fail("not_found", 404);
      await restoreSession(db, b.id, s, now);
      return json({ ok: true });
    }
    case "attendance": {
      const s = await sessionById(db, b.id, body.session);
      if (!s) return fail("not_found", 404);
      if (s.canceled) return fail("session_canceled", 409);
      const marks = Array.isArray(body.marks)
        ? body.marks.flatMap((m) => (m && typeof m === "object" && typeof (m as { id?: unknown }).id === "string"
          ? [{ id: (m as { id: string }).id, present: (m as { present?: unknown }).present === true ? true : (m as { present?: unknown }).present === false ? false : null }]
          : []))
        : [];
      return json({ ok: true, changed: await markAttendance(db, b.id, s, marks.slice(0, 400), user.id, now) });
    }
    case "set_due": {
      // The next payment date ("" or null clears it). The card reminds the day before.
      const date = body.date === null || body.date === "" ? null : dateOf(body.date);
      if (body.date && !date) return fail("bad_date", 400);
      if (date && date < israelDate(now)) return fail("date_past", 400);
      if (typeof body.customer !== "string" || !(await setDue(db, b.id, body.customer, date, now))) return fail("not_found", 404);
      return json({ ok: true });
    }
    case "send_links": {
      const g = await groupById(db, b.id, body.group);
      if (!g) return fail("not_found", 404);
      if (!mailReady(mailEnv)) return fail("mail_off", 503, "Email is not connected");
      if (!(await allow(db, `ws-mail:${b.id}`, 300, 3600))) return fail("rate_limited", 429);
      const only = Array.isArray(body.only) ? body.only.filter((x): x is string => typeof x === "string") : undefined;
      return json({ ok: true, ...(await sendLinks(db, mailEnv, b, g, origin, now, only)) });
    }
    case "count": {
      const a = await checkAudience(db, b.id, body);
      if (!a) return fail("not_found", 404);
      return json({ ok: true, ...(await countRecipients(db, b.id, a)), all: a.kind === "all" });
    }
    case "message": {
      const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim().slice(0, 300) : "";
      if (!text) return fail("text_required", 400);
      const a = await checkAudience(db, b.id, body);
      if (!a) return fail("not_found", 404);
      if (!(await allow(db, `ws-msg:${b.id}`, 30, 3600))) return fail("rate_limited", 429);
      const r = await sendMessage(db, mailEnv, b, a, text, body.email === true, user.id, now);
      if (!r.count) return fail("no_recipients", 404, "Nobody here yet");
      return json({ ok: true, ...r });
    }
    case "save_staff": {
      if (!manager) return fail("forbidden", 403);
      const r = await saveStaff(db, b.id, typeof body.id === "string" && body.id ? body.id : null, (body.staff ?? {}) as Record<string, unknown>, now);
      if (r.ok) pushAppleBusiness(db, b.id);
      return r.ok ? json({ ok: true, id: r.id }) : fail(r.error, r.error === "not_found" ? 404 : 400);
    }
    case "remove_staff": {
      if (!manager) return fail("forbidden", 403);
      const ok = typeof body.id === "string" && (await removeStaff(db, b.id, body.id, now));
      return ok ? json({ ok: true }) : fail("not_found", 404);
    }
    case "save_reminder": {
      const r = await saveReminder(db, b.id, typeof body.id === "string" && body.id ? body.id : null, (body.reminder ?? {}) as Record<string, unknown>);
      return r.ok ? json({ ok: true, id: r.id }) : fail(r.error, 400);
    }
    case "remove_reminder": {
      const r = await db.prepare("UPDATE ws_reminders SET archived = ? WHERE id = ? AND business = ? AND archived IS NULL").bind(now.toISOString(), body.id, b.id).run();
      return r.meta.changes ? json({ ok: true }) : fail("not_found", 404);
    }
    case "settings": {
      if (!manager) return fail("forbidden", 403);
      const phone = typeof body.phone === "string" ? body.phone.replace(/[^\d+\-\s()]/g, "").trim().slice(0, 24) : "";
      await db.prepare("UPDATE businesses SET ws_phone = ?, card_updated = ? WHERE id = ?").bind(phone || null, now.toISOString(), b.id).run();
      // The phone is on the back of every card: iPhones fetch them again.
      pushAppleBusiness(db, b.id);
      return json({ ok: true });
    }
  }
  return fail("unknown_action", 400);
}
