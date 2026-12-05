// Who may read a business's reports: its owners, and a platform admin for any business.

import { env } from "cloudflare:workers";
import { getMemberships, isPlatformAdmin, type User } from "./auth";

/** The owner's own businesses, plus (for a platform admin) the one asked for; `pick` is the one to show. */
export async function reportBusiness(db: D1Database, user: User, wanted: string | null) {
  const owned = (await getMemberships(db, user.id)).filter((m) => m.role === "owner").map((m) => ({ id: m.business, name: m.businessName }));
  let pick = wanted ? owned.find((b) => b.id === wanted) : owned[0];
  if (!pick && wanted && isPlatformAdmin(user, env)) {
    const b = await db.prepare("SELECT id, name FROM businesses WHERE id = ? AND archived IS NULL").bind(wanted).first<{ id: string; name: string }>();
    if (b) { pick = b; owned.push(b); }
  }
  return { owned, pick };
}
