import { getD1 } from "../../../../db";
import { clientIp, fail } from "../../../../lib/server/http";
import { allow } from "../../../../lib/server/rate-limit";
import { cardByKey, readFile } from "../../../../lib/server/travel";

export const dynamic = "force-dynamic";

// GET /t/<key>/file → the trip PDF, for the passenger (the link on their trip page and on the back of the pass).
export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const db = getD1();
  if (!(await allow(db, `trip-file:${clientIp(request)}`, 60, 600))) return fail("rate_limited", 429);
  const card = await cardByKey(db, key);
  const f = card?.trip.file ? await readFile(db, card.trip.file) : null;
  if (!f) return fail("not_found", 404);
  return new Response(f.bytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
