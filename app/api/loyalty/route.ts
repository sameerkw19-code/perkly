import { STAFF_LINK_SIZES } from "../../../lib/workers";
import { env, waitUntil } from "cloudflare:workers";
import { getD1 } from "../../../db";
import { getMembership, getMemberships, getUser, isPlatformAdmin, normalizeEmail } from "../../../lib/server/auth";
import { randomCode, randomToken, sha256 } from "../../../lib/server/crypto";
import { fail, json, readJson, sameOrigin, str } from "../../../lib/server/http";
import { allow } from "../../../lib/server/rate-limit";
import { formatPhone, maskPhone, normalizePhone } from "../../../lib/phone";
import { arabicProgram, assetIds, defaultDesign, designChecks, is3d, sanitizeDesign, STAMP_ICONS, type PresetIcon } from "../../../lib/design";
import { programFields } from "../../../lib/program-fields";
import { assetMeta, liveDesign, ownsAssets, passLook, publishedDesign } from "../../../lib/server/designs";
import { originalPhone, releaseArchivedPhone } from "../../../lib/server/customers";
import { AMOUNT_MAX, AVG_TARGET_MAX, BP_MAX, BP_MIN, type Program } from "../../../lib/cashback.ts";
import { START_DAYS, businessAccess, freeLimitReached, hasPaidDesign } from "../../../lib/server/billing";
import { birthdayKeys, formatBirthday, parseBirthday, upcomingKeys } from "../../../lib/birthday";
import { pushAppleBusiness } from "../../../lib/server/apple-push";
import { resolvePlace } from "../../../lib/server/geo";
import { NEAR_TEXT_MAX, nearPhase } from "../../../lib/near-text";
import { israelNow } from "../../../lib/birthday";
import { formatTime, israelTime } from "../../../lib/appointment";
import { freeStarts, parseHours, parseServices, SERVICE_MAX, toMin, weekdayOf } from "../../../lib/calendar";

