import { getD1 } from "../../../../../db";
import { getMembership, getUser } from "../../../../../lib/server/auth";
import { fail, json, readJson, sameOrigin, str } from "../../../../../lib/server/http";
import { cancelSubscription } from "../../../../../lib/server/tranzila";

export const dynamic = "force-dynamic";

// Owner only: cancels a Tranzila subscription (it ends at the period's end, or later on the one-year commitment), or
// takes the cancellation back (`undo`).
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("bad_origin", 403, "Invalid origin");
  const body = await readJson(request);
  if (!body) return fail("bad_request", 400);
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("unauthorized", 401);
  const business = str(body.business, 64);
  if (!business) return fail("bad_request", 400);
  const membership = await getMembership(db, user.id, business);
  if (!membership || membership.role !== "owner") return fail("forbidden", 403, "Owner permission required");
  const r = await cancelSubscription(db, business, new Date(), body.undo === true);
  if (!r) return fail("not_found", 404, "No subscription to cancel");
  return json({ ok: true, endsAt: r.endsAt });
}
