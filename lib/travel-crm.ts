// Perkly Travel around the client: the rules of client files, people and passports, deals, flights, the account,
// and reading flight data from the three sources. The same on the server, the agency's screens and the tests.
// Imports with .ts, so tests can load it.

export type Lang = "he" | "ar" | "en";
export const langOf = (l: string | null | undefined): Lang => (l === "ar" ? "ar" : l === "en" ? "en" : "he");

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;
const CODE = /^[A-Z]{3}$/;

function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}
const dateOf = (v: unknown): string | null | "bad" => (v === "" || v == null ? null : typeof v === "string" && DATE.test(v) && !Number.isNaN(Date.parse(v + "T12:00:00Z")) ? v : "bad");
const timeOf = (v: unknown): string | null | "bad" => (v === "" || v == null ? null : typeof v === "string" && TIME.test(v.trim()) ? v.trim().padStart(5, "0") : "bad");

/** A phone as digits (and a leading +), or null; "bad" when too short. */
export function cleanPhone(v: unknown): string | null | "bad" {
  if (v === "" || v == null) return null;
  if (typeof v !== "string") return "bad";
  const p = v.replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "").slice(0, 16);
  return p.replace(/\D/g, "").length >= 9 ? p : "bad";
}

export function cleanEmail(v: unknown): string | null | "bad" {
  if (v === "" || v == null) return null;
  if (typeof v !== "string") return "bad";
  const e = v.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 120 ? e : "bad";
}

/** An Israeli ID number (9 digits with its check digit; shorter ones are padded with zeros). */
export function validIsraeliId(v: string): boolean {
  const d = v.replace(/\D/g, "");
  if (!d || d.length > 9 || d !== v.trim()) return false;
  const id = d.padStart(9, "0");
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let n = Number(id[i]) * ((i % 2) + 1);
    if (n > 9) n -= 9;
    sum += n;
  }
  return sum % 10 === 0 && id !== "000000000";
}

// ---- Client files ----

export type ClientInput = { name: string; phone: string | null; email: string | null; address: string | null; notes: string | null; sms: number; marketing: number };

export function cleanClient(p: Record<string, unknown>): { ok: true; client: ClientInput } | { ok: false; error: string } {
  const name = text(p.name, 80);
  if (!name || name.length < 2) return { ok: false, error: "name_required" };
  const phone = cleanPhone(p.phone);
  if (phone === "bad") return { ok: false, error: "bad_phone" };
  const email = cleanEmail(p.email);
  if (email === "bad") return { ok: false, error: "bad_email" };
  const notes = typeof p.notes === "string" ? p.notes.replace(/\r/g, "").trim().slice(0, 2000) || null : null;
  return { ok: true, client: { name, phone, email, address: text(p.address, 160), notes, sms: p.sms === false ? 0 : 1, marketing: p.marketing === true ? 1 : 0 } };
}

export const RELATIONS = ["self", "spouse", "child", "parent", "sibling", "other"] as const;
export type Relation = (typeof RELATIONS)[number];

export type PersonInput = {
  relation: Relation; name: string; name_latin: string | null; birth_date: string | null; phone: string | null; email: string | null;
  /** undefined: leave as is; null: clear; a string: the new value (sealed before it is written). */
  id_number?: string | null; passport_no?: string | null; passport_country: string | null; passport_expiry: string | null;
};

