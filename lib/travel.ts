// Perkly Travel: the travel card's rules, the same on the server, the agency's screens and the tests.
// A trip has an outbound flight and an optional flight back; each passenger gets their own card.
import { israelTime } from "./appointment.ts";

export type TravelLang = "he" | "ar" | "en";

export type Trip = {
  id: string;
  ref: string | null;
  dest: string;
  out_flight: string | null;
  out_from: string | null;
  out_to: string | null;
  out_date: string;
  out_time: string | null;
  ret_flight: string | null;
  ret_from: string | null;
  ret_to: string | null;
  ret_date: string | null;
  ret_time: string | null;
  hotel: string | null;
  notes: string | null;
  file: string | null;
};

export type Leg = { kind: "out" | "ret"; flight: string | null; from: string | null; to: string | null; date: string; time: string | null };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;
const CODE = /^[A-Za-z]{3}$/;
const FLIGHT = /^[A-Za-z0-9]{2}\s?\d{1,4}[A-Za-z]?$/;

/** Text up to `max` characters, trimmed; null when empty. */
function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

export const PASSENGERS_MAX = 12;

export type TripInput = Omit<Trip, "id" | "file">;
export type PassengerInput = { id?: string; name: string; email: string | null };

/** A trip from the agency's form, or the first problem found (a code the screen shows in words). */
export function cleanTrip(p: Record<string, unknown>): { ok: true; trip: TripInput } | { ok: false; error: string } {
  const dest = text(p.dest, 60);
  if (!dest) return { ok: false, error: "dest_required" };
  const out_date = typeof p.out_date === "string" && DATE.test(p.out_date) ? p.out_date : null;
  if (!out_date) return { ok: false, error: "out_date_required" };
  const timeOf = (v: unknown) => (typeof v === "string" && TIME.test(v.trim()) ? v.trim().padStart(5, "0") : null);
  const codeOf = (v: unknown) => (typeof v === "string" && CODE.test(v.trim()) ? v.trim().toUpperCase() : null);
  const flightOf = (v: unknown) => (typeof v === "string" && FLIGHT.test(v.trim()) ? v.trim().toUpperCase().replace(/\s+/, " ") : null);
  for (const [k, ok] of [["out_time", timeOf], ["ret_time", timeOf], ["out_from", codeOf], ["out_to", codeOf], ["ret_from", codeOf], ["ret_to", codeOf], ["out_flight", flightOf], ["ret_flight", flightOf]] as const) {
    if (typeof p[k] === "string" && (p[k] as string).trim() && !ok(p[k])) return { ok: false, error: `bad_${k}` };
  }
  const ret_date = typeof p.ret_date === "string" && p.ret_date ? (DATE.test(p.ret_date) ? p.ret_date : "bad") : null;
  if (ret_date === "bad") return { ok: false, error: "bad_ret_date" };
  if (ret_date && ret_date < out_date) return { ok: false, error: "ret_before_out" };
  return {
    ok: true,
    trip: {
      ref: text(p.ref, 40), dest,
      out_flight: flightOf(p.out_flight), out_from: codeOf(p.out_from), out_to: codeOf(p.out_to), out_date, out_time: timeOf(p.out_time),
      ret_flight: ret_date ? flightOf(p.ret_flight) : null, ret_from: ret_date ? codeOf(p.ret_from) : null, ret_to: ret_date ? codeOf(p.ret_to) : null,
      ret_date, ret_time: ret_date ? timeOf(p.ret_time) : null,
      hotel: text(p.hotel, 120), notes: text(p.notes, 600),
    },
  };
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

/** The passengers from the form: a name each (an email if given). At least one, at most PASSENGERS_MAX. */
export function cleanPassengers(v: unknown): { ok: true; list: PassengerInput[] } | { ok: false; error: string } {
  if (!Array.isArray(v)) return { ok: false, error: "passengers_required" };
  const list: PassengerInput[] = [];
  for (const raw of v) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const name = text(r.name, 60);
    const emailRaw = typeof r.email === "string" ? r.email.trim().toLowerCase() : "";
    if (!name && !emailRaw) continue;
    if (!name) return { ok: false, error: "passenger_name_required" };
    if (emailRaw && !EMAIL.test(emailRaw)) return { ok: false, error: "bad_email" };
    list.push({ ...(typeof r.id === "string" && r.id ? { id: r.id } : {}), name, email: emailRaw || null });
  }
  if (!list.length) return { ok: false, error: "passengers_required" };
  if (list.length > PASSENGERS_MAX) return { ok: false, error: "too_many_passengers" };
  return { ok: true, list };
}

/** The two flights of a trip (the second only when there is a flight back). */
export function legs(t: Trip): Leg[] {
  const out: Leg = { kind: "out", flight: t.out_flight, from: t.out_from, to: t.out_to, date: t.out_date, time: t.out_time };
  return t.ret_date ? [out, { kind: "ret", flight: t.ret_flight, from: t.ret_from, to: t.ret_to, date: t.ret_date, time: t.ret_time }] : [out];
}

