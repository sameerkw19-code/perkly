// The events card's dashboard and door actions (owner and staff). The rules are in lib/events.ts, the data in ./events.

import { fail, json, str } from "./http";
import { formatPhone } from "../phone";
import { announceShow, book, cancelBooking, cancelShow, door, enter, getShow, listShows, markPaid, saveShow, showBookings } from "./events";

type Biz = { id: string; name: string; reward: string; color: string; program?: string };

/** Actions the dashboard and the station call. Owners manage the events; the staff book, take payment and check in. */
export const EVENT_ACTIONS = ["ev_list", "ev_save", "ev_cancel", "ev_bookings", "ev_book", "ev_paid", "ev_unbook", "ev_enter", "ev_door"] as const;

export async function eventsAction(x: { db: D1Database; p: Record<string, unknown>; business: Biz; role: "owner" | "staff" }): Promise<Response> {
  const { db, p, business, role } = x;
  const ownerOnly = () => (role === "owner" ? null : fail("forbidden", 403, "Owner permission required"));
  const id = (k: string) => str(p[k], 100);

  switch (p.action) {
    case "ev_list":
      return json({ shows: await listShows(db, business.id, p.past === true) });

    case "ev_save": {
      const denied = ownerOnly(); if (denied) return denied;
      const editing = id("id");
      const r = await saveShow(db, business, p, editing);
      if (!r.ok) return fail(r.code, r.code === "not_found" ? 404 : 400);
      // A new event goes out to every member's card (unless the owner turned the announcement off).
      const announced = !editing && p.announce !== false ? await announceShow(db, business, r.id) : 0;
      return json({ id: r.id, announced });
    }

    case "ev_cancel": {
      const denied = ownerOnly(); if (denied) return denied;
      const show = id("id");
      if (!show || !(await cancelShow(db, business, show))) return fail("not_found", 404);
      return json({ ok: true });
    }

    case "ev_bookings": {
      const show = id("show");
      const s = show ? await getShow(db, business.id, show) : null;
      if (!s) return fail("not_found", 404);
      const rows = await showBookings(db, business.id, s.id);
      return json({ show: s, bookings: rows.map((r) => ({ ...r, phone: formatPhone(r.phone) })) });
    }

    case "ev_book": {
      const show = id("show");
      const customer = id("customer");
      if (!show || !customer) return fail("bad_request", 400);
      const c = await db.prepare("SELECT id FROM customers WHERE id = ? AND business = ? AND archived IS NULL").bind(customer, business.id).first();
      if (!c) return fail("not_found", 404);
      const r = await book(db, business, show, customer, p.seats, { source: "staff", paid: p.paid === true });
      return r.ok ? json(r) : fail(r.code, r.code === "ev_not_found" ? 404 : 409);
    }

    case "ev_paid": {
      const b = id("booking");
      if (!b) return fail("bad_request", 400);
      const r = await markPaid(db, business, b);
      return r.ok ? json({ ok: true }) : fail(r.code ?? "bad_request", r.code === "not_found" ? 404 : 409);
    }

    case "ev_unbook": {
      const b = id("booking");
      if (!b || !(await cancelBooking(db, business, b, null))) return fail("not_found", 404);
      return json({ ok: true });
    }

    case "ev_enter": {
      const b = id("booking");
      if (!b) return fail("bad_request", 400);
      const r = await enter(db, business.id, b);
      return r.ok ? json({ ok: true, entered: r.entered }) : fail(r.code ?? "bad_request", r.code === "not_found" ? 404 : 409);
    }

    case "ev_door": {
      const customer = id("customer");
      if (!customer) return fail("bad_request", 400);
      const c = await db.prepare("SELECT id FROM customers WHERE id = ? AND business = ?").bind(customer, business.id).first();
      if (!c) return fail("not_found", 404);
      return json(await door(db, business.id, customer));
    }
  }
  return fail("bad_request", 400);
}
