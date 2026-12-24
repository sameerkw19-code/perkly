import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import { getRole, getUser, isPlatformAdmin } from "../../../../lib/server/auth";
import { fail, json, sameOrigin } from "../../../../lib/server/http";
import { imageInfo } from "../../../../lib/server/image";
import { allow } from "../../../../lib/server/rate-limit";
import { pushAppleCustomer } from "../../../../lib/server/apple-push";

export const dynamic = "force-dynamic";

// The station shrinks the photo to a small JPEG first; this is a safety cap.
const MAX_BYTES = 300_000;

// POST ?business&customer[&member] — the photo of a card holder (or a family member on the card), taken at the desk.
// The business's team only. The photo replaces the one before; it is shown at the gate and on the member's own card.
export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES + 4096) return fail("too_large", 413, "Photo is too large");
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!sameOrigin(request)) return fail("bad_origin", 403);
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("signin", 401);
  const url = new URL(request.url);
  const business = url.searchParams.get("business") ?? "";
  const customer = url.searchParams.get("customer") ?? "";
  const member = url.searchParams.get("member") || null;
  if (!isPlatformAdmin(user, env) && !(await getRole(db, user.id, business))) return fail("not_found", 404);
  const card = await db
    .prepare("SELECT c.id FROM customers c JOIN businesses b ON b.id = c.business WHERE c.id = ? AND c.business = ? AND c.archived IS NULL AND b.program = 'entry'")
    .bind(customer, business)
    .first<{ id: string }>();
  if (!card) return fail("unknown_card", 404);
  if (member && !(await db.prepare("SELECT id FROM entry_members WHERE id = ? AND customer = ? AND removed IS NULL").bind(member, card.id).first())) return fail("not_found", 404);
  if (!bytes.length || bytes.length > MAX_BYTES) return fail("image_too_big", 413);
  if (!(await allow(db, `photo:${user.id}`, 120, 3600))) return fail("rate_limited", 429);
  const info = imageInfo(bytes);
  if (!info || info.width < 32 || info.height < 32 || info.width > 2000 || info.height > 2000) return fail("image_type", 415);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.batch([
    member
      ? db.prepare("DELETE FROM member_photos WHERE customer = ? AND member = ?").bind(card.id, member)
      : db.prepare("DELETE FROM member_photos WHERE customer = ? AND member IS NULL").bind(card.id),
    db.prepare("INSERT INTO member_photos(id, business, customer, member, mime, bytes, data, created, created_by) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, business, card.id, member, info.mime, bytes.length, bytes, now, user.id),
    member
      ? db.prepare("UPDATE entry_members SET photo = ? WHERE id = ?").bind(id, member)
      : db.prepare("UPDATE customers SET photo = ?, appt_updated = ? WHERE id = ?").bind(id, now, card.id),
  ]);
  // The holder's photo is on the Apple pass: the saved passes fetch the new one.
  if (!member) pushAppleCustomer(db, card.id);
  return json({ id });
}

// DELETE ?business&customer[&member] — remove a photo.
export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return fail("bad_origin", 403);
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("signin", 401);
  const url = new URL(request.url);
  const business = url.searchParams.get("business") ?? "";
  const customer = url.searchParams.get("customer") ?? "";
  const member = url.searchParams.get("member") || null;
  if (!isPlatformAdmin(user, env) && !(await getRole(db, user.id, business))) return fail("not_found", 404);
  const card = await db.prepare("SELECT id FROM customers WHERE id = ? AND business = ?").bind(customer, business).first<{ id: string }>();
  if (!card) return fail("unknown_card", 404);
  const now = new Date().toISOString();
  await db.batch([
    member
      ? db.prepare("DELETE FROM member_photos WHERE customer = ? AND member = ?").bind(card.id, member)
      : db.prepare("DELETE FROM member_photos WHERE customer = ? AND member IS NULL").bind(card.id),
    member
      ? db.prepare("UPDATE entry_members SET photo = NULL WHERE id = ? AND customer = ?").bind(member, card.id)
      : db.prepare("UPDATE customers SET photo = NULL, appt_updated = ? WHERE id = ?").bind(now, card.id),
  ]);
  if (!member) pushAppleCustomer(db, card.id);
  return json({ ok: true });
}