/** The Israel date ("2026-11-25") of a moment. */
function israelDateOf(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
import { REFERRAL_MAX_STAMPS } from "../../../lib/server/referral";
import { ensureBusinessClass, walletConfig } from "../../../lib/server/google-wallet";
import { getSettings } from "../../../lib/server/settings";
import { normalizeSocial, parseSocial } from "../../../lib/social";
import { regionFrom } from "../../../lib/server/region";
import { isKind, startDesign } from "../../../lib/start-design";
import { isSelfProgram } from "../../../lib/leads";
import { activeBranches, cardAction, cardState, type Business, type Customer } from "../../../lib/server/card-actions";
import { recentTitles } from "../../../lib/server/loans";
import { libraryAction, markPassedReminders, readerDetails } from "../../../lib/server/library-admin";
import { EVENT_ACTIONS, eventsAction } from "../../../lib/server/events-admin";
import { ENTRY_ACTIONS, entryAction } from "../../../lib/server/entry";
import { LOAN_DAYS_MAX, LOAN_EXT_DAYS_MAX, LOAN_MAX_EXT_MAX, israelDate, validDate, validRemind } from "../../../lib/library";
import { CLUB_PCT_MAX, PASS_DAYS_MAX, PASS_SIZE_MAX, REPASS_MAX, SERVICE_MONTHS_MAX, isSimple } from "../../../lib/programs";
import { isSuite } from "../../../lib/clinic";
import { ensureBookingSetup } from "../../../lib/server/booking";
import { cameBackSql } from "../../../lib/server/returning";
import { greetBirthday } from "../../../lib/server/customer-messages";
import { validOpenHours } from "../../../lib/open-hours.ts";

export const dynamic = "force-dynamic";


const COLOR = /^#[0-9a-fA-F]{6}$/;


/** Stamps for a reward: 2 to 30. The average card allows longer rounds (a supermarket: 40 baskets, the 41st free). */
function validTarget(v: unknown, program?: string): v is number {
  return Number.isInteger(v) && (v as number) >= 2 && (v as number) <= (program === "average" ? AVG_TARGET_MAX : 30);
}

async function loadBusiness(db: D1Database, id: string) {
  const row = await db
    .prepare("SELECT id, name, reward, target, color, join_code, staff_adjust, reward_mode, reward_expiry_days, birthdays, social, owner_designs, program, cashback_bp, cashback_min, currency, avg_cap, pos_only, near_text, near_text_evening, near_morning_from, near_evening_from, referral_stamps, report_email, appt_extra, appt_points, work_hours, appt_slot, services, loan_days, loan_ext_days, loan_max_ext, loan_remind, loan_max_books, loan_block_late, hold_days, lib_until, lib_after, lib_frozen, pass_size, pass_days, entry_repass, club_pct, service_months, coupon_until, booking_on, booking_key, vet_on, open_hours, gift_text, suite FROM businesses WHERE id = ?")
    .bind(id)
    .first<Omit<Business, "social"> & { social: string | null }>();
  return row ? { ...row, social: parseSocial(row.social) } : null;
}

/** A platform admin opening a business they are not a member of: owner permissions (plus the admin-only actions). */
async function adminMembership(db: D1Database, businessId: unknown) {
  if (typeof businessId !== "string" || !businessId) return null;
  const b = await db.prepare("SELECT id, name, program FROM businesses WHERE id = ? AND archived IS NULL").bind(businessId).first<{ id: string; name: string; program: string }>();
  return b ? { business: b.id, businessName: b.name, role: "owner" as const, branch: null as string | null, program: b.program } : null;
}

/**
 * Every saved card of the business gets the new content: Google Wallet passes through the background job
 * (a batch at a time), iPhones by a push that makes them fetch the pass again.
 */
async function refreshPasses(db: D1Database, businessId: string, origin: string, now: string) {
  await db
    .prepare(
      `INSERT INTO wallet_outbox(id, business, customer, kind, not_before, created, origin)
       SELECT 'sync:' || id, business, id, 'sync', ?1, ?1, ?2 FROM customers WHERE business = ?3 AND google_wallet IS NOT NULL AND archived IS NULL
       ON CONFLICT(id) DO UPDATE SET done = NULL, result = NULL, attempts = 0, not_before = excluded.not_before, origin = excluded.origin`,
    )
    .bind(now, origin, businessId)
    .run();
  pushAppleBusiness(db, businessId);
}

async function newCardSecret() {
  const secret = randomToken(24);
  return { secret, hash: await sha256(secret) };
}

// ---------- GET: everything the current screen needs, filtered by role ----------
export async function GET(request: Request) {
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("signin", 401, "Sign in required");

  const url = new URL(request.url);
  const memberships = await getMemberships(db, user.id);
  const wanted = url.searchParams.get("business");
  // A platform admin can open any business (from the control center) to manage its card, settings and team.
  const admin = isPlatformAdmin(user, env);
  // An admin who is also on a business's team (say, as staff after handing it over) still manages it in full.
  const managed = admin && wanted && !memberships.some((m) => m.business === wanted && m.role === "owner") ? await adminMembership(db, wanted) : null;
  if (managed) {
    const own = memberships.findIndex((m) => m.business === wanted);
    if (own >= 0) memberships.splice(own, 1);
    memberships.push(managed);
  }
  // Perkly Travel (/travel) has its own screens: a travel agency never opens in the dashboards here.
  if (memberships.some((m) => m.business === wanted && m.program === "travel") || (memberships.length > 0 && memberships.every((m) => m.program === "travel"))) {
    return json({ redirect: `/travel${wanted ? `?business=${encodeURIComponent(wanted)}` : ""}` });
  }
  for (let i = memberships.length - 1; i >= 0; i--) if (memberships[i].program === "travel") memberships.splice(i, 1);
  // Evently (/evently): events and tickets have their own screens; an organizer never opens in the dashboards here.
  if (memberships.some((m) => m.business === wanted && m.program === "evently") || (memberships.length > 0 && memberships.every((m) => m.program === "evently"))) {
    return json({ redirect: `/evently${wanted ? `?business=${encodeURIComponent(wanted)}` : ""}` });
  }
  for (let i = memberships.length - 1; i >= 0; i--) if (memberships[i].program === "evently") memberships.splice(i, 1);
  // Perkly Workshops (/workshops) too, unless Perkly opens it from the control center (to design its card).
  const designing = url.searchParams.get("from") === "admin" && isPlatformAdmin(user, env);
  if (!designing && (memberships.some((m) => m.business === wanted && m.program === "workshops") || (memberships.length > 0 && memberships.every((m) => m.program === "workshops")))) {
    return json({ redirect: `/workshops${wanted ? `?business=${encodeURIComponent(wanted)}` : ""}` });
  }
  // My Library (/library) shows only libraries; the main dashboard shows the rest (a library there opens in My Library).
  const libraryMode = url.searchParams.get("mode") === "library";
  // A library asked for (or only libraries here) on the main dashboard: it opens in My Library.
  if (!libraryMode && (memberships.some((m) => m.business === wanted && m.program === "library") || (memberships.length > 0 && memberships.every((m) => m.program === "library")))) {
    return json({ redirect: `/library${wanted ? `?business=${encodeURIComponent(wanted)}` : ""}` });
  }
  for (let i = memberships.length - 1; i >= 0; i--) if ((memberships[i].program === "library") !== libraryMode) memberships.splice(i, 1);
  const membership = memberships.find((m) => m.business === wanted) ?? memberships[0];
  // The admin control center is not linked from the site, so nothing here says who is an admin.
  const me = { name: user.name, email: user.email };
  const settingsNow = await getSettings(db);
  const system = {
    maintenance: settingsNow.maintenance, maintenanceMessage: settingsNow.maintenanceMessage,
    announcement: settingsNow.announcement, signupsOpen: settingsNow.signupsOpen,
  };
  if (!membership) return json({ me, memberships, business: null, role: null, system });

  const business = await loadBusiness(db, membership.business);
  const role = membership.role;
  // A light check the open dashboard makes every 30 seconds: who joined since the last check.
  // Without a valid time it only returns the server's time, to start counting from now.
  const joinedSince = url.searchParams.get("joinedSince");
  if (joinedSince !== null) {
    const checked = new Date().toISOString();
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(joinedSince)) return json({ joined: [], next: checked });
    const rows = await db
      .prepare("SELECT id, name, created FROM customers WHERE business = ? AND archived IS NULL AND created > ? ORDER BY created LIMIT 20")
      .bind(business!.id, joinedSince)
      .all<{ id: string; name: string; created: string }>();
    const joined = rows.results;
    return json({ joined: joined.map((c) => ({ id: c.id, name: c.name })), next: joined.length ? joined[joined.length - 1].created : checked });
  }
  const branches = await activeBranches(db, business!.id);
  // Whether stamping and new customers are allowed now (subscription, admin suspension or free access).
  const access = await businessAccess(db, business!.id);
  // Birthdays today and in the next 6 days (Israel time). Names only, for owner and staff.
  // Only when the business has birthdays turned on.
  const upcoming = upcomingKeys(new Date());
  const keys = [...upcoming.keys()];
  const bdays = business!.birthdays
    ? await db
        .prepare(`SELECT id, name, birthday, bday_at FROM customers WHERE business = ? AND archived IS NULL AND birthday IN (${keys.map(() => "?").join(",")})`)
        .bind(business!.id, ...keys)
        .all<{ id: string; name: string; birthday: string; bday_at: string | null }>()
    : { results: [] as { id: string; name: string; birthday: string; bday_at: string | null }[] };
  // Greeted: got the greeting in the last few days (this birthday).
  const recent = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const birthdays = bdays.results
    .map((c) => ({ id: c.id, name: c.name, date: formatBirthday(c.birthday), inDays: upcoming.get(c.birthday) ?? 0, greeted: !!c.bday_at && c.bday_at > recent }))
    .sort((a, b) => a.inDays - b.inDays);
  // No QR or join link until the business may accept customers (paid, free access, or not suspended).
  if (!access.ok) business!.join_code = null;
  // Setup period: free access from Perkly (or the sign-up trial) while the card is prepared, and no subscription yet.
  // The owner sees until when, and a button to start the subscription. Not for free access with no end date.
  const comp = await db
    .prepare("SELECT b.comp_until, s.status FROM businesses b LEFT JOIN subscriptions s ON s.business = b.id WHERE b.id = ?")
    .bind(business!.id)
    .first<{ comp_until: string | null; status: string | null }>();
  const setup =
    comp?.comp_until && comp.comp_until > new Date().toISOString() && !comp.comp_until.startsWith("9999") && !["active", "trialing"].includes(comp.status ?? "")
      ? { until: comp.comp_until }
      : null;
  const design = await liveDesign(db, business!);
  // Birthday greetings: none, automatic, or sent by the staff from today's list.
  const greet = !business!.birthdays || !design.walletBirthday ? "off" : design.birthdayApprove ? "approve" : "auto";
  // A greeting sent by hand from a customer's row, any day (once a year): whenever greetings are on in the design.
  const greetAny = design.walletBirthday;
  const base = { me, memberships, role, manage: admin, ownsBusiness: membership !== managed, business, branches, myBranch: membership.branch, design, access, setup, birthdays, greet, greetAny, system, googleWallet: walletConfig(env) !== null };

  if (role === "staff") {
    const mine = await db
      .prepare(
        `SELECT e.kind, e.delta, e.amount, e.created, c.name AS customer, br.name AS branch_name FROM events e
         JOIN customers c ON c.id = e.customer LEFT JOIN branches br ON br.id = e.branch
         WHERE e.business = ? AND e.actor = ? ORDER BY e.created DESC LIMIT 10`,
      )
      .bind(business!.id, user.id)
      .all();
    return json({ ...base, myRecent: mine.results });
  }

  // Owner view
  const daysParam = url.searchParams.get("days");
  const days = daysParam === "all" ? null : [7, 30, 90].includes(Number(daysParam)) ? Number(daysParam) : 30;
  const since = days ? new Date(Date.now() - days * 86_400_000).toISOString() : "0000";
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  // Optional branch filter for activity and stamp/redemption counts ("" = all branches).
  const branchParam = url.searchParams.get("branch") || "";
  const branchFilter = branches.some((b) => b.id === branchParam) ? branchParam : "";

  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  // Summary: the last day, week and month, each against the same length before it
  // (whole business, not the range or branch filter).
  const periodSummary = (days: number) => {
    const mid = new Date(Date.now() - days * 86_400_000).toISOString();
    const start = new Date(Date.now() - 2 * days * 86_400_000).toISOString();
    return db.prepare(
      // Returning: customers who came in the period and had joined before it, or had visited before (lib/server/returning).
      `SELECT
         COALESCE(SUM(CASE WHEN e.kind = 'stamp' AND e.created >= ?2 THEN e.delta ELSE 0 END), 0) AS stamps_now,
         COALESCE(SUM(CASE WHEN e.kind = 'stamp' AND e.created < ?2 THEN e.delta ELSE 0 END), 0) AS stamps_prev,
         COALESCE(SUM(e.kind = 'redeem' AND e.created >= ?2), 0) AS redeemed_now,
         COALESCE(SUM(e.kind = 'redeem' AND e.created < ?2), 0) AS redeemed_prev,
         COUNT(DISTINCT CASE WHEN e.created >= ?2 THEN e.customer END) AS visitors_now,
         COUNT(DISTINCT CASE WHEN e.created < ?2 THEN e.customer END) AS visitors_prev,
         COUNT(DISTINCT CASE WHEN e.created >= ?2 AND ${cameBackSql("?2")} THEN e.customer END) AS returning_now,
         COUNT(DISTINCT CASE WHEN e.created < ?2 AND ${cameBackSql("?3")} THEN e.customer END) AS returning_prev,
         (SELECT COUNT(*) FROM customers WHERE business = ?1 AND created >= ?2) AS joined_now,
         (SELECT COUNT(*) FROM customers WHERE business = ?1 AND created >= ?3 AND created < ?2) AS joined_prev,
         -- Balance card: purchases, their total, the credit given and the balance used (minor units).
         COALESCE(SUM(e.kind = 'earn' AND e.created >= ?2), 0) AS purchases_now,
         COALESCE(SUM(e.kind = 'earn' AND e.created < ?2), 0) AS purchases_prev,
         COALESCE(SUM(CASE WHEN e.kind IN ('earn', 'stamp') AND e.created >= ?2 THEN e.amount ELSE 0 END), 0) AS sales_now,
         COALESCE(SUM(CASE WHEN e.kind IN ('earn', 'stamp') AND e.created < ?2 THEN e.amount ELSE 0 END), 0) AS sales_prev,
         -- The "average" card: the value of the free purchases given.
         COALESCE(SUM(CASE WHEN e.kind = 'redeem' AND e.created >= ?2 THEN e.amount ELSE 0 END), 0) AS given_now,
         COALESCE(SUM(CASE WHEN e.kind = 'redeem' AND e.created < ?2 THEN e.amount ELSE 0 END), 0) AS given_prev,
         COALESCE(SUM(CASE WHEN e.kind = 'earn' AND e.created >= ?2 THEN e.delta ELSE 0 END), 0) AS credit_now,
         COALESCE(SUM(CASE WHEN e.kind = 'earn' AND e.created < ?2 THEN e.delta ELSE 0 END), 0) AS credit_prev,
         COALESCE(SUM(CASE WHEN e.kind = 'spend' AND e.created >= ?2 THEN e.amount ELSE 0 END), 0) AS used_now,
         COALESCE(SUM(CASE WHEN e.kind = 'spend' AND e.created < ?2 THEN e.amount ELSE 0 END), 0) AS used_prev
       FROM events e JOIN customers c ON c.id = e.customer
       WHERE e.business = ?1 AND e.created >= ?3 AND e.kind IN ('stamp', 'redeem', 'earn', 'spend', 'visit')`,
    ).bind(business!.id, mid, start);
  };
  // Stamps and rewards per staff member and per branch, for the last day, week and month (the reports).
  const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const breakdown = (by: "actor" | "branch") =>
    db.prepare(
      `SELECT e.${by} AS id, ${by === "actor" ? "COALESCE(u.name, pk.label)" : "br.name"} AS name,
         COALESCE(SUM(CASE WHEN e.kind = 'stamp' AND e.created >= ?2 THEN e.delta ELSE 0 END), 0) AS stamps_day,
         COALESCE(SUM(e.kind = 'redeem' AND e.created >= ?2), 0) AS redeemed_day,
         COALESCE(SUM(CASE WHEN e.kind = 'stamp' AND e.created >= ?3 THEN e.delta ELSE 0 END), 0) AS stamps_week,
         COALESCE(SUM(e.kind = 'redeem' AND e.created >= ?3), 0) AS redeemed_week,
         COALESCE(SUM(CASE WHEN e.kind = 'stamp' THEN e.delta ELSE 0 END), 0) AS stamps_month,
         COALESCE(SUM(e.kind = 'redeem'), 0) AS redeemed_month,
         COALESCE(SUM(e.kind = 'earn' AND e.created >= ?2), 0) AS purchases_day,
         COALESCE(SUM(CASE WHEN e.kind = 'earn' AND e.created >= ?2 THEN e.amount ELSE 0 END), 0) AS sales_day,
         COALESCE(SUM(e.kind = 'earn' AND e.created >= ?3), 0) AS purchases_week,
         COALESCE(SUM(CASE WHEN e.kind = 'earn' AND e.created >= ?3 THEN e.amount ELSE 0 END), 0) AS sales_week,
         COALESCE(SUM(e.kind = 'earn'), 0) AS purchases_month,
         COALESCE(SUM(CASE WHEN e.kind = 'earn' THEN e.amount ELSE 0 END), 0) AS sales_month
       FROM events e ${by === "actor" ? "LEFT JOIN users u ON u.id = e.actor LEFT JOIN pos_keys pk ON 'pos:' || pk.id = e.actor" : "LEFT JOIN branches br ON br.id = e.branch"}
       WHERE e.business = ?1 AND e.created >= ?4 AND e.kind IN ('stamp', 'redeem', 'earn', 'spend', 'visit')
       GROUP BY e.${by} ORDER BY stamps_month DESC, purchases_month DESC LIMIT 50`,
    ).bind(business!.id, ago(1), ago(7), ago(30));
  const [customers, events, stats, team, invites, busyCustomers, busyStaff, perBranch, staffFixes, sumDay, sumWeek, sumMonth, byStaff, byBranch] = await db.batch([
    db.prepare(
      `SELECT c.id, c.name, c.phone, c.stamps, c.target, c.balance, c.appt_at, c.appt_service, c.appt_min, c.pass_left, c.pass_until, c.due_date, c.due_label, c.coupon_used, c.created, c.source, c.consent_marketing, c.birthday, c.card_hash IS NOT NULL AS has_link,
         (SELECT COUNT(*) FROM rewards r WHERE r.customer = c.id AND r.redeemed IS NULL AND (r.expires IS NULL OR r.expires > ?2))
           + (CASE WHEN ?3 = 'block' AND c.stamps >= c.target THEN 1 ELSE 0 END) AS rewards,
         -- Last visit: the latest stamp or reward use, read per customer through events(customer, created).
         -- (Three times faster than grouping all of a big business's events.)
         (SELECT MAX(e.created) FROM events e WHERE e.customer = c.id AND e.kind IN ('stamp', 'redeem', 'earn', 'spend', 'visit')) AS last_visit
       FROM customers c
       WHERE c.business = ?1 AND c.archived IS NULL ORDER BY c.created DESC LIMIT 5000`,
    ).bind(business!.id, new Date().toISOString(), business!.reward_mode),
    db.prepare(
      `SELECT e.id, e.kind, e.delta, e.amount, e.balance_after, e.created, e.actor_role, e.stamps_after, e.note, c.name AS customer, COALESCE(u.name, pk.label) AS actor_name, br.name AS branch_name,
         (SELECT COUNT(*) FROM rewards r WHERE r.earned_event = e.id) AS rewards_earned
       FROM events e JOIN customers c ON c.id = e.customer LEFT JOIN users u ON u.id = e.actor LEFT JOIN pos_keys pk ON 'pos:' || pk.id = e.actor LEFT JOIN branches br ON br.id = e.branch
       WHERE e.business = ?1 AND (?2 = '' OR e.branch = ?2) ORDER BY e.created DESC LIMIT 50`,
    ).bind(business!.id, branchFilter),
    db.prepare(
      `SELECT
         (SELECT COUNT(*) FROM customers WHERE business = ?1 AND archived IS NULL) AS customers,
         (SELECT COUNT(*) FROM customers WHERE business = ?1 AND archived IS NULL AND created >= ?2) AS new_customers,
         (SELECT COUNT(*) FROM rewards WHERE business = ?1 AND redeemed IS NULL AND (expires IS NULL OR expires > ?4))
           + (CASE WHEN ?5 = 'block' THEN (SELECT COUNT(*) FROM customers WHERE business = ?1 AND stamps >= target) ELSE 0 END) AS rewards_ready,
         (SELECT COALESCE(SUM(delta), 0) FROM events WHERE business = ?1 AND kind = 'stamp' AND created >= ?2 AND (?3 = '' OR branch = ?3)) AS stamps,
         (SELECT COUNT(*) FROM events WHERE business = ?1 AND kind = 'redeem' AND created >= ?2 AND (?3 = '' OR branch = ?3)) AS redemptions,
         (SELECT COALESCE(SUM(balance), 0) FROM customers WHERE business = ?1 AND archived IS NULL) AS open_balance`,
    ).bind(business!.id, since, branchFilter, new Date().toISOString(), business!.reward_mode),
    db.prepare(
      `SELECT u.id, u.name, u.email, m.role, m.created, m.revoked, m.branch,
         (SELECT COUNT(*) FROM customers c WHERE c.business = m.business AND c.referred_by = m.user AND c.archived IS NULL) AS brought
       FROM memberships m JOIN users u ON u.id = m.user
       WHERE m.business = ? ORDER BY m.role, m.created`,
    ).bind(business!.id),
    db.prepare(
      `SELECT id, label, role, created, expires, branch, max_uses, uses FROM invites
       WHERE business = ? AND used IS NULL AND revoked IS NULL AND expires > ? ORDER BY created DESC`,
    ).bind(business!.id, new Date().toISOString()),
    db.prepare(
      // Stamps given to one customer in the last hour (one action can give several, so the sum counts).
      `SELECT c.name, SUM(e.delta) AS n FROM events e JOIN customers c ON c.id = e.customer
       WHERE e.business = ? AND e.kind = 'stamp' AND e.created >= ? GROUP BY e.customer HAVING n >= 4`,
    ).bind(business!.id, hourAgo),
    db.prepare(
      `SELECT u.name, COUNT(*) AS n FROM events e JOIN users u ON u.id = e.actor
       WHERE e.business = ? AND e.created >= ? GROUP BY e.actor HAVING n >= 40`,
    ).bind(business!.id, hourAgo),
    db.prepare(
      `SELECT e.branch, br.name AS branch_name,
         SUM(CASE WHEN e.kind = 'stamp' THEN e.delta ELSE 0 END) AS stamps, SUM(e.kind = 'redeem') AS redemptions
       FROM events e LEFT JOIN branches br ON br.id = e.branch
       WHERE e.business = ? AND e.created >= ? GROUP BY e.branch ORDER BY stamps DESC`,
    ).bind(business!.id, since),
    db.prepare(
      `SELECT u.name, COUNT(*) AS n FROM events e JOIN users u ON u.id = e.actor
       WHERE e.business = ? AND e.kind = 'adjust' AND e.actor_role = 'staff' AND e.created >= ? GROUP BY e.actor`,
    ).bind(business!.id, dayAgo),
    periodSummary(1),
    periodSummary(7),
    periodSummary(30),
    breakdown("actor"),
    breakdown("branch"),
  ]);

  // Card editor data (Perkly only): draft, live version and uploaded images.
  const canDesign = admin || !!business!.owner_designs;
  const published = canDesign ? await publishedDesign(db, business!.id) : null;
  let editor = null;
  if (canDesign) {
    const draftRow = await db.prepare("SELECT design_draft FROM businesses WHERE id = ?").bind(business!.id).first<{ design_draft: string | null }>();
    const draft = (draftRow?.design_draft && sanitizeDesign(JSON.parse(draftRow.design_draft), arabicProgram(business!.program))) || published?.design || defaultDesign(business!);
    const images = await db.prepare("SELECT id, kind, width, height FROM assets WHERE business = ? AND kind NOT IN ('banner', 'apple_banner', 'wallet_logo') ORDER BY created DESC LIMIT 60").bind(business!.id).all();
    editor = {
      draft,
      publishedVersion: published?.version ?? 0,
      publishedAt: published?.published ?? null,
      hasUnpublished: !!draftRow?.design_draft && draftRow.design_draft !== JSON.stringify(published?.design ?? null),
      images: images.results,
    };
  }

  return json({
    ...base,
    canDesign,
    editor,
    range: days ?? "all",
    branchFilter,
    perBranch: perBranch.results,
    customers: (customers.results as { phone: string; has_link: unknown }[]).map((c) => ({ ...c, phone: formatPhone(c.phone), has_link: !!c.has_link })),
    events: events.results,
    stats: stats.results[0],
    summary: { day: sumDay.results[0], week: sumWeek.results[0], month: sumMonth.results[0] },
    breakdown: { staff: byStaff.results, branches: byBranch.results },
    team: team.results,
    invites: invites.results,
    alerts: [
      ...(busyCustomers.results as { name: string; n: number }[]).map((r) => ({ type: "customer", name: r.name, count: r.n })),
      ...(busyStaff.results as { name: string; n: number }[]).map((r) => ({ type: "staff", name: r.name, count: r.n })),
      ...(staffFixes.results as { name: string; n: number }[]).map((r) => ({ type: "staffFix", name: r.name, count: r.n })),
    ],
  });
}

