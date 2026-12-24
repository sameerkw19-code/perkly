import { env } from "cloudflare:workers";
import { getD1 } from "../../../db";
import { getMemberships, getRole, getUser, isPlatformAdmin, type User } from "../../../lib/server/auth";
import { fail, json, sameOrigin } from "../../../lib/server/http";
import { allow } from "../../../lib/server/rate-limit";
import { pushAppleBusiness } from "../../../lib/server/apple-push";
import { israelDate } from "../../../lib/library";
import { mailReady, type MailEnv } from "../../../lib/server/mailer";
import { cleanFilter, cleanPassengers, cleanTrip } from "../../../lib/travel";
import {
  agencyById, agencyLang, listReminders, listTrips, recipients, removeTrip, saveReminder, saveTrip, sendLinks, sendMessage, tripById, type Agency,
} from "../../../lib/server/travel";

export const dynamic = "force-dynamic";

// Perkly Travel: the agency's screens (/travel). GET loads an agency; POST runs one action.
// Owners, managers and staff of the agency (and Perkly's admins) use it; the agency's other businesses are elsewhere.

async function agencyFor(db: D1Database, user: User, wanted: string | null): Promise<{ agency: Agency; role: string } | { error: Response }> {
  const admin = isPlatformAdmin(user, env);
  const mine = (await getMemberships(db, user.id)).filter((m) => m.program === "travel");
  const id = wanted ?? mine[0]?.business ?? null;
  if (!id) return { error: fail("no_agency", 404, "No travel agency here") };
  const role = admin ? "owner" : await getRole(db, user.id, id);
  if (!role) return { error: fail("not_found", 404) };
  const agency = await agencyById(db, id);
  if (!agency) return { error: fail("not_found", 404) };
  return { agency, role };
}

export async function GET(request: Request) {
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("signin", 401);
  const url = new URL(request.url);
  const found = await agencyFor(db, user, url.searchParams.get("business"));
  if ("error" in found) return found.error;
  const { agency, role } = found;
  const today = israelDate(new Date());
  const when = url.searchParams.get("when") === "past" ? "past" : "upcoming";
  const [trips, reminders, messages, lang, agencies] = await Promise.all([
    listTrips(db, agency.id, when, today),
    listReminders(db, agency),
    db.prepare("SELECT id, text, filter, recipients, emailed, created FROM trip_messages WHERE business = ? ORDER BY created DESC LIMIT 20").bind(agency.id)
      .all<{ id: string; text: string; filter: string; recipients: number; emailed: number; created: string }>(),
    agencyLang(db, agency),
    getMemberships(db, user.id),
  ]);
  return json({
    me: { name: user.name, email: user.email },
    agency: { id: agency.id, name: agency.name, phone: agency.travel_phone, lang },
    role,
    agencies: agencies.filter((m) => m.program === "travel").map((m) => ({ id: m.business, name: m.businessName })),
    trips,
    when,
    today,
    reminders,
    messages: (messages.results ?? []).map((m) => ({ ...m, filter: JSON.parse(m.filter) })),
    mail: mailReady(env as unknown as MailEnv),
  });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("bad_origin", 403);
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("signin", 401);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") return fail("bad_request", 400);
  const found = await agencyFor(db, user, typeof body.business === "string" ? body.business : null);
  if ("error" in found) return found.error;
  const { agency, role } = found;
  if (!(await allow(db, `travel:${user.id}`, 600, 3600))) return fail("rate_limited", 429);
  const now = new Date();
  const origin = new URL(request.url).origin;
  const mailEnv = env as unknown as MailEnv;
  switch (body.action) {
    case "save_trip": {
      const t = cleanTrip((body.trip ?? {}) as Record<string, unknown>);
      if (!t.ok) return fail(t.error, 400);
      const p = cleanPassengers(body.passengers);
      if (!p.ok) return fail(p.error, 400);
      const id = typeof body.id === "string" && body.id ? body.id : null;
      if (id && !(await tripById(db, agency.id, id))) return fail("not_found", 404);
      const tripId = await saveTrip(db, agency.id, id, t.trip, p.list, now);
      return json({ ok: true, id: tripId });
    }
    case "remove_trip": {
      if (typeof body.id !== "string" || !(await removeTrip(db, agency.id, body.id, now))) return fail("not_found", 404);
      return json({ ok: true });
    }
    case "send_links": {
      // Emails each passenger the link to their card (or only the ones given).
      const trip = await tripById(db, agency.id, body.id);
      if (!trip) return fail("not_found", 404);
      if (!mailReady(mailEnv)) return fail("mail_off", 503, "Email is not connected");
      if (!(await allow(db, `travel-mail:${agency.id}`, 300, 3600))) return fail("rate_limited", 429);
      const only = Array.isArray(body.only) ? body.only.filter((x): x is string => typeof x === "string") : undefined;
      return json({ ok: true, ...(await sendLinks(db, mailEnv, agency, trip, origin, now, only)) });
    }
    case "count": {
      // How many travelers a message to this group reaches (before sending it).
      const groups = await recipients(db, agency.id, cleanFilter(body.filter), israelDate(now));
      return json({ ok: true, trips: groups.length, people: groups.reduce((n, g) => n + g.people.length, 0), emails: groups.reduce((n, g) => n + g.people.filter((p) => p.email).length, 0) });
    }
    case "message": {
      const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim().slice(0, 300) : "";
      if (!text) return fail("text_required", 400);
      if (!(await allow(db, `travel-msg:${agency.id}`, 30, 3600))) return fail("rate_limited", 429);
      const r = await sendMessage(db, mailEnv, agency, text, cleanFilter(body.filter), body.email === true, user.id, now);
      if (!r.count) return fail("no_recipients", 404, "Nobody matches");
      return json({ ok: true, ...r });
    }
    case "save_reminder": {
      const r = await saveReminder(db, agency.id, typeof body.id === "string" && body.id ? body.id : null, (body.reminder ?? {}) as Record<string, unknown>);
      return r.ok ? json({ ok: true, id: r.id }) : fail(r.error, 400);
    }
    case "remove_reminder": {
      const r = await db.prepare("UPDATE trip_reminders SET archived = ? WHERE id = ? AND business = ? AND archived IS NULL").bind(now.toISOString(), body.id, agency.id).run();
      return r.meta.changes ? json({ ok: true }) : fail("not_found", 404);
    }
    case "settings": {
      if (role !== "owner" && role !== "manager") return fail("forbidden", 403);
      const phone = typeof body.phone === "string" ? body.phone.replace(/[^\d+\-\s()]/g, "").trim().slice(0, 24) : "";
      await db.prepare("UPDATE businesses SET travel_phone = ?, card_updated = ? WHERE id = ?").bind(phone || null, now.toISOString(), agency.id).run();
      // The phone is on the back of every card: iPhones fetch them again.
      pushAppleBusiness(db, agency.id);
      return json({ ok: true });
    }
  }
  return fail("unknown_action", 400);
}
