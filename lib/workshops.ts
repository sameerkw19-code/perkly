// Perkly Workshops: the rules of classes and workshops, the same on the server, the business's screens and the tests.
// A group meets on fixed weekdays (or on dates added by hand); each participant gets a card with the next session,
// their attendance, the sessions left and the next payment date. Imports with .ts, so tests can load it.
import { israelTime } from "./appointment.ts";

export type WsLang = "he" | "ar" | "en";

export type Group = {
  id: string;
  name: string;
  teacher: string | null;
  place: string | null;
  /** Weekdays, Sunday = 0, as "0,3". Empty: sessions are added by hand. */
  days: string;
  time: string;
  minutes: number;
  start_date: string;
  end_date: string | null;
  sessions_total: number | null;
  price: string | null;
  /** The class ("חוג") this group is one of: groups of the same class meet on other days or hours. */
  course: string | null;
  /** The instructor (ws_staff id) who teaches the group. */
  staff: string | null;
};

export type Session = { id: string; grp: string; date: string; time: string; starts_at: string; place: string | null; note: string | null; source: string; canceled: string | null };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

/** Text up to `max` characters, trimmed; null when empty. */
function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

export const timeOf = (v: unknown): string | null => (typeof v === "string" && TIME.test(v.trim()) ? v.trim().padStart(5, "0") : null);
export const dateOf = (v: unknown): string | null => (typeof v === "string" && DATE.test(v) ? v : null);

