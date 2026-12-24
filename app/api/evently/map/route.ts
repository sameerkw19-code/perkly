import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import { getRole, getUser, isPlatformAdmin } from "../../../../lib/server/auth";
import { fail, json, sameOrigin } from "../../../../lib/server/http";
import { allow } from "../../../../lib/server/rate-limit";
import { eventById, evBusiness } from "../../../../lib/server/evently";

export const dynamic = "force-dynamic";

// The hall's picture behind the seat map. POST ?business&event (the body is the image) keeps it and returns its id
// (the event uses it once the organizer saves); GET ?id shows it to anyone (the public sale page draws it).

const MAP_MAX = 1_500_000;

function imageType(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > MAP_MAX + 4096) return fail("too_large", 413, "The picture is too large");
  if (!sameOrigin(request)) return fail("bad_origin", 403);
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("signin", 401);
  const url = new URL(request.url);
  const business = url.searchParams.get("business") ?? "";
  const role = isPlatformAdmin(user, env) ? "owner" : await getRole(db, user.id, business);
  if (!role) return fail("not_found", 404);
  if (role !== "owner") return fail("forbidden", 403);
  const b = await evBusiness(db, business);
  const e = b ? await eventById(db, b.id, url.searchParams.get("event")) : null;
  if (!b || !e) return fail("not_found", 404);
  if (!(await allow(db, `evently-map:${user.id}`, 60, 3600))) return fail("rate_limited", 429);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > MAP_MAX) return fail("too_large", 413);
  const mime = imageType(bytes);
  if (!mime) return fail("not_image", 415, "PNG, JPEG or WebP only");
  const id = crypto.randomUUID().replace(/-/g, "");
  const now = new Date().toISOString();
  await db.batch([
    db.prepare("INSERT INTO evt_maps(id, business, event, mime, data, created) VALUES(?, ?, ?, ?, ?, ?)").bind(id, b.id, e.id, mime, bytes, now),
    db.prepare("UPDATE evt_events SET map = ?, updated = ? WHERE id = ?").bind(id, now, e.id),
    db.prepare("DELETE FROM evt_maps WHERE event = ? AND id <> ?").bind(e.id, id),
  ]);
  return json({ ok: true, id });
}

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f]{32}$/.test(id)) return fail("not_found", 404);
  const row = await getD1().prepare("SELECT mime, data FROM evt_maps WHERE id = ?").bind(id).first<{ mime: string; data: ArrayBuffer }>();
  if (!row) return fail("not_found", 404);
  return new Response(new Uint8Array(row.data), {
    headers: { "content-type": row.mime, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" },
  });
}
