import { env } from "cloudflare:workers";
import { getD1 } from "../../../../db";
import { getMemberships, getRole, getUser, isPlatformAdmin, type User } from "../../../../lib/server/auth";
import { fail, json, sameOrigin } from "../../../../lib/server/http";
import { allow } from "../../../../lib/server/rate-limit";
import { israelDate } from "../../../../lib/library";
import { mailReady } from "../../../../lib/server/mailer";
import { agencyById, agencyLang, sendLinks, tripById, type Agency } from "../../../../lib/server/travel";
import { sources, usage } from "../../../../lib/server/flight-data";
import { cleanSender, smsReady } from "../../../../lib/server/sms";
import { vaultReady } from "../../../../lib/server/vault";
import { cleanClient, cleanDeal, cleanFlight, cleanLedger, cleanPerson } from "../../../../lib/travel-crm";
import {
  addLedger, adoptOldTrips, archiveClient, clientById, clientFile, dealById, flightsBoard, listClients, markSeen, recentChanges, refreshFlight, removeDeal, removeFlight,
  removePerson, reveal, saveClient, saveDeal, saveFlight, savePerson, voidLedger, type CrmEnv,
} from "../../../../lib/server/travel-crm";

export const dynamic = "force-dynamic";

// Perkly Travel client files: GET the list (?q), one file (?client), or the flights board (?board); POST one action.
// The agency's people (and Perkly's admins) use it. Opening a sensitive value is logged on the file.

async function agencyFor(db: D1Database, user: User, wanted: string | null): Promise<{ agency: Agency; role: string } | { error: Response }> {
  const admin = isPlatformAdmin(user, env);
  const mine = (await getMemberships(db, user.id)).filter((m) => m.program === "travel");
  const id = wanted ?? mine[0]?.business ?? null;
  if (!id) return { error: fail("no_agency", 404) };
  const role = admin ? "owner" : await getRole(db, user.id, id);
  if (!role) return { error: fail("not_found", 404) };
  const agency = await agencyById(db, id);
  if (!agency) return { error: fail("not_found", 404) };
  return { agency, role };
}

const crmEnv = () => env as unknown as CrmEnv;