/** When a flight leaves (Israel time; a time abroad is taken as Israel time). A flight with no time: 09:00. */
export function legTime(l: Leg): Date | null {
  return israelTime(l.date, l.time ?? "09:00");
}

/** The flight the card shows now: the outbound one until 3 hours after it leaves, then the flight back. */
export function currentLeg(t: Trip, now: Date): Leg {
  const [out, ret] = legs(t);
  const left = legTime(out);
  return ret && left && now.getTime() > left.getTime() + 3 * 3_600_000 ? ret : out;
}

/** The last day of the trip (the return date, else the departure date). */
export function tripEnd(t: Pick<Trip, "out_date" | "ret_date">): string {
  return t.ret_date ?? t.out_date;
}

/** The PDF is deleted this many days after the trip ends. */
export const FILE_KEEP_DAYS = 30;

const W = {
  he: { out: "טיסה הלוך", ret: "טיסה חזור", flight: "טיסה", date: "תאריך", time: "שעה", dest: "יעד", passenger: "נוסע/ת", hotel: "מלון", phone: "טלפון הסוכנות", details: "כרטיסייה ופרטים", trip: "הנסיעה שלך", none: "—" },
  ar: { out: "رحلة الذهاب", ret: "رحلة العودة", flight: "الرحلة", date: "التاريخ", time: "الساعة", dest: "الوجهة", passenger: "المسافر", hotel: "الفندق", phone: "هاتف الوكالة", details: "التذاكر والتفاصيل", trip: "رحلتك", none: "—" },
  en: { out: "Outbound", ret: "Return", flight: "Flight", date: "Date", time: "Time", dest: "Destination", passenger: "Passenger", hotel: "Hotel", phone: "Agency phone", details: "Tickets and details", trip: "Your trip", none: "—" },
} as const;

export function travelWords(lang: string) {
  return W[lang === "ar" ? "ar" : lang === "en" ? "en" : "he"];
}

/** A date as "20.12.2026" (the same in every language). */
export function showDate(d: string): string {
  const [y, m, day] = d.split("-");
  return `${day}.${m}.${y}`;
}

/** The front of the card in one line (the web card, the Google pass and the lock screen): the current flight. */
export function travelFace(t: Trip, lang: string, now: Date): { label: string; value: string; sub: string } {
  const w = travelWords(lang);
  const leg = currentLeg(t, now);
  const route = leg.from && leg.to ? `${leg.from} → ${leg.to}` : t.dest;
  return {
    label: leg.kind === "out" ? w.out : w.ret,
    value: `${showDate(leg.date)}${leg.time ? ` · ${leg.time}` : ""}`,
    sub: [leg.flight, route].filter(Boolean).join(" · "),
  };
}

// ---- Reminders ----

export type Reminder = { id: string; anchor: "out" | "ret"; days: number | null; at: string | null; hours: number | null; text: string; email: number; active: number };

/**
 * When a reminder goes out for a trip: `hours` before the flight, or `days` from the departure (or return) date at
 * the time of day `at`. Null when the trip has no such flight.
 */
export function reminderTime(r: Pick<Reminder, "anchor" | "days" | "at" | "hours">, t: Trip): Date | null {
  const leg = legs(t).find((l) => l.kind === r.anchor);
  if (!leg) return null;
  if (r.hours != null) {
    const left = legTime(leg);
    return left ? new Date(left.getTime() - r.hours * 3_600_000) : null;
  }
  const base = israelTime(leg.date, r.at ?? "10:00");
  return base ? new Date(base.getTime() + (r.days ?? 0) * 86_400_000) : null;
}

/** A reminder is sent while its time has come and is at most this old (a trip added late doesn't get old ones). */
export const REMINDER_WINDOW_MS = 6 * 3_600_000;