/** Weekdays from the form ([0, 3] or "0,3"): distinct, sorted, 0..6. */
export function cleanDays(v: unknown): number[] {
  const list = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  return [...new Set(list.filter((x) => x !== "" && x !== null).map((x) => Number(x)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b);
}

export type GroupInput = Omit<Group, "id">;

/** A group from the business's form, or the first problem found (a code the screen shows in words). */
export function cleanGroup(p: Record<string, unknown>): { ok: true; group: GroupInput } | { ok: false; error: string } {
  const name = text(p.name, 60);
  if (!name) return { ok: false, error: "name_required" };
  const time = timeOf(p.time);
  if (!time) return { ok: false, error: "bad_time" };
  const start_date = dateOf(p.start_date);
  if (!start_date) return { ok: false, error: "start_required" };
  const end_date = typeof p.end_date === "string" && p.end_date ? dateOf(p.end_date) ?? "bad" : null;
  if (end_date === "bad") return { ok: false, error: "bad_end" };
  if (end_date && end_date < start_date) return { ok: false, error: "end_before_start" };
  const minutes = p.minutes === undefined || p.minutes === "" ? 60 : Number(p.minutes);
  if (!Number.isInteger(minutes) || minutes < 10 || minutes > 600) return { ok: false, error: "bad_minutes" };
  const total = p.sessions_total === undefined || p.sessions_total === null || p.sessions_total === "" ? null : Number(p.sessions_total);
  if (total !== null && (!Number.isInteger(total) || total < 1 || total > 300)) return { ok: false, error: "bad_total" };
  const days = cleanDays(p.days);
  return {
    ok: true,
    group: {
      name, teacher: text(p.teacher, 60), place: text(p.place, 80), days: days.join(","), time, minutes, start_date, end_date, sessions_total: total, price: text(p.price, 60),
      course: text(p.course, 60), staff: typeof p.staff === "string" && p.staff ? p.staff.slice(0, 64) : null,
    },
  };
}

export const PARTICIPANTS_MAX = 80;

// ---- The team ----

/** An instructor or coach. Groups point at them; the weekly calendar shows their hours in their color. */
export type Staff = { id: string; name: string; phone: string | null; role: string | null; color: string };

/** Calendar colors, given in turn to new team members (the business can pick another). */
export const STAFF_COLORS = ["#7C5CFF", "#0EA5A4", "#F97316", "#E11D48", "#2563EB", "#16A34A", "#CA8A04", "#9333EA", "#0891B2", "#DB2777"];

/** A team member from the business's form, or the first problem found. */
export function cleanStaff(p: Record<string, unknown>, used: string[] = []): { ok: true; staff: Omit<Staff, "id"> } | { ok: false; error: string } {
  const name = text(p.name, 60);
  if (!name) return { ok: false, error: "staff_name_required" };
  const phone = typeof p.phone === "string" ? p.phone.replace(/[^\d+]/g, "").slice(0, 16) : "";
  if (phone && phone.replace(/\D/g, "").length < 9) return { ok: false, error: "bad_phone" };
  const color = typeof p.color === "string" && /^#[0-9a-fA-F]{6}$/.test(p.color)
    ? p.color.toUpperCase()
    : STAFF_COLORS.find((c) => !used.includes(c)) ?? STAFF_COLORS[used.length % STAFF_COLORS.length];
  return { ok: true, staff: { name, phone: phone || null, role: text(p.role, 30), color } };
}

/** Who a message goes to: everyone, one group, every group of a class, or every group an instructor teaches. */
export type Audience = { kind: "all" } | { kind: "group"; id: string } | { kind: "course"; name: string } | { kind: "staff"; id: string };

/** The audience from a request ({ to: "group", id } / { to: "course", name } / { to: "staff", id }; old screens send { group }). */
export function audienceOf(b: Record<string, unknown>): Audience | null {
  const to = typeof b.to === "string" ? b.to : b.group ? "group" : "all";
  const id = typeof b.id === "string" ? b.id : typeof b.group === "string" ? b.group : "";
  if (to === "all") return { kind: "all" };
  if (to === "group") return id ? { kind: "group", id } : null;
  if (to === "staff") return id ? { kind: "staff", id } : null;
  if (to === "course") {
    const name = text(b.name, 60);
    return name ? { kind: "course", name } : null;
  }
  return null;
}

/** The Sunday that starts the week of a date (weeks in Israel start on Sunday). */
export function weekStart(date: string): string {
  return plusDays(date, -weekday(date));
}

/** "17:00" + 90 minutes = "18:30" (the same day; the calendar shows where a session ends). */
export function endTime(time: string, minutes: number): string {
  const [h, m] = time.split(":").map(Number);
  const t = Math.min(h * 60 + m + minutes, 24 * 60 - 1);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** An instructor's week from their groups' regular schedules: hours per week, and one line per group. */
export function staffWeek(groups: Pick<Group, "days" | "time" | "minutes">[]): { hours: number; meetings: number } {
  let minutes = 0;
  let meetings = 0;
  for (const g of groups) {
    const n = cleanDays(g.days).length;
    meetings += n;
    minutes += n * g.minutes;
  }
  return { hours: Math.round((minutes / 60) * 10) / 10, meetings };
}

export type ParticipantInput = { id?: string; name: string; contact: string | null; phone: string | null; email: string | null };

/** The participants from the form: a name each; a contact (a parent), phone and email if given. */
export function cleanParticipants(v: unknown): { ok: true; list: ParticipantInput[] } | { ok: false; error: string } {
  if (!Array.isArray(v)) return { ok: true, list: [] };
  const list: ParticipantInput[] = [];
  for (const raw of v) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const name = text(r.name, 60);
    const contact = text(r.contact, 60);
    const phone = typeof r.phone === "string" ? r.phone.replace(/[^\d+]/g, "").slice(0, 16) : "";
    const email = typeof r.email === "string" ? r.email.trim().toLowerCase() : "";
    if (!name && !contact && !phone && !email) continue;
    if (!name) return { ok: false, error: "participant_name_required" };
    if (email && !EMAIL.test(email)) return { ok: false, error: "bad_email" };
    if (phone && phone.replace(/\D/g, "").length < 9) return { ok: false, error: "bad_phone" };
    list.push({ ...(typeof r.id === "string" && r.id ? { id: r.id } : {}), name, contact, phone: phone || null, email: email || null });
  }
  if (list.length > PARTICIPANTS_MAX) return { ok: false, error: "too_many_participants" };
  return { ok: true, list };
}

// ---- The schedule ----

/** "2026-12-13" + n days. */
export function plusDays(date: string, n: number): string {
  return new Date(Date.parse(date + "T12:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
}

/** Weekday of a date, Sunday = 0. */
export function weekday(date: string): number {
  return new Date(date + "T12:00:00Z").getUTCDay();
}

/** Regular meetings scheduled ahead of today, for a group with no end date. */
export const AHEAD_WEEKS = 12;

/**
 * The dates of a group's regular meetings from its schedule: on its weekdays from the start date, until its end date,
 * `until` (the furthest day to plan), or after `sessions_total` meetings, whichever comes first.
 */
export function scheduleDates(g: Pick<Group, "days" | "start_date" | "end_date" | "sessions_total">, until: string): string[] {
  const days = cleanDays(g.days);
  if (!days.length) return [];
  const last = g.end_date && g.end_date < until ? g.end_date : until;
  const out: string[] = [];
  for (let d = g.start_date; d <= last && out.length < (g.sessions_total ?? 400); d = plusDays(d, 1)) {
    if (days.includes(weekday(d))) out.push(d);
  }
  return out;
}

/** When a meeting starts (Israel time). */
export function sessionStart(date: string, time: string): Date | null {
  return israelTime(date, time);
}

// ---- The card ----

/** What the card knows about one participant (read by the server). */
export type WsState = {
  group: string | null;
  next: { date: string; time: string; place: string | null } | null;
  /** Sessions held so far (since they joined, not canceled) and the ones they were marked present at. */
  held: number;
  present: number;
  /** Meetings still ahead (null for an ongoing class with no end). */
  left: number | null;
  /** The legacy class card: lessons marked this month. */
  month: number;
  due: string | null;
};

const W = {
  he: {
    next: "המפגש הבא", none: "אין מפגש קרוב", attend: "נוכחות {p} מתוך {h}", left: "נשארו {n} מפגשים", leftOne: "נשאר מפגש אחד", ended: "הקורס הסתיים",
    pay: "תשלום הבא: {d}", month: "שיעורים החודש", noPay: "תאריך התשלום ייקבע בעסק",
    days: ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"], dayWord: "יום", group: "קבוצה", teacher: "מדריך/ה", place: "מקום", price: "מחיר", attendance: "נוכחות", schedule: "מפגשים",
    msg: "הודעה מהקבוצה", canceled: "בוטל", payment: "תשלום",
  },
  ar: {
    next: "اللقاء القادم", none: "لا يوجد لقاء قريب", attend: "الحضور {p} من {h}", left: "بقي {n} لقاءات", leftOne: "بقي لقاء واحد", ended: "انتهت الدورة",
    pay: "الدفعة القادمة: {d}", month: "دروس هذا الشهر", noPay: "يحدد المشروع موعد الدفع",
    days: ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"], dayWord: "", group: "المجموعة", teacher: "المدرب/ة", place: "المكان", price: "السعر", attendance: "الحضور", schedule: "اللقاءات",
    msg: "رسالة من المجموعة", canceled: "أُلغي", payment: "الدفع",
  },
  en: {
    next: "Next session", none: "No session coming up", attend: "Attended {p} of {h}", left: "{n} sessions left", leftOne: "1 session left", ended: "The course has ended",
    pay: "Next payment: {d}", month: "Lessons this month", noPay: "The business sets the payment date",
    days: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], dayWord: "", group: "Group", teacher: "Teacher", place: "Place", price: "Price", attendance: "Attendance", schedule: "Sessions",
    msg: "Message from the group", canceled: "Canceled", payment: "Payment",
  },
} as const;

export function wsWords(lang: string) {
  return W[lang === "ar" ? "ar" : lang === "en" ? "en" : "he"];
}

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

/** "יום ג׳ 16.12" / "Tue 16.12": a meeting's day and date (the year when it isn't this year's). */
export function dayDate(date: string, lang: string, today?: string): string {
  const w = wsWords(lang);
  const [y, m, d] = date.split("-").map(Number);
  const dm = today && today.slice(0, 4) === String(y) ? `${d}.${m}` : `${d}.${m}.${y}`;
  return [w.dayWord, w.days[weekday(date)], dm].filter(Boolean).join(" ");
}

/** "ימים א׳, ד׳ · 17:00": the regular schedule in short. */
export function scheduleLine(g: Pick<Group, "days" | "time">, lang: string): string {
  const w = wsWords(lang);
  const days = cleanDays(g.days);
  return days.length ? `${days.map((d) => w.days[d]).join(", ")} · ${g.time}` : g.time;
}

/** The front of the card (the web card, the Apple pass and the Google pass). */
export function wsFace(s: WsState, lang: string, today: string): { label: string; value: string; sub: string } {
  const w = wsWords(lang);
  const pay = s.due ? fill(w.pay, { d: shortDay(s.due, today) }) : "";
  if (!s.group) {
    // A participant not in a group yet (the class card from before): lessons this month and the payment date.
    return { label: w.month, value: String(s.month), sub: pay || w.noPay };
  }
  const sub = [
    s.held ? fill(w.attend, { p: s.present, h: s.held }) : "",
    s.left === null ? "" : s.left === 0 ? w.ended : s.left === 1 ? w.leftOne : fill(w.left, { n: s.left }),
    pay,
  ].filter(Boolean).join(" · ");
  if (!s.next) return { label: s.group.slice(0, 30), value: w.none, sub };
  return { label: s.group.slice(0, 30), value: `${dayDate(s.next.date, lang, today)} · ${s.next.time}`, sub };
}

function shortDay(date: string, today: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return today.slice(0, 4) === String(y) ? `${d}.${m}` : `${d}.${m}.${y}`;
}

/** A sample card for the design screens and the product page. */
export function sampleWsState(today: string, lang: string): WsState {
  return {
    group: lang === "ar" ? "جودو للصغار" : lang === "en" ? "Kids judo" : "ג׳ודו לילדים",
    next: { date: plusDays(today, 2), time: "17:00", place: null },
    held: 9, present: 8, left: 5, month: 6, due: plusDays(today, 12),
  };
}

// ---- Reminders before a session ----

export type Reminder = { id: string; days: number | null; at: string | null; hours: number | null; text: string; email: number; active: number };

/** When a reminder goes out for a session: `hours` before it, or `days` from its date at the time of day `at`. */
export function reminderTime(r: Pick<Reminder, "days" | "at" | "hours">, s: Pick<Session, "date" | "time">): Date | null {
  const start = sessionStart(s.date, s.time);
  if (!start) return null;
  if (r.hours != null) return new Date(start.getTime() - r.hours * 3_600_000);
  const base = israelTime(s.date, r.at ?? "18:00");
  return base ? new Date(base.getTime() + (r.days ?? 0) * 86_400_000) : null;
}

/** A reminder is sent while its time has come and is at most this old (a session added late doesn't get old ones). */
export const REMINDER_WINDOW_MS = 6 * 3_600_000;

/** A message's text for one participant: {name}, {group}, {date}, {time}, {place}, {business}. */
export function fillWsText(tpl: string, v: { name: string; business: string; group?: string | null; date?: string | null; time?: string | null; place?: string | null; lang: string; today?: string }): string {
  const first = v.name.split(" ")[0];
  return tpl
    .replace(/\{name\}/g, first)
    .replace(/\{group\}/g, v.group ?? "")
    .replace(/\{date\}/g, v.date ? dayDate(v.date, v.lang, v.today) : "")
    .replace(/\{time\}/g, v.time ?? "")
    .replace(/\{place\}/g, v.place ?? "")
    .replace(/\{business\}/g, v.business)
    .replace(/\s+/g, " ")
    .replace(/\s+([.,!?])/g, "$1")
    .trim()
    .slice(0, 300);
}

/** The reminders a new business starts with (it can change, switch off or add to them). */
export function defaultReminders(lang: string): Omit<Reminder, "id">[] {
  const l = lang === "ar" ? "ar" : lang === "en" ? "en" : "he";
  const T = {
    he: ["{name}, תזכורת: מחר {group} ב־{time}.", "{name}, {group} מתחיל בעוד שעתיים, ב־{time}."],
    ar: ["{name}، تذكير: غداً {group} الساعة {time}.", "{name}، {group} يبدأ بعد ساعتين، الساعة {time}."],
    en: ["{name}, a reminder: {group} is tomorrow at {time}.", "{name}, {group} starts in two hours, at {time}."],
  }[l];
  return [
    { days: -1, at: "18:00", hours: null, text: T[0], email: 0, active: 1 },
    { days: null, at: null, hours: 2, text: T[1], email: 0, active: 0 },
  ];
}

/** A reminder from the business's form, or the problem. */
export function cleanReminder(p: Record<string, unknown>): { ok: true; r: Omit<Reminder, "id"> } | { ok: false; error: string } {
  const t = text(p.text, 300);
  if (!t) return { ok: false, error: "text_required" };
  const email = p.email ? 1 : 0;
  const active = p.active === false ? 0 : 1;
  if (p.hours !== undefined && p.hours !== null && p.hours !== "") {
    const h = Number(p.hours);
    if (!Number.isInteger(h) || h < 1 || h > 48) return { ok: false, error: "bad_hours" };
    return { ok: true, r: { days: null, at: null, hours: h, text: t, email, active } };
  }
  const d = Number(p.days);
  if (!Number.isInteger(d) || d < -14 || d > 0) return { ok: false, error: "bad_days" };
  const at = timeOf(p.at);
  if (!at) return { ok: false, error: "bad_at" };
  return { ok: true, r: { days: d, at, hours: null, text: t, email, active } };
}

/** The notice a participant gets when a session is canceled. */
export function cancelText(lang: string, v: { name: string; group: string; date: string; time: string; today: string }): string {
  const l = lang === "ar" ? "ar" : lang === "en" ? "en" : "he";
  const when = `${dayDate(v.date, lang, v.today)} ${v.time}`;
  const first = v.name.split(" ")[0];
  return { he: `${first}, המפגש של ${v.group} (${when}) בוטל.`, ar: `${first}، أُلغي لقاء ${v.group} (${when}).`, en: `${first}, the ${v.group} session (${when}) is canceled.` }[l];
}
