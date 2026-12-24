import { env } from "cloudflare:workers";
import { getD1 } from "../../../db";
import { getMemberships, getRole, getUser, isPlatformAdmin, type User } from "../../../lib/server/auth";
import { fail, json, sameOrigin } from "../../../lib/server/http";
import { allow } from "../../../lib/server/rate-limit";
import { mailReady, type MailEnv } from "../../../lib/server/mailer";
import { cleanEvent, cleanSection, EVENT_STATUSES, type EventStatus } from "../../../lib/evently";
import {
  archiveEvent, audience, audienceCsv, blockSeats, cancelOrder, cleanBuyer, doorScan, eventById, evBusiness, evLangOf, listEvents, listOrders, markPaid,
  placeSection, removeSection, renameTicket, reserve, saveEvent, saveSection, seatMap, setEventStatus, ticketsOfOrder, undoEntry, expireHolds, type EvBusiness,
} from "../../../lib/server/evently";

export const dynamic = "force-dynamic";

// Evently: the organizer's screens (/evently). GET loads the events (or one event with its map and orders, or its
// audience as CSV); POST runs one action. Owners and staff of the business (and Perkly's admins) use it; staff
// work the door, the box office and payments, and only owners change events and the hall.

async function businessFor(db: D1Database, user: User, wanted: string | null): Promise<{ b: EvBusiness; role: string } | { error: Response }> {
  const admin = isPlatformAdmin(user, env);
  const mine = (await getMemberships(db, user.id)).filter((m) => m.program === "evently");
  const id = wanted ?? mine[0]?.business ?? null;
  if (!id) return { error: fail("no_business", 404, "No Evently business here") };
  const role = admin ? "owner" : await getRole(db, user.id, id);
  if (!role) return { error: fail("not_found", 404) };
  const b = await evBusiness(db, id);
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
  const lang = await evLangOf(db, b);

  const eventId = url.searchParams.get("event");
  if (eventId) {
    const e = await eventById(db, b.id, eventId);
    if (!e) return fail("not_found", 404);
    await expireHolds(db, now, e.id);
    if (url.searchParams.get("csv") === "1") {
      const csv = audienceCsv(await audience(db, e.id), lang);
      const name = `evently-${e.date}-${e.public_key.slice(0, 4)}.csv`;
      return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
    }
    const orderId = url.searchParams.get("order");
    if (orderId) {
      const o = await db.prepare("SELECT id FROM evt_orders WHERE id = ? AND event = ?").bind(orderId, e.id).first<{ id: string }>();
      if (!o) return fail("not_found", 404);
      return json({ tickets: await ticketsOfOrder(db, o.id) });
    }
    const status = url.searchParams.get("status");
    const q = url.searchParams.get("q")?.trim().slice(0, 40) || null;
    const [map, orders, door] = await Promise.all([
      seatMap(db, e.id),
      listOrders(db, e.id, status && ["reserved", "paid", "canceled", "expired"].includes(status) ? status : null, q),
      db.prepare("SELECT COUNT(*) AS valid, COUNT(entered) AS entered FROM evt_tickets WHERE event = ? AND status = 'valid'").bind(e.id).first<{ valid: number; entered: number }>(),
    ]);
    return json({ event: e, ...map, orders, door: { valid: door?.valid ?? 0, entered: door?.entered ?? 0 }, origin: url.origin });
  }
  await expireHolds(db, now);
  const [events, mine] = await Promise.all([listEvents(db, b.id), getMemberships(db, user.id)]);
  return json({
    me: { name: user.name, email: user.email },
    business: { id: b.id, name: b.name, lang },
    role,
    businesses: mine.filter((m) => m.program === "evently").map((m) => ({ id: m.business, name: m.businessName })),
    events,
    mail: mailReady(env as unknown as MailEnv),
    now: now.toISOString(),
    origin: url.origin,
  });
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v));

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
  // The door scans fast: a generous limit, counted apart from the other actions.
  const door = body.action === "door";
  if (!(await allow(db, `${door ? "evently-door" : "evently"}:${user.id}`, door ? 3000 : 900, 3600))) return fail("rate_limited", 429);
  const now = new Date();
  const origin = new URL(request.url).origin;
  const mailEnv = env as unknown as MailEnv;
  const manager = role === "owner";

  if (body.action === "save_event") {
    if (!manager) return fail("forbidden", 403);
    const c = cleanEvent((body.event ?? {}) as Record<string, unknown>);
    if (!c.ok) return fail(c.error, 400);
    const id = typeof body.id === "string" && body.id ? body.id : null;
    const saved = await saveEvent(db, b.id, c.event, c.starts_at, id, now);
    return saved ? json({ ok: true, id: saved }) : fail("not_found", 404);
  }

  // Everything else is about one event.
  const e = await eventById(db, b.id, body.event);
  if (!e) return fail("not_found", 404);
  switch (body.action) {
    case "status": {
      if (!manager) return fail("forbidden", 403);
      const s = body.status as EventStatus;
      if (!EVENT_STATUSES.includes(s)) return fail("bad_status", 400);
      if (s === "on_sale") {
        const any = await db.prepare("SELECT COUNT(*) AS n FROM evt_sections WHERE event = ? AND archived IS NULL").bind(e.id).first<{ n: number }>();
        if (!any?.n) return fail("no_sections", 400);
      }
      return (await setEventStatus(db, mailEnv, b, e.id, s, now)) ? json({ ok: true }) : fail("bad_status", 409);
    }
    case "archive_event": {
      if (!manager) return fail("forbidden", 403);
      const r = await archiveEvent(db, b.id, e.id, now);
      return r === "ok" ? json({ ok: true }) : fail(r, r === "not_found" ? 404 : 409);
    }
    case "map": {
      // The hall's background picture: an id from /api/evently/map, or null to remove it.
      if (!manager) return fail("forbidden", 403);
      const mapId = typeof body.map === "string" && body.map ? body.map : null;
      if (mapId && !(await db.prepare("SELECT 1 AS x FROM evt_maps WHERE id = ? AND business = ? AND event = ?").bind(mapId, b.id, e.id).first())) return fail("not_found", 404);
      await db.prepare("UPDATE evt_events SET map = ?, updated = ? WHERE id = ?").bind(mapId, now.toISOString(), e.id).run();
      await db.prepare("DELETE FROM evt_maps WHERE event = ? AND id <> COALESCE(?, '')").bind(e.id, mapId).run();
      return json({ ok: true });
    }
    case "save_section": {
      if (!manager) return fail("forbidden", 403);
      const c = cleanSection((body.section ?? {}) as Record<string, unknown>);
      if (!c.ok) return fail(c.error, 400);
      const r = await saveSection(db, b.id, e.id, c.section, typeof body.id === "string" && body.id ? body.id : null, now);
      return r.ok ? json({ ok: true, id: r.id }) : fail(r.error, r.error === "not_found" ? 404 : 409);
    }
    case "remove_section": {
      if (!manager) return fail("forbidden", 403);
      const r = await removeSection(db, b.id, e.id, String(body.id ?? ""), now);
      return r === "ok" ? json({ ok: true }) : fail(r, r === "not_found" ? 404 : 409);
    }
    case "place_section": {
      if (!manager) return fail("forbidden", 403);
      const clamp = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(num(v) * 10) / 10 || 0));
      const x = clamp(body.x, 0, 95), y = clamp(body.y, 0, 95);
      const p = { x, y, w: clamp(body.w, 5, 100 - x), h: clamp(body.h, 5, 100 - y) };
      return (await placeSection(db, e.id, String(body.id ?? ""), p)) ? json({ ok: true, ...p }) : fail("not_found", 404);
    }
    case "block_seats": {
      if (!manager) return fail("forbidden", 403);
      const ids = Array.isArray(body.seats) ? body.seats.filter((x): x is string => typeof x === "string") : [];
      return json({ ok: true, changed: await blockSeats(db, e.id, ids, body.blocked !== false) });
    }
    case "mark_paid": {
      const r = await markPaid(db, mailEnv, b, String(body.order ?? ""), user.id, now, origin);
      return r === "ok" || r === "already" ? json({ ok: true, already: r === "already" }) : fail(r, r === "not_found" ? 404 : 409);
    }
    case "cancel_order": {
      const r = await cancelOrder(db, mailEnv, b, String(body.order ?? ""), now);
      return r === "ok" ? json({ ok: true }) : fail(r, 404);
    }
    case "box_office": {
      // An order taken by the organizer (phone, cash at the door): the same rules, paid at once when asked.
      const buyer = cleanBuyer((body.buyer ?? {}) as Record<string, unknown>, false);
      if (!buyer) return fail("bad_buyer", 400);
      const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
      const request = typeof body.request === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(body.request) ? `desk:${b.id}:${body.request}` : null;
      const r = await reserve(db, e, b.id, items as never, buyer, { request, source: "desk", paid: body.paid === true, by: user.id }, now);
      return r.ok ? json({ ok: true, ...r.order, replayed: !!r.replayed }) : fail(r.error, 409);
    }
    case "rename_ticket": {
      return (await renameTicket(db, b.id, String(body.ticket ?? ""), String(body.holder ?? ""), now)) ? json({ ok: true }) : fail("not_found", 404);
    }
    case "door": {
      const code = typeof body.code === "string" ? body.code.slice(0, 300) : "";
      const scan = typeof body.scan === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(body.scan) ? body.scan : null;
      if (!code || !scan) return fail("bad_request", 400);
      return json({ ok: true, ...(await doorScan(db, b.id, e.id, code, `${b.id}:${scan}`, user.id, now)) });
    }
    case "undo_entry": {
      // By the ticket's id, or by its number on this event (the door knows the number).
      const ticket = typeof body.number === "string" && body.number
        ? (await db.prepare("SELECT id FROM evt_tickets WHERE event = ? AND number = ?").bind(e.id, body.number).first<{ id: string }>())?.id ?? ""
        : String(body.ticket ?? "");
      return (await undoEntry(db, b.id, ticket)) ? json({ ok: true }) : fail("not_found", 404);
    }
  }
  return fail("unknown_action", 400);
}