/** A person from the agency's form. ID and passport numbers come back clean; the server seals them. */
export function cleanPerson(p: Record<string, unknown>): { ok: true; person: PersonInput } | { ok: false; error: string } {
  const relation = (RELATIONS as readonly string[]).includes(String(p.relation)) ? (p.relation as Relation) : null;
  if (!relation) return { ok: false, error: "bad_relation" };
  const name = text(p.name, 80);
  if (!name || name.length < 2) return { ok: false, error: "name_required" };
  const latin = text(p.name_latin, 80);
  if (latin && !/^[A-Za-z][A-Za-z '\-.]*$/.test(latin)) return { ok: false, error: "bad_latin" };
  const birth = dateOf(p.birth_date);
  if (birth === "bad") return { ok: false, error: "bad_birth" };
  const phone = cleanPhone(p.phone);
  if (phone === "bad") return { ok: false, error: "bad_phone" };
  const email = cleanEmail(p.email);
  if (email === "bad") return { ok: false, error: "bad_email" };
  const out: PersonInput = { relation, name, name_latin: latin ? latin.toUpperCase() : null, birth_date: birth, phone, email, passport_country: null, passport_expiry: null };
  if ("id_number" in p) {
    const v = typeof p.id_number === "string" ? p.id_number.replace(/[\s-]/g, "") : "";
    if (v && !validIsraeliId(v)) return { ok: false, error: "bad_id" };
    out.id_number = v ? v.padStart(9, "0") : null;
  }
  if ("passport_no" in p) {
    const v = typeof p.passport_no === "string" ? p.passport_no.replace(/\s/g, "").toUpperCase() : "";
    if (v && !/^[A-Z0-9]{5,12}$/.test(v)) return { ok: false, error: "bad_passport" };
    out.passport_no = v || null;
  }
  const country = text(p.passport_country, 3);
  if (country && !/^[A-Za-z]{2,3}$/.test(country)) return { ok: false, error: "bad_country" };
  out.passport_country = country ? country.toUpperCase() : null;
  const exp = dateOf(p.passport_expiry);
  if (exp === "bad") return { ok: false, error: "bad_expiry" };
  out.passport_expiry = exp;
  return { ok: true, person: out };
}

/** The last 4 characters, shown in the clear ("•••• 1234"). */
export const last4 = (v: string) => v.slice(-4);

/**
 * Whether a passport is good for a trip: it must still be valid 6 months after the return. "expired" when it has
 * run out by the departure, "short" when it ends within the 6 months, null when it is fine or not known.
 */
export function passportWarning(expiry: string | null, tripStart: string, tripEnd: string): "expired" | "short" | null {
  if (!expiry) return null;
  if (expiry < tripStart) return "expired";
  const end = new Date(tripEnd + "T12:00:00Z");
  end.setUTCMonth(end.getUTCMonth() + 6);
  return expiry < end.toISOString().slice(0, 10) ? "short" : null;
}

// ---- Deals ----

export const DEAL_STATUSES = ["quote", "booked", "paid", "traveling", "done", "canceled"] as const;
export type DealStatus = (typeof DEAL_STATUSES)[number];

export type DealInput = { dest: string; ref: string | null; status: DealStatus; price: number | null; insurance: "yes" | "no" | null; insurer: string | null; policy: string | null; hotel: string | null; notes: string | null };

/** "1,250.50" or "1250" or "₪ 900" in agorot; null when empty; "bad" when not a price. */
export function parseMoney(v: unknown): number | null | "bad" {
  if (v === "" || v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 && v <= 10_000_000 ? Math.round(v * 100) : "bad";
  if (typeof v !== "string") return "bad";
  const c = v.replace(/[₪$€\s,]/g, "");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(c)) return "bad";
  return Math.round(parseFloat(c) * 100);
}

export function cleanDeal(p: Record<string, unknown>): { ok: true; deal: DealInput } | { ok: false; error: string } {
  const dest = text(p.dest, 60);
  if (!dest) return { ok: false, error: "dest_required" };
  const status = (DEAL_STATUSES as readonly string[]).includes(String(p.status ?? "booked")) ? ((p.status ?? "booked") as DealStatus) : null;
  if (!status) return { ok: false, error: "bad_status" };
  const price = parseMoney(p.price);
  if (price === "bad") return { ok: false, error: "bad_price" };
  const insurance = p.insurance === "yes" ? "yes" : p.insurance === "no" ? "no" : null;
  return {
    ok: true,
    deal: { dest, ref: text(p.ref, 30), status, price, insurance, insurer: insurance === "yes" ? text(p.insurer, 60) : null, policy: insurance === "yes" ? text(p.policy, 40) : null, hotel: text(p.hotel, 120), notes: text(p.notes, 600) },
  };
}

// ---- Flights ----

export type FlightInput = { leg: "out" | "ret" | "other"; ident: string; dep_date: string; dep_time: string | null; from_code: string | null; to_code: string | null; arr_date: string | null; arr_time: string | null };

/** A flight number: "LY 381", "ly381", "W6 2812" → "LY381"; null when it isn't one. */
export function cleanIdent(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.toUpperCase().replace(/[\s-]/g, "");
  const m = /^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/.exec(s);
  if (!m || /^\d{2}$/.test(m[1])) return null;
  return m[1] + m[2].replace(/^0+(?=\d)/, "");
}

export function cleanFlight(p: Record<string, unknown>): { ok: true; flight: FlightInput } | { ok: false; error: string } {
  const ident = cleanIdent(p.ident);
  if (!ident) return { ok: false, error: "bad_ident" };
  const dep = dateOf(p.dep_date);
  if (!dep || dep === "bad") return { ok: false, error: "bad_date" };
  const depTime = timeOf(p.dep_time);
  const arrTime = timeOf(p.arr_time);
  if (depTime === "bad" || arrTime === "bad") return { ok: false, error: "bad_time" };
  const arrDate = dateOf(p.arr_date);
  if (arrDate === "bad" || (arrDate && arrDate < dep)) return { ok: false, error: "bad_date" };
  const code = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().toUpperCase() : null);
  const from = code(p.from_code), to = code(p.to_code);
  if ((from && !CODE.test(from)) || (to && !CODE.test(to))) return { ok: false, error: "bad_airport" };
  const leg = p.leg === "ret" ? "ret" : p.leg === "other" ? "other" : "out";
  return { ok: true, flight: { leg, ident, dep_date: dep, dep_time: depTime, from_code: from, to_code: to, arr_date: arrDate, arr_time: arrTime } };
}

export const FLIGHT_STATUSES = ["scheduled", "delayed", "boarding", "departed", "landed", "arrived", "canceled", "diverted", "unknown"] as const;
export type FlightStatus = (typeof FLIGHT_STATUSES)[number];

/** What the flight data says about one flight now. Local times are "YYYY-MM-DD HH:MM" at each airport. */
export type Snap = {
  status: FlightStatus; from: string | null; to: string | null;
  dep_sched: string | null; dep_est: string | null; dep_act: string | null; arr_sched: string | null; arr_est: string | null; arr_act: string | null;
  dep_utc: string | null; arr_utc: string | null;
  dep_terminal: string | null; dep_gate: string | null; arr_terminal: string | null; arr_gate: string | null; baggage: string | null;
  dep_tz: string | null; arr_tz: string | null; ref: string | null;
};

/** An instant as "YYYY-MM-DD HH:MM" in a time zone. */
export function localAt(iso: string | null | undefined, tz: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  if (!tz) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
    const g = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
    return `${g("year")}-${g("month")}-${g("day")} ${g("hour")}:${g("minute")}`;
  } catch {
    return null;
  }
}

