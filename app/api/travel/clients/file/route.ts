import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { getRole, getUser, isPlatformAdmin } from "../../../../../lib/server/auth";
import { fail, json, sameOrigin } from "../../../../../lib/server/http";
import { allow } from "../../../../../lib/server/rate-limit";
import { agencyById } from "../../../../../lib/server/travel";
import { clientById, dealById, deleteClientFile, DOC_MAX, fileType, putClientFile, readClientFile, type CrmEnv } from "../../../../../lib/server/travel-crm";

export const dynamic = "force-dynamic";

// Passport photos and documents of a client file, sealed. POST ?business&client&kind=passport|doc&person&trip&name
// keeps one (the body is the file: PDF, PNG, JPEG or WebP); GET ?business&client&id opens it (logged); DELETE removes it.

async function access(request: Request) {
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return { error: fail("signin", 401) };
  const url = new URL(request.url);
  const business = url.searchParams.get("business") ?? "";
  if (!isPlatformAdmin(user, env) && !(await getRole(db, user.id, business))) return { error: fail("not_found", 404) };
  const agency = await agencyById(db, business);
  const client = agency ? await clientById(db, business, url.searchParams.get("client")) : null;
  if (!agency || !client) return { error: fail("not_found", 404) };
  return { db, user, agency, client, url };
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > DOC_MAX + 4096) return fail("too_large", 413);
  if (!sameOrigin(request)) return fail("bad_origin", 403);
  const a = await access(request);
  if ("error" in a) return a.error;
  if (!(await allow(a.db, `travel-doc:${a.user.id}`, 200, 3600))) return fail("rate_limited", 429);
  const kind = a.url.searchParams.get("kind") === "passport" ? "passport" : "doc";
  const person = a.url.searchParams.get("person");
  if (person && !(await a.db.prepare("SELECT 1 AS x FROM trv_people WHERE id = ? AND client = ? AND archived IS NULL").bind(person, a.client.id).first())) return fail("not_found", 404);
  const tripId = a.url.searchParams.get("trip");
  const deal = tripId ? await dealById(a.db, a.agency.id, a.client.id, tripId) : null;
  if (tripId && !deal) return fail("not_found", 404);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > DOC_MAX) return fail("too_large", 413);
  const mime = fileType(bytes);
  if (!mime) return fail("bad_type", 415, "PDF, PNG, JPEG or WebP only");
  const r = await putClientFile(a.db, env as unknown as CrmEnv, a.agency.id, a.client.id,
    { kind, person, trip: deal?.id ?? null, name: a.url.searchParams.get("name") ?? (kind === "passport" ? "passport" : "document"), mime, bytes }, a.user.id, new Date());
  return r.ok ? json({ ok: true, id: r.id }) : fail(r.error, 409);
}

export async function GET(request: Request) {
  const a = await access(request);
  if ("error" in a) return a.error;
  const f = await readClientFile(a.db, env as unknown as CrmEnv, a.agency.id, a.client.id, a.url.searchParams.get("id") ?? "", a.user.id, new Date());
  if (!f) return fail("not_found", 404);
  const inline = f.mime.startsWith("image/") || f.mime === "application/pdf";
  return new Response(f.bytes, {
    headers: {
      "content-type": f.mime,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; object-src 'self'; plugin-types application/pdf",
      "referrer-policy": "no-referrer",
    },
  });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return fail("bad_origin", 403);
  const a = await access(request);
  if ("error" in a) return a.error;
  return (await deleteClientFile(a.db, a.agency.id, a.client.id, a.url.searchParams.get("id") ?? "")) ? json({ ok: true }) : fail("not_found", 404);
}
