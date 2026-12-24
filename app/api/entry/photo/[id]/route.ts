import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { getRole, getUser, isPlatformAdmin } from "../../../../../lib/server/auth";
import { sha256 } from "../../../../../lib/server/crypto";

export const dynamic = "force-dynamic";

// GET /api/entry/photo/<id>[?k=<card secret>] — a member's photo. Personal: only the business's team (signed in),
// or the member's own card (its secret). Never cached by shared caches.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!/^[0-9a-f-]{36}$/.test(id)) return notFound();
  const db = getD1();
  const row = await db
    .prepare("SELECT p.business, p.mime, p.data, c.card_hash FROM member_photos p JOIN customers c ON c.id = p.customer WHERE p.id = ?")
    .bind(id)
    .first<{ business: string; mime: string; data: ArrayBuffer | number[]; card_hash: string | null }>();
  if (!row) return notFound();
  const k = new URL(request.url).searchParams.get("k");
  let ok = !!k && k.length <= 100 && !!row.card_hash && (await sha256(k)) === row.card_hash;
  if (!ok) {
    const user = await getUser(db, request.headers.get("cookie"));
    ok = !!user && (isPlatformAdmin(user, env) || !!(await getRole(db, user.id, row.business)));
  }
  if (!ok) return notFound();
  const body = row.data instanceof ArrayBuffer ? row.data : new Uint8Array(row.data as number[]);
  return new Response(body, {
    headers: {
      "Content-Type": row.mime,
      "Cache-Control": "private, max-age=3600",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Referrer-Policy": "no-referrer",
    },
  });
}