/** "2026-06-14 07:40+03:00" / "2026-06-14T07:40:00+00:00" → "2026-06-14 07:40" (the clock as written). */
export function clockOf(s: unknown): string | null {
  if (typeof s !== "string") return null;
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(s);
  return m ? `${m[1]} ${m[2]}` : null;
}

/** A flight source's JSON, read field by field with optional chaining (each source has its own shape). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- foreign JSON, every field is checked where read
type Raw = Record<string, any>;

const pick = <T,>(...v: (T | null | undefined)[]): T | null => v.find((x) => x !== null && x !== undefined && x !== "") ?? null;

/** Picks, from a list of the same flight number on nearby days, the one that leaves on `date` (local). */
function onDate<T>(list: T[], date: string, depLocal: (f: T) => string | null): T | null {
  return list.find((f) => (depLocal(f) ?? "").startsWith(date)) ?? null;
}

/** FlightAware AeroAPI: GET /flights/{ident} → flights[]. Times are UTC; each airport has its time zone. */
export function fromAeroApi(body: unknown, date: string): Snap | null {
  const list = ((body as { flights?: unknown[] })?.flights ?? []) as Raw[];
  const f = onDate(list, date, (x) => localAt(x.scheduled_out ?? x.scheduled_off, x.origin?.timezone));
  if (!f) return null;
  const dtz = f.origin?.timezone ?? null, atz = f.destination?.timezone ?? null;
  const s = String(f.status ?? "").toLowerCase();
  const status: FlightStatus = f.cancelled ? "canceled" : f.diverted ? "diverted" : f.actual_in ? "arrived" : f.actual_on ? "landed"
    : f.actual_out || f.actual_off || s.includes("en route") ? "departed" : s.includes("delayed") || (f.departure_delay ?? 0) >= 900 ? "delayed" : s ? "scheduled" : "unknown";
  return {
    status, from: f.origin?.code_iata ?? null, to: f.destination?.code_iata ?? null,
    dep_sched: localAt(f.scheduled_out ?? f.scheduled_off, dtz), dep_est: localAt(f.estimated_out ?? f.estimated_off, dtz), dep_act: localAt(f.actual_out ?? f.actual_off, dtz),
    arr_sched: localAt(f.scheduled_in ?? f.scheduled_on, atz), arr_est: localAt(f.estimated_in ?? f.estimated_on, atz), arr_act: localAt(f.actual_in ?? f.actual_on, atz),
    dep_utc: pick(f.actual_out, f.estimated_out, f.scheduled_out, f.scheduled_off), arr_utc: pick(f.actual_in, f.estimated_in, f.scheduled_in, f.scheduled_on),
    dep_terminal: f.terminal_origin ?? null, dep_gate: f.gate_origin ?? null, arr_terminal: f.terminal_destination ?? null, arr_gate: f.gate_destination ?? null,
    baggage: f.baggage_claim ?? null, dep_tz: dtz, arr_tz: atz, ref: f.fa_flight_id ?? null,
  };
}