/** A reminder's or message's text for one passenger: {name}, {dest}, {flight}, {date}, {time}, {agency}. */
export function fillTravelText(tpl: string, v: { name: string; agency: string; t: Trip; leg?: Leg }): string {
  const leg = v.leg ?? legs(v.t)[0];
  const first = v.name.split(" ")[0];
  return tpl
    .replace(/\{name\}/g, first)
    .replace(/\{dest\}/g, v.t.dest)
    .replace(/\{flight\}/g, leg.flight ?? "")
    .replace(/\{date\}/g, showDate(leg.date))
    .replace(/\{time\}/g, leg.time ?? "")
    .replace(/\{agency\}/g, v.agency)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

/** The reminders a new agency starts with (it can change, switch off or add to them). */
export function defaultReminders(lang: string): Omit<Reminder, "id" | "active">[] {
  const l = lang === "ar" ? "ar" : lang === "en" ? "en" : "he";
  const T = {
    he: [
      "{name}, בעוד שבוע טסים ל{dest}. כדאי לבדוק שהדרכון בתוקף לפחות חצי שנה מיום החזרה.",
      "{name}, מחר טסים ל{dest}: טיסה {flight} ב־{time}. כדאי לעשות צ׳ק־אין באתר חברת התעופה.",
      "{name}, הטיסה ל{dest} בעוד 3 שעות. מומלץ להיות בשדה עכשיו. נסיעה טובה!",
      "{name}, מחר חוזרים: טיסה {flight} ב־{time}. כדאי לעשות צ׳ק־אין לטיסה חזור.",
    ],
    ar: [
      "{name}، بعد أسبوع تسافرون إلى {dest}. تأكدوا أن جواز السفر صالح ستة أشهر على الأقل بعد العودة.",
      "{name}، غداً تسافرون إلى {dest}: رحلة {flight} الساعة {time}. يُستحسن إجراء تسجيل الوصول في موقع شركة الطيران.",
      "{name}، الرحلة إلى {dest} بعد 3 ساعات. يُنصح بالتواجد في المطار الآن. رحلة سعيدة!",
      "{name}، غداً تعودون: رحلة {flight} الساعة {time}. يُستحسن إجراء تسجيل الوصول لرحلة العودة.",
    ],
    en: [
      "{name}, you fly to {dest} in a week. Check that your passport is valid for at least six months after you return.",
      "{name}, you fly to {dest} tomorrow: flight {flight} at {time}. Check in on the airline's website.",
      "{name}, your flight to {dest} leaves in 3 hours. You should be at the airport now. Have a good trip!",
      "{name}, you fly back tomorrow: flight {flight} at {time}. Check in for the flight back.",
    ],
  }[l];
  return [
    { anchor: "out", days: -7, at: "10:00", hours: null, text: T[0], email: 1 },
    { anchor: "out", days: -1, at: "10:00", hours: null, text: T[1], email: 1 },
    { anchor: "out", days: null, at: null, hours: 3, text: T[2], email: 0 },
    { anchor: "ret", days: -1, at: "10:00", hours: null, text: T[3], email: 0 },
  ];
}

/** A reminder from the agency's form, or the problem. */
export function cleanReminder(p: Record<string, unknown>): { ok: true; r: Omit<Reminder, "id"> } | { ok: false; error: string } {
  const anchor = p.anchor === "ret" ? "ret" : p.anchor === "out" ? "out" : null;
  if (!anchor) return { ok: false, error: "bad_anchor" };
  const t = text(p.text, 300);
  if (!t) return { ok: false, error: "text_required" };
  const byHours = p.hours !== undefined && p.hours !== null && p.hours !== "";
  if (byHours) {
    const h = Number(p.hours);
    if (!Number.isInteger(h) || h < 1 || h > 72) return { ok: false, error: "bad_hours" };
    return { ok: true, r: { anchor, days: null, at: null, hours: h, text: t, email: p.email ? 1 : 0, active: p.active === false ? 0 : 1 } };
  }
  const d = Number(p.days);
  if (!Number.isInteger(d) || d < -60 || d > 60) return { ok: false, error: "bad_days" };
  const at = typeof p.at === "string" && TIME.test(p.at) ? p.at.padStart(5, "0") : null;
  if (!at) return { ok: false, error: "bad_at" };
  return { ok: true, r: { anchor, days: d, at, hours: null, text: t, email: p.email ? 1 : 0, active: p.active === false ? 0 : 1 } };
}

// ---- Messages to a group ----

/** Which travelers a message goes to: everyone, or those matching each filled field. */
export type TravelFilter = { flight?: string; out_date?: string; ret_date?: string; dest?: string };

export function cleanFilter(p: unknown): TravelFilter {
  const f: TravelFilter = {};
  if (!p || typeof p !== "object") return f;
  const r = p as Record<string, unknown>;
  const flight = text(r.flight, 12);
  if (flight) f.flight = flight.toUpperCase().replace(/\s+/g, "");
  if (typeof r.out_date === "string" && DATE.test(r.out_date)) f.out_date = r.out_date;
  if (typeof r.ret_date === "string" && DATE.test(r.ret_date)) f.ret_date = r.ret_date;
  const dest = text(r.dest, 60);
  if (dest) f.dest = dest;
  return f;
}

/** Whether a trip is in the group. Flights match either leg; the destination matches ignoring case. */
export function tripMatches(t: Trip, f: TravelFilter): boolean {
  const flat = (s: string | null) => (s ?? "").toUpperCase().replace(/\s+/g, "");
  if (f.flight && flat(t.out_flight) !== f.flight && flat(t.ret_flight) !== f.flight) return false;
  if (f.out_date && t.out_date !== f.out_date) return false;
  if (f.ret_date && t.ret_date !== f.ret_date) return false;
  if (f.dest && t.dest.trim().toLowerCase() !== f.dest.trim().toLowerCase()) return false;
  return true;
}
