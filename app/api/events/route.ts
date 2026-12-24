import { getD1 } from "../../../db";
import { sha256 } from "../../../lib/server/crypto";
import { clientIp, fail, json, readJson, sameOrigin, str } from "../../../lib/server/http";
import { allow } from "../../../lib/server/rate-limit";
import { book, cancelBooking, memberShows } from "../../../lib/server/events";
import { businessAccess } from "../../../lib/server/billing";

export const dynamic = "force-dynamic";

// The events card, from the member's own card (its secret link): the upcoming events, booking places and
// cancelling a booking that isn't paid yet. Payment is made to the company outside Perkly.
export async function POST(request: Request) {
  const body = await readJson(request, 2_000);
  if (!sameOrigin(request)) return fail("bad_origin", 403, "Invalid origin");
  const secret = str(body?.secret, 100);
  const action = body?.action;
  if (!secret || (action !== "list" && action !== "book" && action !== "cancel")) return fail("bad_request", 400);
  const db = getD1();
  if (!(await allow(db, `events:${clientIp(request)}`, action === "list" ? 120 : 30, 600))) return fail("rate_limited", 429);
  const c = await db
    .prepare(
      `SELECT c.id, b.id AS business, b.name, b.reward, b.color FROM customers c JOIN businesses b ON b.id = c.business
       WHERE c.card_hash = ? AND c.archived IS NULL AND b.archived IS NULL AND b.program = 'events'`,
    )
    .bind(await sha256(secret))
    .first<{ id: string; business: string; name: string; reward: string; color: string }>();
  if (!c) return fail("not_found", 404);
  const biz = { id: c.business, name: c.name, reward: c.reward, color: c.color };

  if (action !== "list") {
    const access = await businessAccess(db, c.business);
    if (!access.ok && (access.code === "business_suspended" || access.code === "subscription_required")) return fail("ev_closed", 402);
  }
  if (action === "book") {
    const show = str(body?.show, 100);
    if (!show) return fail("bad_request", 400);
    const r = await book(db, biz, show, c.id, body?.seats, { source: "member" });
    if (!r.ok) return fail(r.code, r.code === "ev_not_found" ? 404 : 409);
  }
  if (action === "cancel") {
    const booking = str(body?.booking, 100);
    if (!booking || !(await cancelBooking(db, biz, booking, c.id))) return fail("ev_cant_cancel", 409);
  }
  return json({ shows: await memberShows(db, c.business, c.id) });
}