/** AeroDataBox: GET /flights/number/{ident}/{date} → [ { status, departure: {...}, arrival: {...} } ]. */
export function fromAeroDataBox(body: unknown, date: string): Snap | null {
  const list = (Array.isArray(body) ? body : []) as Raw[];
  const f = onDate(list, date, (x) => clockOf(x.departure?.scheduledTime?.local)) ?? (list.length === 1 ? list[0] : null);
  if (!f) return null;
  const d = f.departure ?? {}, a = f.arrival ?? {};
  const s = String(f.status ?? "").toLowerCase();
  const status: FlightStatus = s.includes("cancel") ? "canceled" : s === "diverted" ? "diverted" : s === "arrived" ? "arrived" : s === "landed" ? "landed"
    : s === "departed" || s === "enroute" ? "departed" : s === "boarding" || s === "gateclosed" ? "boarding" : s === "delayed" ? "delayed" : s === "unknown" || !s ? "unknown" : "scheduled";
  return {
    status, from: d.airport?.iata ?? null, to: a.airport?.iata ?? null,
    dep_sched: clockOf(d.scheduledTime?.local), dep_est: clockOf(d.revisedTime?.local ?? d.predictedTime?.local), dep_act: clockOf(d.runwayTime?.local),
    arr_sched: clockOf(a.scheduledTime?.local), arr_est: clockOf(a.revisedTime?.local ?? a.predictedTime?.local), arr_act: clockOf(a.runwayTime?.local),
    dep_utc: toIso(pick(d.revisedTime?.utc, d.scheduledTime?.utc)), arr_utc: toIso(pick(a.revisedTime?.utc, a.scheduledTime?.utc)),
    dep_terminal: d.terminal ?? null, dep_gate: d.gate ?? null, arr_terminal: a.terminal ?? null, arr_gate: a.gate ?? null, baggage: a.baggageBelt ?? null,
    dep_tz: d.airport?.timeZone ?? null, arr_tz: a.airport?.timeZone ?? null, ref: null,
  };
}

