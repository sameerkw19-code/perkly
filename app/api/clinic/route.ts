import { env } from "cloudflare:workers";
import { getD1 } from "../../../db";
import { getMembership, getUser, isPlatformAdmin } from "../../../lib/server/auth";
import { fail, json, readJson, sameOrigin } from "../../../lib/server/http";
import { allow } from "../../../lib/server/rate-limit";
import { businessAccess } from "../../../lib/server/billing";
import { cleanReviewUrl, REVIEW_HOURS } from "../../../lib/clinic";
import { careSettings } from "../../../lib/server/clinic";

export const dynamic = "force-dynamic";

/**
 * Perkly Clinic and Perkly Vet: the settings of the review request after a visit and of the vet's reminders after a
 * missed date. The owner (and Perkly) only.
 */
export async function POST(request: Request) {
  const p = await readJson(request);
  if (!sameOrigin(request)) return fail("bad_origin", 403, "Invalid origin");
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("signin", 401, "Sign in required");
  if (!p || typeof p.business !== "string") return fail("bad_request", 400);
  const admin = isPlatformAdmin(user, env);
  const role = admin ? "owner" : (await getMembership(db, user.id, p.business))?.role;
  if (role !== "owner") return fail(role ? "forbidden" : "not_found", role ? 403 : 404);
  const b = await db
    .prepare("SELECT id, suite, vet_on, review_url, archived FROM businesses WHERE id = ?")
    .bind(p.business)
    .first<{ id: string; suite: string | null; vet_on: number; review_url: string | null; archived: string | null }>();
  if (!b || b.archived || (!b.suite && !b.vet_on)) return fail("not_found", 404);
  if (!(await allow(db, `clinic:${user.id}`, 300, 600))) return fail("rate_limited", 429);
  const nowIso = new Date().toISOString();

  switch (String(p.action)) {
    case "get":
      return json(await careSettings(db, b.id, nowIso));
    case "save": {
      const access = await businessAccess(db, b.id);
      if (!access.ok && access.code === "business_suspended") return fail(access.code, 402, "Business is suspended");
      const url = p.reviewUrl === undefined ? b.review_url : cleanReviewUrl(p.reviewUrl);
      if (url === undefined) return fail("bad_url", 400, "The review link must be an https address");
      const reviewOn = p.reviewOn === true;
      if (reviewOn && !url) return fail("no_url", 400, "A review link is needed");
      const hours = (REVIEW_HOURS as readonly number[]).includes(p.reviewHours as number) ? (p.reviewHours as number) : 3;
      // The reminders after a missed date belong to the pet file.
      const recall = b.vet_on && p.recallOn === true ? 1 : 0;
      await db.prepare("UPDATE businesses SET review_on = ?, review_url = ?, review_hours = ?, recall_on = ? WHERE id = ?")
        .bind(reviewOn ? 1 : 0, url, hours, recall, b.id).run();
      return json(await careSettings(db, b.id, nowIso));
    }
    default:
      return fail("bad_request", 400);
  }
}