export async function GET(request: Request) {
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("signin", 401);
  const url = new URL(request.url);
  const found = await agencyFor(db, user, url.searchParams.get("business"));
  if ("error" in found) return found.error;
  const { agency } = found;
  const now = new Date();
  const today = israelDate(now);
  const e = crmEnv();
  const client = url.searchParams.get("client");
  if (client) {
    const file = await clientFile(db, e, agency.id, client, today);
    if (!file) return fail("not_found", 404);
    return json(file);
  }
  if (url.searchParams.get("board")) {
    const days = Math.min(60, Math.max(1, Number(url.searchParams.get("days")) || 14));
    const from = israelDate(new Date(now.getTime() - 86_400_000));
    const to = israelDate(new Date(now.getTime() + days * 86_400_000));
    const [flights, changes] = await Promise.all([flightsBoard(db, agency.id, from, to), recentChanges(db, agency.id)]);
    return json({ flights, changes, today });
  }
  // Trips made before client files become client files the first time the list opens.
  await adoptOldTrips(db, agency.id, user.id, now);
  const q = url.searchParams.get("q");
  const [clients, used, lang] = await Promise.all([listClients(db, agency.id, q, today), usage(db, now), agencyLang(db, agency)]);
  const sms = await db.prepare("SELECT travel_sms_from FROM businesses WHERE id = ?").bind(agency.id).first<{ travel_sms_from: string | null }>();
  return json({
    clients, today, lang,
    setup: { vault: vaultReady(e), sources: sources(e), sms: smsReady(e), mail: mailReady(e), usage: used, sms_from: sms?.travel_sms_from ?? null },
  });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("bad_origin", 403);
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("signin", 401);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") return fail("bad_request", 400);
  const found = await agencyFor(db, user, typeof body.business === "string" ? body.business : null);
  if ("error" in found) return found.error;
  const { agency, role } = found;
  if (!(await allow(db, `travel-crm:${user.id}`, 1200, 3600))) return fail("rate_limited", 429);
  const now = new Date();
  const origin = new URL(request.url).origin;
  const e = crmEnv();

  if (body.action === "save_client") {
    const c = cleanClient((body.client ?? {}) as Record<string, unknown>);
    if (!c.ok) return fail(c.error, 400);
    const id = await saveClient(db, agency.id, c.client, typeof body.id === "string" && body.id ? body.id : null, user.id, now);
    return id ? json({ ok: true, id }) : fail("not_found", 404);
  }
  if (body.action === "settings") {
    if (role !== "owner") return fail("forbidden", 403);
    const from = body.sms_from === "" || body.sms_from == null ? null : cleanSender(body.sms_from);
    if (body.sms_from && !from) return fail("bad_sender", 400);
    await db.prepare("UPDATE businesses SET travel_sms_from = ? WHERE id = ?").bind(from, agency.id).run();
    return json({ ok: true });
  }

  // Everything else is about one client file.
  const client = await clientById(db, agency.id, body.client);
  if (!client) return fail("not_found", 404);
  const cid = client.id;
  switch (body.action) {
    case "archive_client": {
      const r = await archiveClient(db, agency.id, cid, now);
      return r === "ok" ? json({ ok: true }) : fail(r, 409);
    }
    case "save_person": {
      const p = cleanPerson((body.person ?? {}) as Record<string, unknown>);
      if (!p.ok) return fail(p.error, 400);
      const r = await savePerson(db, e, agency.id, cid, p.person, typeof body.id === "string" && body.id ? body.id : null, now);
      return r.ok ? json({ ok: true, id: r.id }) : fail(r.error, r.error === "not_found" ? 404 : 409);
    }
    case "remove_person": {
      const r = await removePerson(db, agency.id, cid, String(body.id ?? ""), now);
      return r === "ok" ? json({ ok: true }) : fail(r, r === "not_found" ? 404 : 409);
    }
    case "reveal": {
      const what = body.what === "passport" ? "passport" : "id";
      const v = await reveal(db, e, agency.id, cid, String(body.person ?? ""), what, user.id, now);
      return v ? json({ ok: true, value: v }) : fail("not_found", 404);
    }
    case "save_deal": {
      const d = cleanDeal((body.deal ?? {}) as Record<string, unknown>);
      if (!d.ok) return fail(d.error, 400);
      const raw = (body.deal ?? {}) as Record<string, unknown>;
      const start = typeof raw.start === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.start) ? raw.start : null;
      const end = typeof raw.end === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.end) ? raw.end : null;
      const id = typeof body.id === "string" && body.id ? body.id : null;
      if (!id && !start) return fail("bad_date", 400);
      if (start && end && end < start) return fail("bad_date", 400);
      const saved = await saveDeal(db, agency.id, cid, d.deal, { start: start ?? israelDate(now), end }, id, now);
      return saved ? json({ ok: true, id: saved }) : fail("not_found", 404);
    }
    case "remove_deal": {
      return (await removeDeal(db, e, agency.id, cid, String(body.id ?? ""), now)) ? json({ ok: true }) : fail("not_found", 404);
    }
    case "save_flight": {
      const deal = await dealById(db, agency.id, cid, body.deal);
      if (!deal) return fail("not_found", 404);
      const f = cleanFlight((body.flight ?? {}) as Record<string, unknown>);
      if (!f.ok) return fail(f.error, 400);
      const people = Array.isArray(body.people) ? body.people.filter((x): x is string => typeof x === "string").slice(0, 30) : [];
      const r = await saveFlight(db, e, agency.id, cid, deal.id, f.flight, people, typeof body.id === "string" && body.id ? body.id : null, origin, now);
      return r.ok ? json({ ok: true, id: r.id }) : fail(r.error, r.error === "not_found" ? 404 : 400);
    }
    case "remove_flight": {
      const deal = await dealById(db, agency.id, cid, body.deal);
      if (!deal) return fail("not_found", 404);
      return (await removeFlight(db, e, agency.id, deal.id, String(body.id ?? ""), now)) ? json({ ok: true }) : fail("not_found", 404);
    }
    case "refresh_flight": {
      if (!sources(e).length) return fail("no_sources", 409);
      if (!(await allow(db, `travel-refresh:${agency.id}`, 120, 3600))) return fail("rate_limited", 429);
      const ok = await db.prepare("SELECT 1 AS x FROM trv_flights f JOIN trips t ON t.id = f.trip WHERE f.id = ? AND t.client = ?").bind(String(body.id ?? ""), cid).first();
      if (!ok) return fail("not_found", 404);
      const r = await refreshFlight(db, e, agency.id, String(body.id), origin, now);
      return json({ ok: true, ...r });
    }
    case "add_ledger": {
      const r = cleanLedger((body.row ?? {}) as Record<string, unknown>);
      if (!r.ok) return fail(r.error, 400);
      const id = await addLedger(db, agency.id, cid, r.row, user.id, now);
      return id ? json({ ok: true, id }) : fail("not_found", 404);
    }
    case "void_ledger": {
      return (await voidLedger(db, agency.id, cid, String(body.id ?? ""), user.id, now)) ? json({ ok: true }) : fail("not_found", 404);
    }
    case "seen": {
      await markSeen(db, agency.id, cid, now);
      return json({ ok: true });
    }
    case "send_cards": {
      // Emails each traveler of a deal the link to their wallet card.
      const deal = await dealById(db, agency.id, cid, body.deal);
      const trip = deal ? await tripById(db, agency.id, deal.id) : null;
      if (!trip) return fail("not_found", 404);
      const r = await sendLinks(db, e, agency, trip, origin, now);
      return json({ ok: true, ...r });
    }
  }
  return fail("unknown_action", 400);
}
