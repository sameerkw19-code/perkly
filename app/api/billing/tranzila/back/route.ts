import { env } from "cloudflare:workers";
import { acceptCard, readFields } from "../../../../../lib/server/tranzila-card";
import { tranzilaConfigured } from "../../../../../lib/server/tranzila";

export const dynamic = "force-dynamic";

// Tranzila's page sends the owner here when they're done, inside its frame on our card page. The card is saved here
// too if Tranzila's notice hasn't arrived yet, then the whole window goes back to the subscription page (or the setup).
async function back(request: Request): Promise<Response> {
  const f = await readFields(request);
  const r = tranzilaConfigured(env) ? await acceptCard(env, f) : { state: null, result: "invalid" as const };
  const ok = r.result === "saved" || r.result === "updated" || r.result === "done";
  const card = ok ? "ok" : r.result === "taken" ? "taken" : "failed";
  const to = r.state?.f === "start" ? `/start?b=${encodeURIComponent(r.state.b)}&card=${card}` : `/billing?card=${card}`;
  const html = `<!doctype html><meta charset="utf-8"><title>Perkly</title><p style="font-family:sans-serif">…</p><script>(window.top||window).location.replace(${JSON.stringify(to)});</script><noscript><a href="${to}" target="_top">המשך</a></noscript>`;
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      // Shown inside Tranzila's frame on our own card page.
      "Content-Security-Policy": "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
      "X-Frame-Options": "SAMEORIGIN",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export const GET = back;
export const POST = back;
