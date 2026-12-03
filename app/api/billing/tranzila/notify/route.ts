import { env } from "cloudflare:workers";
import { acceptCard, readFields } from "../../../../../lib/server/tranzila-card";
import { tranzilaConfigured } from "../../../../../lib/server/tranzila";

export const dynamic = "force-dynamic";

// Tranzila's notice after the owner typed a card on its page. Checked with Tranzila before anything is saved
// (lib/server/tranzila-card.ts). Always answers 200, so Tranzila doesn't keep retrying a notice we refused.
export async function POST(request: Request) {
  if (!tranzilaConfigured(env)) return new Response("not configured", { status: 503 });
  const r = await acceptCard(env, await readFields(request));
  console.log(`tranzila notice ${r.state?.b ?? "?"}: ${r.result}`);
  return new Response("OK", { status: 200, headers: { "Content-Type": "text/plain" } });
}
