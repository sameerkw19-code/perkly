// Live flight data from three sources, in order: FlightAware AeroAPI (also pushes alerts to us), then Aviationstack
// and AeroDataBox as backups. A source is used only when its key is set (Cloudflare secrets); the first one that
// knows the flight answers. Each query is counted per month and source, and stops at the monthly cap.
import { fromAeroApi, fromAeroDataBox, fromAviationstack, type Snap } from "../travel-crm";

export type FlightEnv = {
  AEROAPI_KEY?: string;
  AVIATIONSTACK_KEY?: string;
  AERODATABOX_KEY?: string;
  /** RapidAPI (default) or API.Market host for AeroDataBox. */
  AERODATABOX_HOST?: string;
  /** Queries a month per source before it stops (default 3000). */
  FLIGHT_QUERY_CAP?: string;
  /** Local tests only: stand-ins for the three APIs. */
  AEROAPI_BASE?: string;
  AVIATIONSTACK_BASE?: string;
  AERODATABOX_BASE?: string;
};

export type Source = "aeroapi" | "aviationstack" | "aerodatabox";

export function sources(env: FlightEnv): Source[] {
  return [env.AEROAPI_KEY ? "aeroapi" : null, env.AVIATIONSTACK_KEY ? "aviationstack" : null, env.AERODATABOX_KEY ? "aerodatabox" : null].filter((s): s is Source => !!s);
}

const month = (now: Date) => now.toISOString().slice(0, 7);

/** Counts one query; false when the source used its monthly cap. */
async function spend(db: D1Database, env: FlightEnv, source: Source, now: Date): Promise<boolean> {
  const cap = Math.max(1, Number(env.FLIGHT_QUERY_CAP) || 3000);
  const r = await db.prepare(
    `INSERT INTO trv_usage(month, source, queries) VALUES(?1, ?2, 1)
     ON CONFLICT(month, source) DO UPDATE SET queries = queries + 1 WHERE queries < ?3 RETURNING queries`,
  ).bind(month(now), source, cap).first<{ queries: number }>();
  return !!r;
}

export async function usage(db: D1Database, now: Date): Promise<Record<string, number>> {
  const rows = (await db.prepare("SELECT source, queries FROM trv_usage WHERE month = ?").bind(month(now)).all<{ source: string; queries: number }>()).results ?? [];
  return Object.fromEntries(rows.map((r) => [r.source, r.queries]));
}

async function getJson(url: string, headers: Record<string, string>): Promise<{ status: number; body: unknown }> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 12_000);
  try {
    const r = await fetch(url, { headers: { accept: "application/json", ...headers }, signal: ctl.signal });
    return { status: r.status, body: await r.json().catch(() => null) };
  } finally {
    clearTimeout(t);
  }
}

const addDays = (date: string, n: number) => new Date(Date.parse(date + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);

/** One source's answer for a flight on its departure date (local), or null when it doesn't know it. */
async function ask(db: D1Database, env: FlightEnv, source: Source, ident: string, date: string, now: Date): Promise<Snap | null> {
  if (!(await spend(db, env, source, now))) return null;
  if (source === "aeroapi") {
    // AeroAPI answers from 10 days back to 2 days ahead; the window covers the local date in any time zone.
    const base = env.AEROAPI_BASE ?? "https://aeroapi.flightaware.com/aeroapi";
    const q = new URLSearchParams({ ident_type: "designator", start: `${addDays(date, -1)}T00:00:00Z`, end: `${addDays(date, 2)}T00:00:00Z` });
    const r = await getJson(`${base}/flights/${encodeURIComponent(ident)}?${q}`, { "x-apikey": env.AEROAPI_KEY! });
    return r.status === 200 ? fromAeroApi(r.body, date) : null;
  }
  if (source === "aviationstack") {
    const base = env.AVIATIONSTACK_BASE ?? "https://api.aviationstack.com/v1";
    const q = new URLSearchParams({ access_key: env.AVIATIONSTACK_KEY!, flight_iata: ident });
    const r = await getJson(`${base}/flights?${q}`, {});
    return r.status === 200 ? fromAviationstack(r.body, date) : null;
  }
  const host = env.AERODATABOX_HOST ?? "aerodatabox.p.rapidapi.com";
  const base = env.AERODATABOX_BASE ?? `https://${host}`;
  const r = await getJson(`${base}/flights/number/${encodeURIComponent(ident)}/${date}?withAircraftImage=false&withLocation=false`, { "x-rapidapi-key": env.AERODATABOX_KEY!, "x-rapidapi-host": host });
  return r.status === 200 ? fromAeroDataBox(r.body, date) : null;
}

/** The flight as the first source that knows it says. Errors of one source go on to the next. */
export async function lookupFlight(db: D1Database, env: FlightEnv, ident: string, date: string, now: Date, skip: Source[] = []): Promise<{ snap: Snap; source: Source } | null> {
  for (const s of sources(env)) {
    if (skip.includes(s)) continue;
    // AeroAPI knows a flight from two days before it: further away, ask the backups.
    if (s === "aeroapi" && Date.parse(date + "T00:00:00Z") - now.getTime() > 2 * 86_400_000) continue;
    try {
      const snap = await ask(db, env, s, ident, date, now);
      if (snap) return { snap, source: s };
    } catch (e) {
      console.error(`flight data ${s} failed:`, e);
    }
  }
  return null;
}

/**
 * Asks AeroAPI to push events of this flight (filed, departure, arrival, cancelled, diverted) to our address. The
 * address carries a secret token, and the push only makes us look again: we never take its content as is.
 */
export async function setAlert(env: FlightEnv, ident: string, date: string, target: string): Promise<string | null> {
  if (!env.AEROAPI_KEY) return null;
  const base = env.AEROAPI_BASE ?? "https://aeroapi.flightaware.com/aeroapi";
  try {
    const r = await fetch(`${base}/alerts`, {
      method: "POST",
      headers: { "x-apikey": env.AEROAPI_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        ident, start: addDays(date, -1), end: addDays(date, 1), max_weekly: 1000, target_url: target,
        events: { arrival: true, cancelled: true, departure: true, diverted: true, filed: true, out: true, off: true, on: true, in: true },
      }),
    });
    if (r.status !== 201 && r.status !== 200) return null;
    const loc = r.headers.get("location") ?? "";
    const fromLoc = /\/alerts\/(\d+)/.exec(loc)?.[1];
    const body = (await r.json().catch(() => null)) as { id?: number | string } | null;
    return fromLoc ?? (body?.id != null ? String(body.id) : null);
  } catch (e) {
    console.error("aeroapi alert failed:", e);
    return null;
  }
}

export async function dropAlert(env: FlightEnv, id: string): Promise<void> {
  if (!env.AEROAPI_KEY) return;
  const base = env.AEROAPI_BASE ?? "https://aeroapi.flightaware.com/aeroapi";
  await fetch(`${base}/alerts/${encodeURIComponent(id)}`, { method: "DELETE", headers: { "x-apikey": env.AEROAPI_KEY } }).catch(() => undefined);
}
