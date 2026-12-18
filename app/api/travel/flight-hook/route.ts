import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import { onFlightHook, type CrmEnv } from "../../../../lib/server/travel-crm";

export const dynamic = "force-dynamic";

// FlightAware AeroAPI pushes a flight's events here (?f=<flight>&t=<token>). The token is tied to the flight; the
// push only makes us look the flight up again, so a forged one can cost a query at most. Always answers quickly.
export async function POST(request: Request) {
  const url = new URL(request.url);
  const flight = url.searchParams.get("f") ?? "";
  const token = url.searchParams.get("t") ?? "";
  await request.text().catch(() => "");
  const ok = await onFlightHook(getD1(), env as unknown as CrmEnv, flight, token, url.origin, new Date()).catch((e) => {
    console.error("flight hook failed:", e);
    return true;
  });
  return new Response(null, { status: ok ? 204 : 404 });
}