// ---------- POST: actions ----------
export async function POST(request: Request) {
  const p = await readJson(request);
  if (!sameOrigin(request)) return fail("bad_origin", 403, "Invalid origin");
  const db = getD1();
  const user = await getUser(db, request.headers.get("cookie"));
  if (!user) return fail("signin", 401, "Sign in required");
  if (!p) return fail("bad_request", 400, "Invalid request");
  const origin = new URL(request.url).origin;
  const now = new Date().toISOString();
  const sys = await getSettings(db);
  // Maintenance: nothing changes, except for platform admins (so they can test).
  if (sys.maintenance && !isPlatformAdmin(user, env)) return fail("maintenance", 503, "Maintenance");

  // Creating a business is the only action that does not need an existing membership.
  if (p.action === "create_business") {
    if (!sys.signupsOpen && !isPlatformAdmin(user, env)) return fail("signups_closed", 403, "New businesses are closed");
    // Perkly can build a business for a client from the control center: it starts owned by the admin, with a free
    // setup period, the market and card language picked by hand. The owner takes it over with an owner link later.
    const forClient = p.forClient === true && isPlatformAdmin(user, env);
    if (!(await allow(db, `create-business:${user.id}`, forClient ? 100 : 10, 86_400))) return fail("rate_limited", 429);
    const name = str(p.name, 80);
    const reward = str(p.reward, 160);
    const asAverage = forClient && p.program === "average" ? "average" : undefined;
    if (!name || !reward || !validTarget(p.target, asAverage) || typeof p.color !== "string" || !COLOR.test(p.color)) {
      return fail("bad_details", 400, "Invalid business details");
    }
    // New businesses collect rewards by default (customers keep earning while a reward waits).
    const mode = p.rewardMode === "block" ? "block" : "bank";
    const id = crypto.randomUUID();
    // The free trial is for an owner's first business only (a second business would otherwise reset it).
    const earlier = await db.prepare("SELECT COUNT(*) AS n FROM businesses WHERE owner = ?").bind(user.id).first<{ n: number }>();
    const setupDays = Number.isInteger(p.setupDays) && (p.setupDays as number) >= 0 && (p.setupDays as number) <= 90 ? (p.setupDays as number) : 30;
    // An owner's first business works with everything (own design, logo and pictures, any number of customers)
    // for at least START_DAYS before a subscription is needed; the admin setting can make it longer.
    const trialDays = forClient ? setupDays : earlier?.n ? 0 : Math.max(sys.trialDays, START_DAYS);
    const region = regionFrom(request.headers);
    const currency = forClient ? (p.market === "intl" ? "USD" : "ILS") : region.currency;
    // The kind of card: stamps (default) or a balance card with a percentage back (Perkly picks it for a client).
    // Perkly picks any card type for a client; an owner signing up picks one of the types that work without a call.
    // Perkly Clinic and Perkly Vet (Perkly builds them for a client): Clinic is the appointments card, Vet the
    // periodic-treatment card with the pet file; both with online booking.
    const suite = forClient && isSuite(p.suite) ? p.suite : null;
    if (suite) p.program = suite === "vet" ? "service" : "appointments";
    const program: Program = forClient && (p.program === "cashback" || p.program === "average" || p.program === "appointments" || p.program === "library" || p.program === "travel" || p.program === "evently" || isSimple(p.program))
      ? p.program as Program
      : !forClient && isSelfProgram(p.program) ? p.program : "stamps";
    // The card's language: Hebrew, Arabic or English in Israel (an Arabic sign-up gets an Arabic card); English abroad.
    const cardLang = forClient || region.israel ? (p.lang === "en" ? "en" : p.lang === "ar" ? "ar" : "he") : "en";
    const avgCap = program === "average" && Number.isInteger(p.avgCap) && (p.avgCap as number) >= 0 && (p.avgCap as number) <= AMOUNT_MAX ? (p.avgCap as number) : 0;
    const bp = program === "cashback" && Number.isInteger(p.cashbackBp) && (p.cashbackBp as number) >= BP_MIN && (p.cashbackBp as number) <= BP_MAX ? (p.cashbackBp as number) : 200;
    const minUse = program === "cashback" && Number.isInteger(p.cashbackMin) && (p.cashbackMin as number) >= 0 && (p.cashbackMin as number) <= AMOUNT_MAX ? (p.cashbackMin as number) : 0;
    await db.batch([
      // The currency follows where the owner signs up: shekels in Israel, dollars abroad.
      // Owners design their own card (owner_designs = 1); Perkly can switch that off per business.
      db.prepare("INSERT INTO businesses(id, owner, name, reward, target, color, created, join_code, reward_mode, currency, program, cashback_bp, cashback_min, avg_cap, owner_designs) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)")
        .bind(id, user.id, name, reward, p.target, p.color, now, randomCode(10), program === "average" || program === "appointments" || program === "library" || program === "travel" || program === "evently" || isSimple(program) ? "bank" : mode, currency, program, bp, minUse, avgCap),
      // The starting card: the example look for the business type, in the sign-up language (English abroad).
      // After this the owner (and Perkly) edit it in the design screen.
      db.prepare("INSERT INTO card_designs(id, business, version, data, published, published_by) VALUES(?, ?, 1, ?, ?, ?)")
        .bind(crypto.randomUUID(), id, JSON.stringify(isKind(p.kind) ? startDesign(p.kind, name, reward, cardLang, { palette: isKind(p.palette) ? p.palette : undefined, icon: (STAMP_ICONS as readonly string[]).includes(p.icon as string) ? p.icon as PresetIcon : undefined }) : defaultDesign({ name, reward, color: p.color }, cardLang)), now, user.id),
      db.prepare("INSERT INTO memberships(id, business, user, role, created) VALUES(?, ?, ?, 'owner', ?)")
        .bind(crypto.randomUUID(), id, user.id, now),
      // Every business starts with its first branch: a name (the business name when none is given) and an address.
      db.prepare("INSERT INTO branches(id, business, name, address, created) VALUES(?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), id, str(p.branchName, 60) || name, str(p.branchAddress, 160) || null, now),
      // Opened from sign-up: its lead (the contact details given first) now points at the business.
      ...(!forClient && typeof p.lead === "string" && /^[A-Za-z0-9-]{8,64}$/.test(p.lead)
        ? [db.prepare("UPDATE leads SET business_id = ?, stage = 'business', program = ?, updated = ? WHERE id = ? AND source IN ('start', 'sms') AND business_id IS NULL").bind(id, program, now, p.lead)]
        : []),
      // With "require subscription": a free trial, then a subscription is needed (status 'none' is not entitled).
      ...(sys.requireSubscription
        ? [
            db.prepare("INSERT OR IGNORE INTO subscriptions(business, status, updated) VALUES(?, 'none', ?)").bind(id, now),
            db.prepare("UPDATE businesses SET comp_until = ? WHERE id = ?")
              .bind(trialDays > 0 ? new Date(Date.now() + trialDays * 86_400_000).toISOString() : null, id),
          ]
        : []),
      // The start period (a business Perkly builds: its setup period) applies whether or not subscriptions are required.
      ...(!sys.requireSubscription && trialDays > 0
        ? [db.prepare("UPDATE businesses SET comp_until = ? WHERE id = ?").bind(new Date(Date.now() + trialDays * 86_400_000).toISOString(), id)]
        : []),
      // Perkly Clinic: online booking on. Perkly Vet: also the pet file and the reminders after a missed date.
      ...(suite
        ? [db.prepare("UPDATE businesses SET suite = ?, booking_on = 1, vet_on = ?, recall_on = ? WHERE id = ?").bind(suite, suite === "vet" ? 1 : 0, suite === "vet" ? 1 : 0, id)]
        : []),
    ]);
    if (suite) await ensureBookingSetup(db, { id, name });
    return json({ id });
  }

  for (const key of ["business", "customer", "user", "invite", "branch", "requestId"]) {
    if (p[key] !== undefined && p[key] !== null && typeof p[key] !== "string") return fail("bad_request", 400, "Invalid request");
  }

  // Every other action: the server checks the user's role in this business.
  // A platform admin (Perkly) manages every business with the owner's permissions and more.
  const admin = isPlatformAdmin(user, env);
  const own = await getMembership(db, user.id, p.business);
  // Never less than an owner for an admin, even when they are also on the team as staff.
  const membership = admin && own?.role !== "owner" ? ((await adminMembership(db, p.business)) ?? own) : own;
  if (!membership) return fail("not_found", 404, "Business not found");
  const role = membership.role;
  const business = (await loadBusiness(db, p.business as string))!;
  const ownerOnly = () => (role === "owner" ? null : fail("forbidden", 403, "Owner permission required"));
  // The card design, business settings, team, branches and the join code are managed by Perkly only.
  const adminOnly = () => (admin ? null : fail("admin_only", 403, "Managed by Perkly"));
  // The design, by Perkly, or by the owner when Perkly turned that on for this business.
  const designOnly = () => (admin || (role === "owner" && !!business.owner_designs) ? null : fail("admin_only", 403, "Managed by Perkly"));
  // Access rules. Redeeming a reward a customer already earned is always allowed.
  // - No subscription: free up to FREE_CUSTOMERS customers; beyond that no new stamps, adjustments or customers.
  // - Suspended by a platform admin: nothing changes except redeeming, looking up and removing customers.
  const action = String(p.action);
  const SUB_GATED = ["stamp", "adjust", "register_customer", "purchase", "adjust_balance", "gift", "ev_save", "ev_book"];
// Closed while a library's contract is frozen or over (returns and looking things up still work).
const LIB_GATED = ["lend", "renew", "register_customer", "book_save", "book_import", "hold_add", "family_add", "stock_start", "stock_seen"];
  const ALLOWED_WHILE_SUSPENDED = ["lookup", "redeem", "spend", "archive_customer"];
  if (action !== "redeem" && action !== "spend") {
    const access = await businessAccess(db, business.id);
    if (!access.ok && access.code === "business_suspended" && !ALLOWED_WHILE_SUSPENDED.includes(action)) {
      return fail(access.code, 402, "Business is suspended");
    }
    if (!access.ok && access.code === "subscription_required" && SUB_GATED.includes(action)) {
      return fail(access.code, 402, "Subscription is not active");
    }
    // A library whose contract ended or was frozen: books can still come back, but nothing new goes out.
    if (!access.ok && (access.code === "library_frozen" || access.code === "library_ended") && LIB_GATED.includes(action)) {
      return fail(access.code, 402, "The library's access is closed");
    }
    // Without a subscription: up to FREE_CUSTOMERS customers, then a subscription is needed for more.
    if (action === "register_customer" && freeLimitReached(access)) {
      return fail("free_limit", 402, "Free customer limit reached");
    }
  }

  // The entry card: family members on a card, and today's count at the gate (lib/server/entry.ts).
  if ((ENTRY_ACTIONS as readonly string[]).includes(action)) {
    if (business.program !== "entry") return fail("wrong_program", 409, "Only for the entry card");
    const branch = role === "staff" && membership.branch ? membership.branch : typeof p.branch === "string" && p.branch ? p.branch : null;
    return entryAction({ db, p, business, branch });
  }
  // The events card: events, bookings, payment and the door (lib/server/events-admin.ts).
  if ((EVENT_ACTIONS as readonly string[]).includes(action)) {
    if (business.program !== "events") return fail("wrong_program", 409, "Only for the events card");
    return eventsAction({ db, p, business, role });
  }

  switch (p.action) {
    case "update_business": {
      const denied = adminOnly(); if (denied) return denied;
      const name = str(p.name, 80);
      const reward = str(p.reward, 160);
      const nextProgram = p.program === "cashback" || p.program === "stamps" || p.program === "average" || p.program === "appointments" || p.program === "library" || isSimple(p.program) ? p.program as Program : business.program;
      if (!name || !reward || !validTarget(p.target, nextProgram) || typeof p.color !== "string" || !COLOR.test(p.color)) {
        return fail("bad_details", 400, "Invalid business details");
      }
      // A new target applies to new cards and to existing cards from their next round (after redemption).
      const staffAdjust = typeof p.staffAdjust === "boolean" ? (p.staffAdjust ? 1 : 0) : business.staff_adjust;
      const birthdaysOn = typeof p.birthdays === "boolean" ? (p.birthdays ? 1 : 0) : business.birthdays;
      const mode = p.rewardMode === "bank" || p.rewardMode === "block" ? p.rewardMode : business.reward_mode;
      const expiry = p.rewardExpiryDays === undefined ? business.reward_expiry_days : p.rewardExpiryDays;
      if (![0, 30, 60, 90, 180, 365].includes(expiry as number)) return fail("bad_details", 400, "Invalid expiry");
      // Social links are optional; when sent, the whole set is replaced (an empty field removes that link).
      let social = business.social;
      if (p.social !== undefined) {
        const checked = normalizeSocial(p.social);
        if (!checked.ok) return fail("bad_social", 400, checked.field);
        social = checked.value;
      }
      const socialJson = Object.keys(social).length ? JSON.stringify(social) : null;
      // The kind of card, the percentage back and the minimum balance to use it (the balance card).
      const program: Program = p.program === "cashback" || p.program === "stamps" || p.program === "average" || p.program === "appointments" || p.program === "library" || isSimple(p.program) ? p.program as Program : business.program;
      const avgCap = p.avgCap === undefined ? business.avg_cap : p.avgCap;
      if (!Number.isInteger(avgCap) || (avgCap as number) < 0 || (avgCap as number) > AMOUNT_MAX) return fail("bad_details", 400, "Invalid cap");
      const bp = p.cashbackBp === undefined ? business.cashback_bp : p.cashbackBp;
      if (!Number.isInteger(bp) || (bp as number) < BP_MIN || (bp as number) > BP_MAX) return fail("bad_details", 400, "Invalid percentage");
      const minUse = p.cashbackMin === undefined ? business.cashback_min : p.cashbackMin;
      if (!Number.isInteger(minUse) || (minUse as number) < 0 || (minUse as number) > AMOUNT_MAX) return fail("bad_details", 400, "Invalid minimum");
      const statements = [
        db.prepare("UPDATE businesses SET name = ?, reward = ?, target = ?, color = ?, staff_adjust = ?, reward_mode = ?, reward_expiry_days = ?, birthdays = ?, social = ?, program = ?, cashback_bp = ?, cashback_min = ?, avg_cap = ? WHERE id = ?")
          .bind(name, reward, p.target, p.color, staffAdjust, program === "average" || program === "appointments" || program === "library" || isSimple(program) ? "bank" : mode, expiry, birthdaysOn, socialJson, program, bp, minUse, avgCap, business.id),
      ];
      if (business.reward_mode === "block" && mode === "bank") {
        // Switching to collect mode: cards that are full now become a saved reward and start a new round.
        const expires = (expiry as number) > 0 ? new Date(Date.now() + (expiry as number) * 86_400_000).toISOString() : null;
        statements.push(
          db.prepare(
            `INSERT OR IGNORE INTO rewards(id, business, customer, earned, earned_event, expires)
             SELECT 'switch:' || id || ':' || ?, business, id, ?, 'mode-switch', ? FROM customers WHERE business = ? AND stamps >= target`,
          ).bind(now, now, expires, business.id),
          db.prepare("UPDATE customers SET stamps = stamps - target, target = ? WHERE business = ? AND stamps >= target").bind(p.target, business.id),
        );
      }
      // New links reach the cards already saved in wallets (the iPhone sees card_updated as a change).
      const linksChanged = JSON.stringify(business.social ?? {}) !== JSON.stringify(social);
      if (linksChanged) statements.push(db.prepare("UPDATE businesses SET card_updated = ? WHERE id = ?").bind(now, business.id));
      await db.batch(statements);
      if (linksChanged) await refreshPasses(db, business.id, origin, now);
      return json({ ok: true });
    }

    case "register_customer": {
      if (!(await allow(db, `register:${user.id}`, 60, 3600))) return fail("rate_limited", 429);
      // A library reader: first and last name and the full date of birth (all required).
      const reader = business.program === "library" ? readerDetails(p, israelDate(new Date())) : null;
      if (reader && "error" in reader) return fail("bad_details", 400, reader.error);
      const name = reader ? reader.name : str(p.name, 80);
      // A library family: a child reader on the parent's phone ("<phone>#2", "#3"...), with a card of their own.
      let parentId: string | null = null;
      let childPhone: string | null = null;
      if (reader && p.parent !== undefined) {
        const parent = typeof p.parent === "string"
          ? await db.prepare("SELECT id, phone FROM customers WHERE id = ? AND business = ? AND archived IS NULL AND parent IS NULL").bind(p.parent, business.id).first<{ id: string; phone: string }>()
          : null;
        if (!parent) return fail("not_found", 404, "Parent reader not found");
        const kids = await db.prepare("SELECT phone FROM customers WHERE business = ? AND phone LIKE ?").bind(business.id, parent.phone + "#%").all<{ phone: string }>();
        const used = new Set((kids.results ?? []).map((k) => Number(k.phone.split("#")[1])));
        let n = 2;
        while (used.has(n)) n++;
        if (n > 20) return fail("family_max", 409, "At most 20 readers on one phone");
        parentId = parent.id;
        childPhone = `${parent.phone}#${n}`;
      }
      const phone = childPhone ?? normalizePhone(p.phone);
      if (!name || !phone) return fail("bad_details", 400, "Invalid name or phone");
      // Ignored when the business has birthdays turned off. A reader's day and month come from the full date.
      const birthday = !business.birthdays ? null : reader ? reader.birthDate.slice(5) : parseBirthday(p.birthday);
      if (birthday === "invalid") return fail("bad_details", 400, "Invalid birthday");
      const id = crypto.randomUUID();
      const scan = randomToken(16);
      const card = await newCardSecret();
      const insert = db
        .prepare(
          `INSERT OR IGNORE INTO customers(id, business, name, phone, token, stamps, target, created, card_hash, scan_code, source, consent_marketing, birthday, referred_by)
           VALUES(?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 0, ?, ?)`,
        )
        .bind(id, business.id, name, phone, scan, business.target, now, card.hash, scan, role, birthday, user.id);
      const [, r] = await db.batch([
        releaseArchivedPhone(db, business.id, phone), insert,
        ...(reader ? [db.prepare("UPDATE customers SET last_name = ?, birth_date = ?, parent = ? WHERE id = ?").bind(reader.last, reader.birthDate, parentId, id)] : []),
      ]);
      if (!r.meta.changes) return fail("phone_exists", 409, "Phone already registered");
      return json({ id, cardUrl: `${origin}/c/${card.secret}` });
    }

    case "lookup": {
      if (!(await allow(db, `lookup:${user.id}`, 90, 60))) return fail("rate_limited", 429);
      if (typeof p.scan === "string") {
        const code = p.scan.replace(/^perkly:/, "").slice(0, 100);
        const c = await db.prepare("SELECT * FROM customers WHERE business = ? AND scan_code = ? AND archived IS NULL").bind(business.id, code).first<Customer>();
        if (!c) return fail("unknown_card", 404, "Card not found in this business");
        return json({ results: [{ ...(await cardState(db, c, business.reward_mode, business.program)), phone: role === "owner" ? formatPhone(c.phone) : maskPhone(c.phone) }] });
      }
      const q = typeof p.query === "string" ? p.query.trim().slice(0, 60) : "";
      const digits = q.replace(/\D/g, "");
      if (q.length < 2) return json({ results: [] });
      const phoneTail = digits.length >= 4 ? "%" + digits.replace(/^0/, "") + "%" : null;
      const rows = await db
        .prepare(
          `SELECT * FROM customers WHERE business = ? AND archived IS NULL AND (name LIKE ? ESCAPE '\\' ${phoneTail ? "OR phone LIKE ?" : ""})
           ORDER BY name LIMIT 8`,
        )
        .bind(business.id, "%" + q.replace(/[\\%_]/g, (m) => "\\" + m) + "%", ...(phoneTail ? [phoneTail] : []))
        .all<Customer>();
      return json({
        results: await Promise.all(rows.results.map(async (c) => ({ ...(await cardState(db, c, business.reward_mode, business.program)), phone: role === "owner" ? formatPhone(c.phone) : maskPhone(c.phone) }))),
      });
    }

    case "loan_titles": {
      // The library card: books lent lately, as quick picks when lending (owners and staff).
      if (business.program !== "library") return fail("wrong_program", 409, "Only for the library card");
      const books = await db
        .prepare(
          `SELECT b.id, b.number, b.title, b.author, b.isbn, b.copies,
             (SELECT COUNT(*) FROM loans l WHERE l.book = b.id AND l.returned IS NULL) AS outN,
             (SELECT COUNT(*) FROM holds h WHERE h.book = b.id AND h.ready IS NOT NULL AND h.done IS NULL AND h.canceled IS NULL) AS heldN
           FROM books b WHERE b.business = ? AND b.archived IS NULL ORDER BY b.number COLLATE NOCASE LIMIT 20000`,
        )
        .bind(business.id)
        .all<{ id: string; number: string; title: string; author: string | null; isbn: string | null; copies: number; outN: number; heldN: number }>();
      return json({ titles: await recentTitles(db, business.id), books: books.results });
    }
    case "loan_list": {
      // The library card: every book out now, nearest return date first (late ones on top). Staff see a masked phone.
      if (business.program !== "library") return fail("wrong_program", 409, "Only for the library card");
      const rows = await db
        .prepare(
          `SELECT l.id, l.title, l.book_no AS number, l.due, l.extensions, l.created, c.id AS customer, c.name, c.phone FROM loans l JOIN customers c ON c.id = l.customer
           WHERE l.business = ? AND l.returned IS NULL AND c.archived IS NULL ORDER BY l.due, l.created LIMIT 3000`,
        )
        .bind(business.id)
        .all<{ id: string; title: string; number: string | null; due: string; extensions: number; created: string; customer: string; name: string; phone: string }>();
      return json({ loans: rows.results.map((l) => ({ ...l, phone: role === "owner" ? formatPhone(l.phone) : maskPhone(l.phone) })) });
    }
    case "set_program": {
      // The six simpler cards' settings (the owner's choice): pass size and days, club discount, service interval,
      // the coupon's last day. Each field only for its own kind of card.
      const denied = ownerOnly(); if (denied) return denied;
      const int = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
      const prog = business.program;
      if (prog === "pass") {
        if (!int(p.passSize, 1, PASS_SIZE_MAX) || !int(p.passDays, 0, PASS_DAYS_MAX)) return fail("bad_details", 400, `Entries 1-${PASS_SIZE_MAX}, days 0-${PASS_DAYS_MAX}`);
        await db.prepare("UPDATE businesses SET pass_size = ?, pass_days = ? WHERE id = ?").bind(p.passSize, p.passDays, business.id).run();
      } else if (prog === "club") {
        if (!int(p.clubPct, 1, CLUB_PCT_MAX)) return fail("bad_details", 400, `Discount 1-${CLUB_PCT_MAX}%`);
        await db.prepare("UPDATE businesses SET club_pct = ?, card_updated = ? WHERE id = ?").bind(p.clubPct, new Date().toISOString(), business.id).run();
        // The discount is on every card: the passes already saved show the new one.
        await refreshPasses(db, business.id, origin, new Date().toISOString());
      } else if (prog === "service") {
        if (!int(p.serviceMonths, 1, SERVICE_MONTHS_MAX)) return fail("bad_details", 400, `1-${SERVICE_MONTHS_MAX} months`);
        await db.prepare("UPDATE businesses SET service_months = ? WHERE id = ?").bind(p.serviceMonths, business.id).run();
      } else if (prog === "entry") {
        // Prepaid entries (size and days, as on the pass card) and the "came in already" warning.
        if (!int(p.passSize, 1, PASS_SIZE_MAX) || !int(p.passDays, 0, PASS_DAYS_MAX) || !int(p.entryRepass, 0, REPASS_MAX)) return fail("bad_details", 400, `Entries 1-${PASS_SIZE_MAX}, days 0-${PASS_DAYS_MAX}, minutes 0-${REPASS_MAX}`);
        await db.prepare("UPDATE businesses SET pass_size = ?, pass_days = ?, entry_repass = ? WHERE id = ?").bind(p.passSize, p.passDays, p.entryRepass, business.id).run();
      } else if (prog === "coupon") {
        const until = p.couponUntil === null || p.couponUntil === "" ? null : p.couponUntil;
        if (until !== null && !validDate(until)) return fail("bad_details", 400, "Invalid date");
        await db.prepare("UPDATE businesses SET coupon_until = ?, card_updated = ? WHERE id = ?").bind(until, new Date().toISOString(), business.id).run();
        await refreshPasses(db, business.id, origin, new Date().toISOString());
      } else {
        return fail("wrong_program", 409, "No settings for this card");
      }
      return json({ ok: true });
    }
    case "book_list":
    case "book_save":
    case "book_delete":
    case "book_import":
    case "reader_list":
    case "reader_card":
    case "reader_save":
    case "reader_history":
    case "book_find":
    case "book_history":
    case "hold_add":
    case "hold_cancel":
    case "hold_list":
    case "lib_report":
    case "lib_rules":
    case "stock_list":
    case "stock_start":
    case "stock_seen":
    case "stock_status":
    case "stock_finish":
      if (business.program !== "library") return fail("wrong_program", 409, "Only for the library card");
      return libraryAction({ db, p, business, role, origin, actor: user.id });
    case "set_loans": {
      // The library card: loan length, one extension, extensions a reader may do from the card (the owner's choice).
      const denied = ownerOnly(); if (denied) return denied;
      if (business.program !== "library") return fail("wrong_program", 409, "Only for the library card");
      const int = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
      if (!int(p.days, 1, LOAN_DAYS_MAX)) return fail("bad_details", 400, `Loan length: 1-${LOAN_DAYS_MAX} days`);
      if (!int(p.extDays, 1, LOAN_EXT_DAYS_MAX)) return fail("bad_details", 400, `One extension: 1-${LOAN_EXT_DAYS_MAX} days`);
      if (!int(p.maxExt, 0, LOAN_MAX_EXT_MAX)) return fail("bad_details", 400, `Extensions: 0-${LOAN_MAX_EXT_MAX}`);
      // The reminders (optional in the request): which go out, how early, at what hour.
      const remind = p.remind === undefined ? undefined : validRemind(p.remind);
      if (remind === null) return fail("bad_details", 400, "Invalid reminder settings");
      await db.prepare("UPDATE businesses SET loan_days = ?, loan_ext_days = ?, loan_max_ext = ?, loan_remind = COALESCE(?, loan_remind) WHERE id = ?")
        .bind(p.days, p.extDays, p.maxExt, remind ? JSON.stringify(remind) : null, business.id).run();
      // Books already out: reminders whose new time has passed are marked, so a change never sends one late.
      if (remind) await markPassedReminders(db, business.id, remind, new Date());
      return json({ ok: true });
    }
    case "appt_list": {
      // The calendar: every customer's next appointment (owners and staff). Staff see a masked phone.
      if (business.program !== "appointments") return fail("wrong_program", 409, "Only for the appointments card");
      const rows = await db
        .prepare("SELECT id, name, phone, appt_at, appt_service, appt_min FROM customers WHERE business = ? AND archived IS NULL AND appt_at IS NOT NULL AND appt_at > ? ORDER BY appt_at LIMIT 3000")
        .bind(business.id, new Date(Date.now() - 62 * 86_400_000).toISOString())
        .all<{ id: string; name: string; phone: string; appt_at: string; appt_service: string | null; appt_min: number | null }>();
      return json({ appts: rows.results.map((c) => ({ ...c, phone: role === "owner" ? formatPhone(c.phone) : maskPhone(c.phone) })) });
    }
    case "appt_free": {
      // The appointments card: start times on a day when an appointment of `minutes` fits (working hours, other appointments).
      if (business.program !== "appointments") return fail("wrong_program", 409, "Only for the appointments card");
      if (!(await allow(db, `free:${user.id}`, 120, 60))) return fail("rate_limited", 429);
      const date = typeof p.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : null;
      const dayStart = date ? israelTime(date, "00:00") : null;
      if (!date || !dayStart) return fail("bad_details", 400, "Invalid date");
      const slot = business.appt_slot ?? 30;
      const minutes = Number.isInteger(p.minutes) && (p.minutes as number) >= 5 && (p.minutes as number) <= 480 ? (p.minutes as number) : slot;
      const rows = await db
        .prepare("SELECT appt_at, appt_min FROM customers WHERE business = ? AND archived IS NULL AND appt_at >= ? AND appt_at < ? AND id != ?")
        .bind(business.id, dayStart.toISOString(), new Date(dayStart.getTime() + 25 * 3_600_000).toISOString(), typeof p.except === "string" ? p.except : "")
        .all<{ appt_at: string; appt_min: number | null }>();
      const busy = rows.results
        .filter((r) => israelDateOf(r.appt_at) === date)
        .map((r) => { const s = toMin(formatTime(r.appt_at)); return [s, s + (r.appt_min ?? slot)] as [number, number]; });
      const today = israelDateOf(new Date().toISOString());
      const notBefore = date === today ? toMin(formatTime(new Date().toISOString())) + 5 : date < today ? 24 * 60 : -1;
      const hours = parseHours(business.work_hours);
      return json({ times: freeStarts(hours, date, slot, minutes, busy, notBefore), closed: !hours[weekdayOf(date)], busy: busy.length });
    }

    case "stamp":
    case "redeem":
    case "adjust":
    case "purchase":
    case "spend":
    case "adjust_balance":
    case "gift":
    case "appt_set":
    case "appt_clear":
    case "visit":
    case "lend":
    case "return":
    case "renew":
    case "load":
    case "pass_sell":
    case "pass_use":
    case "checkin":
    case "service_done":
    case "due_set":
    case "due_clear":
    case "coupon_use":
    case "guest_add":
    case "enter":
      return cardAction({ db, p, business, actorId: user.id, role, memberBranch: membership.branch, now, origin });

    case "new_card_link": {
      const denied = ownerOnly(); if (denied) return denied;
      const card = await newCardSecret();
      const r = await db.prepare("UPDATE customers SET card_hash = ? WHERE id = ? AND business = ?").bind(card.hash, p.customer ?? "", business.id).run();
      if (!r.meta.changes) return fail("unknown_card", 404, "Customer not found");
      return json({ cardUrl: `${origin}/c/${card.secret}` });
    }

    case "invite_staff": {
      const denied = adminOnly(); if (denied) return denied;
      if (!(await allow(db, `invite-create:${user.id}`, 30, 86_400))) return fail("rate_limited", 429);
      const label = str(p.label, 60);
      // The invite works only for this email, so a forwarded or leaked link is useless to anyone else.
      const email = normalizeEmail(p.email);
      if (!email) return fail("invite_email", 400, "The staff member's email is required");
      const branch = typeof p.branch === "string" && p.branch ? p.branch : null;
      if (branch && !(await activeBranches(db, business.id)).some((b) => b.id === branch)) return fail("branch_invalid", 400);
      const token = randomToken(24);
      const expires = new Date(Date.now() + 2 * 86_400_000).toISOString();
      await db.prepare("INSERT INTO invites(id, business, role, label, created_by, created, expires, branch, email) VALUES(?, ?, 'staff', ?, ?, ?, ?, ?, ?)")
        .bind(await sha256(token), business.id, label, user.id, now, expires, branch, email).run();
      return json({ inviteUrl: `${origin}/invite/${token}`, expires });
    }

    // The owner sends a staff-station link to a worker's phone (or to the team's group): it works for up to `count`
    // workers (1 by default), for 3 days (7 for a team link). Each worker signs up with name, phone and date of birth,
    // and an email and password if they have one. (Removing a worker stays with Perkly.)
    case "staff_link": {
      const denied = ownerOnly(); if (denied) return denied;
      if (!(await allow(db, `invite-create:${user.id}`, 30, 86_400))) return fail("rate_limited", 429);
      const label = str(p.label, 60) || "";
      // Workers belong to a branch: the owner picks it when there are several; a single branch is automatic.
      const list = await activeBranches(db, business.id);
      let branch: string | null = list.length === 1 ? list[0].id : null;
      if (list.length > 1) {
        if (typeof p.branch !== "string" || !list.some((b) => b.id === p.branch)) return fail("branch_required", 400, "Choose a branch");
        branch = p.branch;
      }
      const count = Math.round(Number(p.count) || 1);
      if (!(STAFF_LINK_SIZES as readonly number[]).includes(count)) return fail("bad_request", 400, "Invalid number of workers");
      const token = randomToken(24);
      const expires = new Date(Date.now() + (count > 1 ? 7 : 3) * 86_400_000).toISOString();
      await db.prepare("INSERT INTO invites(id, business, role, label, created_by, created, expires, branch, email, max_uses) VALUES(?, ?, 'staff', ?, ?, ?, ?, ?, NULL, ?)")
        .bind(await sha256(token), business.id, label, user.id, now, expires, branch, count).run();
      return json({ inviteUrl: `${origin}/invite/${token}`, expires, count });
    }

    case "revoke_invite": {
      const denied = adminOnly(); if (denied) return denied;
      await db.prepare("UPDATE invites SET revoked = ? WHERE id = ? AND business = ? AND used IS NULL").bind(now, p.invite ?? "", business.id).run();
      return json({ ok: true });
    }

    case "archive_customer": {
      const denied = ownerOnly(); if (denied) return denied;
      // By default nothing is deleted: the history stays, but the customer disappears from lists and their card link stops working.
      // With erase: the personal details are removed for good (a deletion request). The stamp history stays,
      // without anything that identifies the person.
      const r = p.erase === true
        ? await db
            .prepare(
              `UPDATE customers SET archived = COALESCE(archived, ?1), erased = ?1, card_hash = NULL, google_wallet = NULL,
                 name = '—', phone = 'erased:' || id, birthday = NULL, consent_marketing = 0
               WHERE id = ?2 AND business = ?3 AND erased IS NULL`,
            )
            .bind(now, p.customer ?? "", business.id).run()
        : await db
            .prepare("UPDATE customers SET archived = ?, card_hash = NULL WHERE id = ? AND business = ? AND archived IS NULL")
            .bind(now, p.customer ?? "", business.id).run();
      if (!r.meta.changes) return fail("unknown_card", 404, "Customer not found");
      // Erased: the entry card's photos and family members go too (personal data).
      if (p.erase === true) {
        await db.batch([
          db.prepare("DELETE FROM member_photos WHERE customer = ? AND business = ?").bind(p.customer, business.id),
          db.prepare("DELETE FROM entry_members WHERE customer = ? AND business = ?").bind(p.customer, business.id),
          db.prepare("UPDATE customers SET photo = NULL WHERE id = ?").bind(p.customer),
        ]);
      }
      return json({ ok: true });
    }

    case "removed_customers": {
      const denied = ownerOnly(); if (denied) return denied;
      // Removed but not erased: these can come back. The newest removals first.
      const rows = await db
        .prepare(
          `SELECT id, name, phone, stamps, target, archived FROM customers
           WHERE business = ? AND archived IS NOT NULL AND erased IS NULL ORDER BY archived DESC LIMIT 300`,
        )
        .bind(business.id)
        .all<{ id: string; name: string; phone: string; stamps: number; target: number; archived: string }>();
      return json({ customers: rows.results.map((c) => ({ ...c, phone: formatPhone(originalPhone(c.phone)) })) });
    }

    case "update_customer_phone": {
      // The owner (or Perkly) fixes a customer's number, for example after the customer changed phones.
      // The card, stamps and history stay; only the number changes. Another active card with that number blocks it.
      const denied = ownerOnly(); if (denied) return denied;
      const phone = normalizePhone(p.phone);
      if (!phone) return fail("bad_phone", 400, "Invalid phone");
      const c = await db
        .prepare("SELECT id, phone FROM customers WHERE id = ? AND business = ? AND archived IS NULL AND erased IS NULL")
        .bind(p.customer ?? "", business.id)
        .first<{ id: string; phone: string }>();
      if (!c) return fail("unknown_card", 404, "Customer not found");
      if (c.phone === phone) return json({ ok: true, phone: formatPhone(phone) });
      if (await db.prepare("SELECT 1 FROM customers WHERE business = ? AND phone = ? AND archived IS NULL").bind(business.id, phone).first()) {
        return fail("phone_in_use", 409, "Another card in this business has this phone");
      }
      // A removed card may still hold the number: rename it first, in the same batch.
      const [, r] = await db.batch([
        releaseArchivedPhone(db, business.id, phone),
        db.prepare("UPDATE customers SET phone = ? WHERE id = ? AND business = ? AND archived IS NULL AND erased IS NULL").bind(phone, c.id, business.id),
      ]);
      if (!r.meta.changes) return fail("unknown_card", 404, "Customer not found");
      return json({ ok: true, phone: formatPhone(phone) });
    }

    case "restore_customer": {
      const denied = ownerOnly(); if (denied) return denied;
      const c = await db
        .prepare("SELECT id, phone FROM customers WHERE id = ? AND business = ? AND archived IS NOT NULL AND erased IS NULL")
        .bind(p.customer ?? "", business.id)
        .first<{ id: string; phone: string }>();
      if (!c) return fail("unknown_card", 404, "Customer not found");
      // If the number joined again after the removal, that newer card stays and this one cannot come back.
      const phone = originalPhone(c.phone);
      const taken = await db.prepare("SELECT 1 FROM customers WHERE business = ? AND phone = ? AND archived IS NULL").bind(business.id, phone).first();
      if (taken) return fail("phone_exists", 409, "This phone is already registered in this business");
      // The old card link stopped working at removal; the customer gets a new one. Stamps and wallet passes stay as they were.
      const card = await newCardSecret();
      // Another removed card may still hold the number (removed, joined again, removed again): rename it first, in the same batch.
      const [, r] = await db.batch([
        releaseArchivedPhone(db, business.id, phone),
        db
          .prepare("UPDATE customers SET archived = NULL, phone = ?, card_hash = ? WHERE id = ? AND business = ? AND archived IS NOT NULL AND erased IS NULL")
          .bind(phone, card.hash, c.id, business.id),
      ]);
      if (!r.meta.changes) return fail("unknown_card", 404, "Customer not found");
      return json({ cardUrl: `${origin}/c/${card.secret}` });
    }

    case "revoke_member": {
      const denied = adminOnly(); if (denied) return denied;
      // Owners cannot be removed here, so a business never loses its last owner by mistake.
      const r = await db
        .prepare("UPDATE memberships SET revoked = ? WHERE business = ? AND user = ? AND role = 'staff' AND revoked IS NULL")
        .bind(now, business.id, p.user ?? "").run();
      if (!r.meta.changes) return fail("not_found", 404, "Staff member not found");
      // Unused invites to the same email stop working too, so a removed person cannot come back with one.
      await db
        .prepare("UPDATE invites SET revoked = ? WHERE business = ? AND used IS NULL AND revoked IS NULL AND email = (SELECT email FROM users WHERE id = ?)")
        .bind(now, business.id, p.user ?? "").run();
      // End that person's sessions too, so access stops immediately on every device.
      const others = await db.prepare("SELECT COUNT(*) AS n FROM memberships WHERE user = ? AND revoked IS NULL").bind(p.user ?? "").first<{ n: number }>();
      if (!others?.n) await db.prepare("DELETE FROM sessions WHERE user = ?").bind(p.user ?? "").run();
      return json({ ok: true });
    }

    case "set_referral": {
      // "Bring a friend": 0 (off) to REFERRAL_MAX_STAMPS stamps for each side, on the friend's first visit.
      const denied = ownerOnly(); if (denied) return denied;
      const n = p.stamps;
      if (!Number.isInteger(n) || (n as number) < 0 || (n as number) > REFERRAL_MAX_STAMPS) return fail("bad_details", 400, "Invalid bonus");
      if ((n as number) > 0 && business.program !== "stamps") return fail("wrong_program", 409, "Bring a friend is for stamp cards");
      await db.prepare("UPDATE businesses SET referral_stamps = ? WHERE id = ?").bind(n, business.id).run();
      return json({ ok: true });
    }
    case "set_appt_extra": {
      // The appointments card: what it adds besides the next appointment (the owner's choice).
      const denied = ownerOnly(); if (denied) return denied;
      if (business.program !== "appointments") return fail("wrong_program", 409, "Only for the appointments card");
      const kind = p.extra;
      if (kind !== "none" && kind !== "stamps" && kind !== "points" && kind !== "cashback") return fail("bad_details", 400, "Unknown option");
      const reward = kind === "stamps" || kind === "points" ? str(p.reward, 160) : business.reward;
      if (!reward) return fail("bad_details", 400, "The reward is required");
      const goal = kind === "stamps" ? p.target : kind === "points" ? p.target : business.target;
      if (kind === "stamps" && !(Number.isInteger(goal) && (goal as number) >= 2 && (goal as number) <= 30)) return fail("bad_details", 400, "Visits for a gift: 2-30");
      if (kind === "points" && !(Number.isInteger(goal) && (goal as number) >= 2 && (goal as number) <= 100_000)) return fail("bad_details", 400, "Points for a reward: 2-100,000");
      const perVisit = kind === "points" ? p.points : business.appt_points ?? 10;
      if (kind === "points" && !(Number.isInteger(perVisit) && (perVisit as number) >= 1 && (perVisit as number) <= 1000 && (perVisit as number) < (goal as number))) return fail("bad_details", 400, "Points per visit: 1-1,000");
      const bp = kind === "cashback" ? p.cashbackBp : business.cashback_bp;
      if (kind === "cashback" && !(Number.isInteger(bp) && (bp as number) >= BP_MIN && (bp as number) <= BP_MAX)) return fail("bad_details", 400, "Invalid percentage");
      const minUse = kind === "cashback" ? (p.cashbackMin ?? 0) : business.cashback_min;
      if (!Number.isInteger(minUse) || (minUse as number) < 0 || (minUse as number) > AMOUNT_MAX) return fail("bad_details", 400, "Invalid minimum");
      await db.batch([
        db.prepare("UPDATE businesses SET appt_extra = ?, reward = ?, target = ?, appt_points = ?, cashback_bp = ?, cashback_min = ?, reward_mode = 'bank' WHERE id = ?")
          .bind(kind, reward, goal, perVisit, bp, minUse, business.id),
        // Customers who haven't reached the new goal follow it now; fuller cards keep theirs until the next round.
        db.prepare("UPDATE customers SET target = ? WHERE business = ? AND stamps < ?").bind(goal, business.id, goal),
      ]);
      await refreshPasses(db, business.id, new URL(request.url).origin, now);
      return json({ ok: true });
    }
    case "set_work_hours": {
      // The clinic's calendar: working hours per weekday (Sunday first; null = closed) and the slot length.
      const denied = ownerOnly(); if (denied) return denied;
      const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
      const days = Array.isArray(p.hours) && p.hours.length === 7 ? p.hours : null;
      if (!days || !days.every((d) => d === null || (Array.isArray(d) && d.length === 2 && HM.test(String(d[0])) && HM.test(String(d[1])) && String(d[0]) < String(d[1])))) {
        return fail("bad_details", 400, "Invalid working hours");
      }
      const slot = p.slot;
      if (![10, 15, 20, 30, 45, 60, 90].includes(slot as number)) return fail("bad_details", 400, "Invalid slot length");
      await db.prepare("UPDATE businesses SET work_hours = ?, appt_slot = ? WHERE id = ?").bind(JSON.stringify(days), slot, business.id).run();
      return json({ ok: true });
    }
    case "set_services": {
      // The clinic's services: a name and how long it takes (5 minutes to 8 hours, in steps of 5).
      const denied = ownerOnly(); if (denied) return denied;
      const list = Array.isArray(p.services) ? p.services : null;
      if (!list || list.length > SERVICE_MAX) return fail("bad_details", 400, "Invalid services");
      const clean: { id: string; name: string; min: number; price?: number }[] = [];
      // Prices are set in the booking settings; this list keeps them.
      const before = parseServices(business.services) as { id: string; price?: number }[];
      for (const item of list as Record<string, unknown>[]) {
        const name = str(item?.name, 60);
        const min = item?.min;
        if (!name || !Number.isInteger(min) || (min as number) < 5 || (min as number) > 480 || (min as number) % 5) return fail("bad_details", 400, "Each service needs a name and a length");
        const sid = typeof item.id === "string" && /^[a-z0-9]{6,16}$/.test(item.id) ? item.id : randomCode(8);
        const price = before.find((s) => s.id === sid)?.price;
        clean.push({ id: sid, name, min: min as number, ...(Number.isInteger(price) && price! > 0 ? { price } : {}) });
      }
      await db.prepare("UPDATE businesses SET services = ? WHERE id = ?").bind(clean.length ? JSON.stringify(clean) : null, business.id).run();
      return json({ ok: true, services: clean });
    }
    case "birthday_greet": {
      // The staff sends a customer their birthday greeting: from today's list on their birthday, or by hand from the
      // customer's row on any day (`any`). Once a year either way.
      const manual = p.any === true;
      const design = await liveDesign(db, business);
      if (!design.walletBirthday || (!manual && !business.birthdays)) return fail("greet_off", 400, "Birthday greetings are off");
      const c = await db.prepare("SELECT id, business, birthday, google_wallet FROM customers WHERE id = ? AND business = ? AND archived IS NULL")
        .bind(p.customer ?? "", business.id).first<{ id: string; business: string; birthday: string | null; google_wallet: string | null }>();
      if (!c) return fail("not_found", 404, "Customer not found");
      const today = israelNow();
      if (!manual && (!c.birthday || !birthdayKeys(today.md, today.year).includes(c.birthday))) return fail("not_birthday", 400, "Not their birthday today");
      // The greeting arrives on the card in the wallet: without one it would reach no one, so it isn't used up.
      if (manual && !c.google_wallet && !(await db.prepare("SELECT 1 FROM apple_registrations WHERE serial = ?").bind(c.id).first())) {
        return json({ ok: true, sent: false, noWallet: true });
      }
      const sent = await greetBirthday(db, c, today.year, new Date().toISOString());
      return json({ ok: true, sent, already: !sent });
    }
    case "set_open_hours": {
      // Opening hours (Sunday first; null = closed): messages to customers go out only while open. Null: every day 08-22.
      const denied = ownerOnly(); if (denied) return denied;
      if (p.hours !== null && !validOpenHours(p.hours)) return fail("bad_details", 400, "Invalid opening hours");
      await db.prepare("UPDATE businesses SET open_hours = ? WHERE id = ?").bind(p.hours === null ? null : JSON.stringify(p.hours), business.id).run();
      return json({ ok: true });
    }
    case "set_report_email": {
      // The monthly report by email (on by default).
      const denied = ownerOnly(); if (denied) return denied;
      await db.prepare("UPDATE businesses SET report_email = ? WHERE id = ?").bind(p.on ? 1 : 0, business.id).run();
      return json({ ok: true });
    }
    case "set_near_text": {
      // The business's own lock-screen line near a branch; empty goes back to the automatic one.
      // Optionally a second line for the evening, and the hours each starts (Israel time).
      const denied = ownerOnly(); if (denied) return denied;
      const clean = (v: unknown) => typeof v === "string" ? [...v.replace(/\s+/g, " ").trim()].slice(0, NEAR_TEXT_MAX).join("") : "";
      const text = clean(p.text);
      const evening = p.evening === undefined ? (business.near_text_evening ?? "") : clean(p.evening);
      const hour = (v: unknown, fb: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 23 ? (v as number) : fb);
      const morningFrom = hour(p.morningFrom, business.near_morning_from ?? 6);
      const eveningFrom = hour(p.eveningFrom, business.near_evening_from ?? 16);
      if (evening && morningFrom >= eveningFrom) return fail("bad_details", 400, "The evening starts after the morning");
      if ((business.near_text ?? "") === text && (business.near_text_evening ?? "") === evening
        && (business.near_morning_from ?? 6) === morningFrom && (business.near_evening_from ?? 16) === eveningFrom) return json({ ok: true });
      // The phase on the cards from now, so the daily job switches only at the next change of hour.
      const phase = evening ? nearPhase(israelNow().hour, morningFrom, eveningFrom) : null;
      await db.prepare("UPDATE businesses SET near_text = ?, near_text_evening = ?, near_morning_from = ?, near_evening_from = ?, near_phase = ?, near_updated = ? WHERE id = ?")
        .bind(text || null, evening || null, morningFrom, eveningFrom, phase, now, business.id).run();
      pushAppleBusiness(db, business.id);
      return json({ ok: true });
    }
    case "create_branch": {
      const denied = adminOnly(); if (denied) return denied;
      const name = str(p.name, 60);
      if (!name) return fail("bad_details", 400);
      const address = str(p.address, 160) || null;
      const count = await db.prepare("SELECT COUNT(*) AS n FROM branches WHERE business = ?").bind(business.id).first<{ n: number }>();
      if ((count?.n ?? 0) >= 50) return fail("rate_limited", 429, "Too many branches");
      const place = typeof p.location === "string" && p.location.trim() ? await resolvePlace(p.location.slice(0, 2000)) : null;
      if (typeof p.location === "string" && p.location.trim() && !place) return fail("location_invalid", 400, "Could not read the place");
      const id = crypto.randomUUID();
      await db.prepare("INSERT INTO branches(id, business, name, address, created, lat, lng, located) VALUES(?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(id, business.id, name, address, now, place?.lat ?? null, place?.lng ?? null, place ? now : null).run();
      if (place) await refreshPasses(db, business.id, new URL(request.url).origin, now);
      return json({ id });
    }

    case "rename_branch": {
      const denied = adminOnly(); if (denied) return denied;
      const name = str(p.name, 60);
      if (!name) return fail("bad_details", 400);
      const address = str(p.address, 160) || null;
      const r = await db.prepare("UPDATE branches SET name = ?, address = ? WHERE id = ? AND business = ? AND archived IS NULL").bind(name, address, p.branch ?? "", business.id).run();
      if (!r.meta.changes) return fail("branch_invalid", 404);
      // The place on the map: a Google Maps link or coordinates; empty clears it; left out keeps it.
      if (typeof p.location === "string") {
        const text = p.location.trim();
        const place = text ? await resolvePlace(text.slice(0, 2000)) : null;
        if (text && !place) return fail("location_invalid", 400, "Could not read the place");
        const was = await db.prepare("SELECT lat, lng FROM branches WHERE id = ?").bind(p.branch).first<{ lat: number | null; lng: number | null }>();
        if (was?.lat !== (place?.lat ?? null) || was?.lng !== (place?.lng ?? null)) {
          await db.prepare("UPDATE branches SET lat = ?, lng = ?, located = ? WHERE id = ?").bind(place?.lat ?? null, place?.lng ?? null, now, p.branch).run();
          await refreshPasses(db, business.id, new URL(request.url).origin, now);
        }
      }
      return json({ ok: true });
    }

    case "archive_branch": {
      const denied = adminOnly(); if (denied) return denied;
      // History keeps the branch name; staff tied to it must be moved before they can act again.
      const r = await db.prepare("UPDATE branches SET archived = ?, located = CASE WHEN lat IS NULL THEN located ELSE ? END WHERE id = ? AND business = ? AND archived IS NULL").bind(now, now, p.branch ?? "", business.id).run();
      if (!r.meta.changes) return fail("branch_invalid", 404);
      // A closed branch with a place on the map: the cards stop showing it.
      const placed = await db.prepare("SELECT lat FROM branches WHERE id = ?").bind(p.branch).first<{ lat: number | null }>();
      if (placed?.lat != null) await refreshPasses(db, business.id, new URL(request.url).origin, now);
      return json({ ok: true });
    }

    case "set_member_branch": {
      const denied = adminOnly(); if (denied) return denied;
      const branch = typeof p.branch === "string" && p.branch ? p.branch : null;
      if (branch && !(await activeBranches(db, business.id)).some((b) => b.id === branch)) return fail("branch_invalid", 400);
      const r = await db.prepare("UPDATE memberships SET branch = ? WHERE business = ? AND user = ? AND role = 'staff' AND revoked IS NULL")
        .bind(branch, business.id, p.user ?? "").run();
      return r.meta.changes ? json({ ok: true }) : fail("not_found", 404);
    }

    case "save_design": {
      const denied = designOnly(); if (denied) return denied;
      const design = sanitizeDesign(p.design, arabicProgram(business!.program));
      if (!design) return fail("bad_details", 400, "Invalid design");
      if (!(await ownsAssets(db, business.id, design))) return fail("not_found", 404, "Image not found");
      // The bright and icon-only stamp styles, the stamp banner in the wallet, the pizza progress and 3D stamps are
      // subscription features.
      if ((design.look.stampStyle !== "classic" || design.walletBanner === "stamps" || design.look.progress === "pizza" || is3d(design.stamp.icon)) && !hasPaidDesign(await businessAccess(db, business.id))) {
        return fail("paid_feature", 402, "Available with a subscription");
      }
      // Without a subscription: no new logo, background image or stamp image (ones already on the card may stay).
      if (!hasPaidDesign(await businessAccess(db, business.id))) {
        const kept = new Set(assetIds((await publishedDesign(db, business.id))?.design ?? defaultDesign(business)));
        const draftRow = await db.prepare("SELECT design_draft FROM businesses WHERE id = ?").bind(business.id).first<{ design_draft: string | null }>();
        const draft = draftRow?.design_draft ? sanitizeDesign(JSON.parse(draftRow.design_draft), arabicProgram(business!.program)) : null;
        if (draft) assetIds(draft).forEach((id) => kept.add(id));
        if (assetIds(design).some((id) => !kept.has(id))) return fail("paid_feature", 402, "Available with a subscription");
      }
      await db.prepare("UPDATE businesses SET design_draft = ? WHERE id = ?").bind(JSON.stringify(design), business.id).run();
      return json({ ok: true });
    }

    case "publish_design": {
      const denied = designOnly(); if (denied) return denied;
      const row = await db.prepare("SELECT design_draft FROM businesses WHERE id = ?").bind(business.id).first<{ design_draft: string | null }>();
      const design = row?.design_draft ? sanitizeDesign(JSON.parse(row.design_draft), arabicProgram(business!.program)) : null;
      if (!design) return fail("nothing_to_publish", 400, "Save a draft first");
      if (!(await ownsAssets(db, business.id, design))) return fail("not_found", 404, "Image not found");
      const checks = designChecks(design, await assetMeta(db, business.id, assetIds(design)), programFields(business.program, (business as { appt_extra?: string | null }).appt_extra));
      if (checks.some((c) => c.level === "bad")) return json({ error: "design_checks", code: "design_checks", checks }, 409);
      // New immutable version. Stamps and rewards are not touched.
      await db
        .prepare(
          `INSERT INTO card_designs(id, business, version, data, published, published_by)
           SELECT ?, ?, COALESCE(MAX(version), 0) + 1, ?, ?, ? FROM card_designs WHERE business = ?`,
        )
        .bind(crypto.randomUUID(), business.id, JSON.stringify(design), now, user.id, business.id)
        .run();
      const live = await publishedDesign(db, business.id);
      // Every customer who saved the card to Google Wallet gets the new look: the background job
      // refreshes the passes a batch at a time (see lib/server/customer-messages.ts).
      const origin = new URL(request.url).origin;
      const queued = await db
        .prepare(
          `INSERT INTO wallet_outbox(id, business, customer, kind, not_before, created, origin)
           SELECT 'sync:' || id, business, id, 'sync', ?1, ?1, ?2 FROM customers WHERE business = ?3 AND google_wallet IS NOT NULL AND archived IS NULL
           ON CONFLICT(id) DO UPDATE SET done = NULL, result = NULL, attempts = 0, not_before = excluded.not_before, origin = excluded.origin`,
        )
        .bind(now, origin, business.id)
        .run();
      pushAppleBusiness(db, business.id);
      // Google Wallet: the business's class carries its logo and color; refresh it with the new design.
      const google = walletConfig(env);
      if (google) {
        waitUntil(
          passLook(db, business, origin)
            .then((look) => ensureBusinessClass(google, business.id, look.classLook))
            .catch((e) => console.log("google wallet class refresh error", String(e))),
        );
      }
      return json({ ok: true, version: live?.version, walletUpdates: queued.meta.changes ?? 0 });
    }

    case "new_join_code": {
      const denied = adminOnly(); if (denied) return denied;
      await db.prepare("UPDATE businesses SET join_code = ? WHERE id = ?").bind(randomCode(10), business.id).run();
      return json({ ok: true });
    }

    default:
      return fail("bad_request", 400, "Unknown action");
  }
}

