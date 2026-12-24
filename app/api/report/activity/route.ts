import { getD1 } from "../../../../db";
import { getUser } from "../../../../lib/server/auth";
import { fail, json } from "../../../../lib/server/http";
import { reportBusiness } from "../../../../lib/server/report-access";
import { reportRange } from "../../../../lib/activity-report";

export const dynamic = "force-dynamic";

/** Most detail rows in one answer (the newest first). */
const MAX_ROWS = 3000;

// GET /api/report/activity?business=…&from=2026-12-01&to=2026-12-31[&actor=…][&customer=…]
// For the owner (or a platform admin): per worker (stamps given, rewards approved, customers, purchases), per customer
// (stamps, rewards, visits, who approved), and every action in the range (for one worker or customer when asked).
export async function GET(request: Request) {
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("signin", 401, "Sign in required");
  const q = new URL(request.url).searchParams;
  const { owned, pick } = await reportBusiness(db, user, q.get("business"));
  if (!pick) return fail("forbidden", 403, "Owner permission required");
  const range = reportRange(q.get("from"), q.get("to"));
  if (!range) return fail("bad_range", 400, "Invalid dates (up to a year)");
  const actor = q.get("actor") || "";
  const customer = q.get("customer") || "";
  const b = await db.prepare("SELECT id, name, program, currency FROM businesses WHERE id = ?").bind(pick.id).first<{ id: string; name: string; program: string; currency: string }>();
  // Who did it: a worker's name, a POS key's label, or Perkly itself (bring-a-friend stamps).
  const who = "COALESCE(u.name, pk.label, CASE WHEN e.actor = 'perkly' THEN 'Perkly' END, '')";
  const joins = "LEFT JOIN users u ON u.id = e.actor LEFT JOIN pos_keys pk ON 'pos:' || pk.id = e.actor";
  const [staff, customers, rows] = await db.batch([
    db.prepare(
      `SELECT e.actor, ${who} AS name, MAX(e.actor_role) AS role,
         SUM(CASE WHEN e.kind IN ('stamp', 'referral') THEN e.delta ELSE 0 END) AS stamps,
         SUM(e.kind = 'redeem') AS redeems, SUM(e.kind = 'adjust') AS adjusts, SUM(e.kind = 'earn') AS purchases,
         COALESCE(SUM(CASE WHEN e.kind = 'earn' THEN e.amount END), 0) AS sales,
         COUNT(DISTINCT e.customer) AS customers, COUNT(*) AS actions, MIN(e.created) AS first, MAX(e.created) AS last
       FROM events e ${joins}
       WHERE e.business = ?1 AND e.created >= ?2 AND e.created < ?3
       GROUP BY e.actor ORDER BY stamps DESC, actions DESC`,
    ).bind(b!.id, range.start, range.end),
    db.prepare(
      `SELECT c.id, c.name, c.phone, c.stamps AS now_stamps, c.target,
         SUM(CASE WHEN e.kind IN ('stamp', 'referral') THEN e.delta ELSE 0 END) AS stamps,
         SUM(e.kind = 'redeem') AS redeems, COUNT(*) AS actions,
         COALESCE(SUM(CASE WHEN e.kind = 'earn' THEN e.amount END), 0) AS sales,
         MAX(e.created) AS last, GROUP_CONCAT(DISTINCT ${who}) AS workers
       FROM events e JOIN customers c ON c.id = e.customer ${joins}
       WHERE e.business = ?1 AND e.created >= ?2 AND e.created < ?3
       GROUP BY e.customer ORDER BY last DESC LIMIT 2000`,
    ).bind(b!.id, range.start, range.end),
    db.prepare(
      `SELECT e.created, e.kind, e.delta, e.amount, e.note, e.customer, c.name AS customer_name, c.phone, e.actor, ${who} AS actor_name, br.name AS branch
       FROM events e JOIN customers c ON c.id = e.customer ${joins} LEFT JOIN branches br ON br.id = e.branch
       WHERE e.business = ?1 AND e.created >= ?2 AND e.created < ?3 AND (?4 = '' OR e.actor = ?4) AND (?5 = '' OR e.customer = ?5)
       ORDER BY e.created DESC LIMIT ?6`,
    ).bind(b!.id, range.start, range.end, actor, customer, MAX_ROWS + 1),
  ]);
  const list = rows.results ?? [];
  return json({
    business: b, businesses: owned, from: range.from, to: range.to,
    staff: staff.results ?? [], customers: customers.results ?? [],
    rows: list.slice(0, MAX_ROWS), truncated: list.length > MAX_ROWS,
  });
}
