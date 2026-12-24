// The entry card's family members, photos and the gate's numbers (program 'entry', see lib/programs.ts).
// Photos are personal data: stored apart from the public card images and served only to the business's team
// (signed in) or on the member's own card (with the card's secret).
import { fail, json, str } from "./http";
import { israelTime } from "../appointment.ts";
import { israelDate } from "../library.ts";
import { MEMBERS_MAX } from "../programs.ts";

export type EntryMember = { id: string; name: string; photo: string | null };

/** The family members on a card, oldest first. */
export async function entryMembers(db: D1Database, customer: string): Promise<EntryMember[]> {
  const { results } = await db
    .prepare("SELECT id, name, photo FROM entry_members WHERE customer = ? AND removed IS NULL ORDER BY created, id LIMIT ?")
    .bind(customer, MEMBERS_MAX)
    .all<EntryMember>();
  return results ?? [];
}

/** People who came in today (Israel time), counting family and guests, and how many times cards were scanned in. */
export async function entriesToday(db: D1Database, business: string, branch: string | null): Promise<{ people: number; visits: number }> {
  const start = israelTime(israelDate(new Date()), "0:00")!.toISOString();
  const row = await db
    .prepare("SELECT COALESCE(SUM(delta), 0) AS people, COUNT(*) AS visits FROM events WHERE business = ? AND kind = 'enter' AND created >= ? AND (? IS NULL OR branch = ?)")
    .bind(business, start, branch, branch)
    .first<{ people: number; visits: number }>();
  return { people: row?.people ?? 0, visits: row?.visits ?? 0 };
}

export const ENTRY_ACTIONS = ["en_member_add", "en_member_remove", "en_today"] as const;

/** Family members (the team adds and removes them at the desk) and today's count at the gate. */
export async function entryAction(x: { db: D1Database; p: Record<string, unknown>; business: { id: string }; branch: string | null }): Promise<Response> {
  const { db, p, business } = x;
  if (p.action === "en_today") return json(await entriesToday(db, business.id, x.branch));
  const customer = str(p.customer, 64);
  const c = customer ? await db.prepare("SELECT id FROM customers WHERE id = ? AND business = ? AND archived IS NULL").bind(customer, business.id).first<{ id: string }>() : null;
  if (!c) return fail("unknown_card", 404, "Customer not found");
  if (p.action === "en_member_add") {
    const name = str(p.name, 60);
    if (!name) return fail("bad_details", 400, "Write the family member's name");
    const n = await db.prepare("SELECT COUNT(*) AS n FROM entry_members WHERE customer = ? AND removed IS NULL").bind(c.id).first<{ n: number }>();
    if ((n?.n ?? 0) >= MEMBERS_MAX) return fail("members_max", 409, `Up to ${MEMBERS_MAX} family members`);
    const id = crypto.randomUUID();
    await db.prepare("INSERT INTO entry_members(id, business, customer, name, created) VALUES(?, ?, ?, ?, ?)").bind(id, business.id, c.id, name, new Date().toISOString()).run();
    return json({ id, members: await entryMembers(db, c.id) });
  }
  // en_member_remove: kept for the history, hidden from the card; their photo is deleted.
  const member = str(p.member, 64);
  const r = await db.prepare("UPDATE entry_members SET removed = ?, photo = NULL WHERE id = ? AND customer = ? AND removed IS NULL").bind(new Date().toISOString(), member ?? "", c.id).run();
  if (!r.meta.changes) return fail("not_found", 404);
  await db.prepare("DELETE FROM member_photos WHERE customer = ? AND member = ?").bind(c.id, member).run();
  return json({ ok: true, members: await entryMembers(db, c.id) });
}
