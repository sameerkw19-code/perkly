import { getD1 } from "../../../../db";
import { fail, json, sameOrigin } from "../../../../lib/server/http";
import { allow } from "../../../../lib/server/rate-limit";
import { cleanBuyer, eventByKey, expireHolds, reserve, seatMap } from "../../../../lib/server/evently";

export const dynamic = "force-dynamic";

// The public sale page's data (/e/<key>): GET ?key gives the event, its sections and which seats are free (no names,
// no orders); POST reserves. Anyone can use it, so it is limited by address and never shows other buyers.

function ipOf(request: Request): string {
  return request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get("key") ?? "";
  const db = getD1();
  if (!(await allow(db, `evently-pub:${ipOf(request)}`, 600, 600))) return fail("rate_limited", 429);
  const p = await eventByKey(db, key);
  if (!p) return fail("not_found", 404);
  await expireHolds(db, new Date(), p.event.id);
  const map = await seatMap(db, p.event.id);
  return json({
    event: p.event, business: { name: p.business.name, color: p.business.color }, lang: p.lang,
    sections: map.sections.map(({ id, name, kind, price, color, capacity, rows, per_row, x, y, w, h, left }) => ({ id, name, kind, price, color, capacity, rows, per_row, x, y, w, h, left })),
    // Only what the buyer needs: where each seat is and whether it can be picked.
    seats: map.seats.map((s) => ({ id: s.id, section: s.section, row_label: s.row_label, seat_no: s.seat_no, ri: s.ri, si: s.si, free: s.state === "free" })),
  });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("bad_origin", 403);
  const db = getD1();
  const ip = ipOf(request);
  if (!(await allow(db, `evently-res:${ip}`, 30, 3600))) return fail("rate_limited", 429, "Too many orders from here, try again later");
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("bad_request", 400);
  const p = await eventByKey(db, typeof body.key === "string" ? body.key : "");
  if (!p) return fail("not_found", 404);
  // An organizer that Perkly suspended sells nothing.
  const susp = await db.prepare("SELECT suspended FROM businesses WHERE id = ?").bind(p.business.id).first<{ suspended: string | null }>();
  if (susp?.suspended) return fail("not_on_sale", 409);
  const buyer = cleanBuyer((body.buyer ?? {}) as Record<string, unknown>, true);
  if (!buyer) return fail("bad_buyer", 400);
  const request_ = typeof body.request === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(body.request) ? `pub:${body.request}` : null;
  const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
  const r = await reserve(db, p.event, p.business.id, items as never, buyer, { request: request_, source: "public" }, new Date());
  if (!r.ok) return fail(r.error, 409);
  return json({ ok: true, key: r.order.key, ref: r.order.ref, status: r.order.status, total: r.order.total, replayed: !!r.replayed });
}
