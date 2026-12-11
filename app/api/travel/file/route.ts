import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import { getRole, getUser, isPlatformAdmin } from "../../../../lib/server/auth";
import { fail, json, sameOrigin } from "../../../../lib/server/http";
import { allow } from "../../../../lib/server/rate-limit";
import { refreshCard } from "../../../../lib/server/events";
import { agencyById, dropFile, FILE_MAX, isPdf, putFile, readFile, tripById } from "../../../../lib/server/travel";

export const dynamic = "force-dynamic";

// The trip PDF (itinerary, tickets, hotel, insurance), for the agency: POST ?business&trip&name puts it (the body
// is the PDF), DELETE removes it, GET downloads it. Passengers open it from their trip page (/t/<key>/file).

async function access(request: Request) {
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return { error: fail("signin", 401) };
  const url = new URL(request.url);
  const business = url.searchParams.get("business") ?? "";
  if (!isPlatformAdmin(user, env) && !(await getRole(db, user.id, business))) return { error: fail("not_found", 404) };
  const agency = await agencyById(db, business);
  const trip = agency ? await tripById(db, business, url.searchParams.get("trip")) : null;
  if (!trip) return { error: fail("not_found", 404) };
  return { db, user, trip, url };
}

/** Every passenger's card shows (or stops showing) the PDF link. */
async function refreshTrip(db: D1Database, business: string, trip: string, now: Date) {
  const rows = (await db.prepare("SELECT id FROM customers WHERE business = ? AND trip = ? AND archived IS NULL").bind(business, trip).all<{ id: string }>()).results ?? [];
  for (const r of rows) await refreshCard(db, r.id, now);
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > FILE_MAX + 4096) return fail("too_large", 413, "The PDF is too large");
  if (!sameOrigin(request)) return fail("bad_origin", 403);
  const a = await access(request);
  if ("error" in a) return a.error;
  if (!(await allow(a.db, `travel-file:${a.user.id}`, 120, 3600))) return fail("rate_limited", 429);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > FILE_MAX) return fail("too_large", 413);
  if (!isPdf(bytes)) return fail("not_pdf", 415, "Only PDF files");
  const name = (a.url.searchParams.get("name") || "trip.pdf").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120);
  const now = new Date();
  const id = await putFile(a.db, a.url.searchParams.get("business")!, a.trip, name, bytes, now);
  await refreshTrip(a.db, a.url.searchParams.get("business")!, a.trip.id, now);
  return json({ ok: true, id, name, bytes: bytes.length });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return fail("bad_origin", 403);
  const a = await access(request);
  if ("error" in a) return a.error;
  const now = new Date();
  await dropFile(a.db, a.trip, now);
  await refreshTrip(a.db, a.url.searchParams.get("business")!, a.trip.id, now);
  return json({ ok: true });
}

export async function GET(request: Request) {
  const a = await access(request);
  if ("error" in a) return a.error;
  const f = a.trip.file ? await readFile(a.db, a.trip.file) : null;
  if (!f) return fail("not_found", 404);
  return new Response(f.bytes, {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