function toIso(s: string | null): string | null {
  if (!s) return null;
  const d = new Date(s.trim().replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Aviationstack: GET /v1/flights → data[]. Its times are the local clock at each airport, though written with
 * "+00:00", so only the clock is taken; the UTC instant is not known from it.
 */
export function fromAviationstack(body: unknown, date: string): Snap | null {
  const list = ((body as { data?: unknown[] })?.data ?? []) as Raw[];
  const f = list.find((x) => x.flight_date === date) ?? onDate(list, date, (x) => clockOf(x.departure?.scheduled));
  if (!f) return null;
  const d = f.departure ?? {}, a = f.arrival ?? {};
  const s = String(f.flight_status ?? "");
  const status: FlightStatus = s === "cancelled" ? "canceled" : s === "diverted" ? "diverted" : s === "landed" ? "landed" : s === "active" ? "departed"
    : s === "incident" ? "unknown" : (d.delay ?? 0) >= 15 ? "delayed" : s === "scheduled" ? "scheduled" : "unknown";
  return {
    status, from: d.iata ?? null, to: a.iata ?? null,
    dep_sched: clockOf(d.scheduled), dep_est: clockOf(d.estimated), dep_act: clockOf(d.actual), arr_sched: clockOf(a.scheduled), arr_est: clockOf(a.estimated), arr_act: clockOf(a.actual),
    dep_utc: null, arr_utc: null, dep_terminal: d.terminal ?? null, dep_gate: d.gate ?? null, arr_terminal: a.terminal ?? null, arr_gate: a.gate ?? null, baggage: a.baggage ?? null,
    dep_tz: d.timezone ?? null, arr_tz: a.timezone ?? null, ref: null,
  };
}

/** What a flight shows: the best departure time known (actual, then estimated, then scheduled). */
export const bestDep = (f: Pick<Snap, "dep_act" | "dep_est" | "dep_sched">) => f.dep_act ?? f.dep_est ?? f.dep_sched;
export const bestArr = (f: Pick<Snap, "arr_act" | "arr_est" | "arr_sched">) => f.arr_act ?? f.arr_est ?? f.arr_sched;

const minutes = (a: string, b: string) => (Date.parse(b.replace(" ", "T") + ":00Z") - Date.parse(a.replace(" ", "T") + ":00Z")) / 60_000;

export type Change = { kind: "status" | "dep_time" | "arr_time" | "dep_gate" | "dep_terminal" | "arr_terminal"; before: string | null; after: string | null; tell: boolean };

/**
 * The changes between what we knew and what the data says now. `tell` marks the ones travelers are told about: a
 * cancellation or diversion, a departure moved by 15 minutes or more, a new gate or terminal. Landing on time and
 * small moves are kept on the file without a message.
 */
export function diffFlight(old: Partial<Omit<Snap, "status">> & { status: string }, now: Snap): Change[] {
  const out: Change[] = [];
  if (now.status !== old.status && now.status !== "unknown") {
    const tell = now.status === "canceled" || now.status === "diverted" || (now.status === "delayed" && old.status !== "delayed");
    out.push({ kind: "status", before: old.status, after: now.status, tell });
  }
  const oldDep = old.dep_est ?? old.dep_sched ?? null, newDep = now.dep_est ?? now.dep_sched;
  if (newDep && oldDep && newDep !== oldDep && !now.dep_act) {
    out.push({ kind: "dep_time", before: oldDep, after: newDep, tell: Math.abs(minutes(oldDep, newDep)) >= 15 });
  }
  const oldArr = old.arr_est ?? old.arr_sched ?? null, newArr = now.arr_est ?? now.arr_sched;
  if (newArr && oldArr && newArr !== oldArr && !now.arr_act && Math.abs(minutes(oldArr, newArr)) >= 15) out.push({ kind: "arr_time", before: oldArr, after: newArr, tell: false });
  if (now.dep_gate && now.dep_gate !== (old.dep_gate ?? null)) out.push({ kind: "dep_gate", before: old.dep_gate ?? null, after: now.dep_gate, tell: true });
  if (now.dep_terminal && old.dep_terminal && now.dep_terminal !== old.dep_terminal) out.push({ kind: "dep_terminal", before: old.dep_terminal, after: now.dep_terminal, tell: true });
  if (now.arr_terminal && old.arr_terminal && now.arr_terminal !== old.arr_terminal) out.push({ kind: "arr_terminal", before: old.arr_terminal, after: now.arr_terminal, tell: false });
  return out;
}

/**
 * When to look at a flight again. Far away: once a day (the sources mostly know a flight two days ahead); in the
 * last two days every hour; in the last six hours and while it flies, every 10 minutes (30 with a push alert, which
 * tells us at once); after it lands, never.
 */
export function nextCheck(f: { status: string; dep_utc: string | null; dep_date: string; dep_time: string | null; arr_utc: string | null; alert: boolean }, now: Date): Date | null {
  if (f.status === "arrived" || f.status === "canceled") return null;
  if (f.status === "landed") return f.arr_utc && now.getTime() - Date.parse(f.arr_utc) > 3_600_000 ? null : new Date(now.getTime() + 30 * 60_000);
  const dep = f.dep_utc ? Date.parse(f.dep_utc) : Date.parse(`${f.dep_date}T${f.dep_time ?? "12:00"}:00Z`) - 2 * 3_600_000;
  const left = dep - now.getTime();
  if (f.status === "departed" || f.status === "diverted") return new Date(now.getTime() + (f.alert ? 30 : 15) * 60_000);
  if (left < -12 * 3_600_000) return null;
  if (left < 6 * 3_600_000) return new Date(now.getTime() + (f.alert ? 30 : 10) * 60_000);
  if (left < 48 * 3_600_000) return new Date(now.getTime() + 60 * 60_000);
  if (left < 14 * 86_400_000) return new Date(now.getTime() + 12 * 3_600_000);
  return new Date(now.getTime() + 24 * 3_600_000);
}

// ---- The account ----

export const LEDGER_KINDS = ["charge", "payment", "refund"] as const;
export const PAY_METHODS = ["cash", "transfer", "card", "bit", "check", "other"] as const;
export type LedgerInput = { kind: (typeof LEDGER_KINDS)[number]; amount: number; method: string | null; date: string; reference: string | null; note: string | null; trip: string | null };

export function cleanLedger(p: Record<string, unknown>): { ok: true; row: LedgerInput } | { ok: false; error: string } {
  const kind = (LEDGER_KINDS as readonly string[]).includes(String(p.kind)) ? (p.kind as LedgerInput["kind"]) : null;
  if (!kind) return { ok: false, error: "bad_kind" };
  const amount = parseMoney(p.amount);
  if (amount === "bad" || !amount) return { ok: false, error: "bad_amount" };
  const date = dateOf(p.date);
  if (!date || date === "bad") return { ok: false, error: "bad_date" };
  const method = kind === "charge" ? null : (PAY_METHODS as readonly string[]).includes(String(p.method)) ? String(p.method) : "other";
  return { ok: true, row: { kind, amount, method, date, reference: text(p.reference, 40), note: text(p.note, 200), trip: typeof p.trip === "string" && p.trip ? p.trip : null } };
}

/** The client's balance: charges minus payments plus refunds (positive: the client owes). */
export function balanceOf(rows: { kind: string; amount: number; voided: string | null }[]): { charged: number; paid: number; balance: number } {
  let charged = 0, paid = 0;
  for (const r of rows) {
    if (r.voided) continue;
    if (r.kind === "charge") charged += r.amount;
    else if (r.kind === "payment") paid += r.amount;
    else if (r.kind === "refund") paid -= r.amount;
  }
  return { charged, paid, balance: charged - paid };
}

export function shekels(agorot: number | null): string {
  if (agorot == null) return "—";
  const n = agorot / 100;
  return `${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })} ₪`;
}

// ---- Words ----

const WORDS = {
  he: {
    status: { scheduled: "בזמן", delayed: "מתעכבת", boarding: "עלייה למטוס", departed: "המריאה", landed: "נחתה", arrived: "הגיעה לשער", canceled: "בוטלה", diverted: "הוסטה", unknown: "אין נתונים" } as Record<string, string>,
    changed: {
      canceled: "{flight} ל{to} בוטלה. הסוכנות תחזור אליכם עם פתרון.",
      diverted: "{flight} הוסטה מנמל היעד. נעדכן כשנדע יותר.",
      delayed: "{flight} ל{to} מתעכבת: יציאה משוערת {time} (במקום {was}).",
      dep_time: "{flight} ל{to}: שעת היציאה השתנתה ל־{time} (במקום {was}).",
      dep_gate: "{flight}: היציאה משער {gate}.",
      dep_terminal: "{flight}: היציאה מטרמינל {terminal} (במקום {was}).",
    },
    gate: "שער", terminal: "טרמינל", flightStatus: "מצב הטיסה",
    relation: { self: "הלקוח", spouse: "בן/בת זוג", child: "ילד/ה", parent: "הורה", sibling: "אח/ות", other: "אחר" } as Record<string, string>,
  },
  ar: {
    status: { scheduled: "في الموعد", delayed: "متأخرة", boarding: "الصعود", departed: "أقلعت", landed: "هبطت", arrived: "وصلت إلى البوابة", canceled: "أُلغيت", diverted: "حُوّلت", unknown: "لا معطيات" } as Record<string, string>,
    changed: {
      canceled: "رحلة {flight} إلى {to} أُلغيت. ستتواصل معكم الوكالة بحل.",
      diverted: "رحلة {flight} حُوّلت عن مطار الوصول. سنعلمكم عند معرفة المزيد.",
      delayed: "رحلة {flight} إلى {to} متأخرة: الإقلاع المتوقع {time} (بدل {was}).",
      dep_time: "رحلة {flight} إلى {to}: تغيّر موعد الإقلاع إلى {time} (بدل {was}).",
      dep_gate: "رحلة {flight}: الصعود من البوابة {gate}.",
      dep_terminal: "رحلة {flight}: الإقلاع من المبنى {terminal} (بدل {was}).",
    },
    gate: "بوابة", terminal: "مبنى", flightStatus: "حالة الرحلة",
    relation: { self: "العميل", spouse: "الزوج/ة", child: "ابن/ة", parent: "أحد الوالدين", sibling: "أخ/ت", other: "آخر" } as Record<string, string>,
  },
  en: {
    status: { scheduled: "On time", delayed: "Delayed", boarding: "Boarding", departed: "Departed", landed: "Landed", arrived: "At the gate", canceled: "Canceled", diverted: "Diverted", unknown: "No data" } as Record<string, string>,
    changed: {
      canceled: "Flight {flight} to {to} is canceled. The agency will get back to you with a solution.",
      diverted: "Flight {flight} was diverted. We'll update you as soon as we know more.",
      delayed: "Flight {flight} to {to} is delayed: estimated departure {time} (was {was}).",
      dep_time: "Flight {flight} to {to}: departure time changed to {time} (was {was}).",
      dep_gate: "Flight {flight}: departure from gate {gate}.",
      dep_terminal: "Flight {flight}: departure from terminal {terminal} (was {was}).",
    },
    gate: "Gate", terminal: "Terminal", flightStatus: "Flight status",
    relation: { self: "Client", spouse: "Spouse", child: "Child", parent: "Parent", sibling: "Sibling", other: "Other" } as Record<string, string>,
  },
};

export function crmWords(lang: string) {
  return WORDS[langOf(lang)];
}

/** "2026-06-14 07:55" → "07:55" on the same day as `day`, else "15.06 07:55". */
export function shortClock(local: string | null, day?: string | null): string {
  if (!local) return "";
  const [d, t] = local.split(" ");
  if (!day || d === day) return t;
  const [, m, dd] = d.split("-");
  return `${dd}.${m} ${t}`;
}

/** The message travelers get about a change (null for changes kept on the file only). */
export function changeText(c: Change, f: { ident: string; to_code: string | null; dep_date: string }, dest: string, lang: string): string | null {
  if (!c.tell) return null;
  const w = crmWords(lang).changed;
  const fill = (s: string) => s
    .replace("{flight}", f.ident).replace("{to}", dest || f.to_code || "")
    .replace("{time}", shortClock(c.after, f.dep_date)).replace("{was}", shortClock(c.before, f.dep_date) || "—")
    .replace("{gate}", c.after ?? "").replace("{terminal}", c.after ?? "");
  if (c.kind === "status") {
    if (c.after === "canceled") return fill(w.canceled);
    if (c.after === "diverted") return fill(w.diverted);
    // Any other new status ("delayed", "departed"…) in a few words: the flight and what it is now.
    return `${f.ident}: ${crmWords(lang).status[c.after ?? ""] ?? c.after}`;
  }
  if (c.kind === "dep_time") return fill(w.dep_time);
  if (c.kind === "dep_gate") return fill(w.dep_gate);
  if (c.kind === "dep_terminal") return fill(w.dep_terminal);
  return null;
}
