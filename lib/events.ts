// The events card: a club for a company that runs events (concerts, shows, lectures). The company publishes events
// with a date, time, place, number of places and a price; a member books places from the card (or the staff books for
// them), pays the company outside Perkly, and the card shows the event with its date and time. The card's code is the
// entry: at the door the staff scan it and see whether the member may come in, and with how many places.
//
// A booking is one member's places at one event:
//   waiting   — the event was full: in line, moved up in order when places free up
//   unpaid    — places held, waiting for the payment (events with a price)
//   confirmed — paid (or a free event): this is the ticket
//   canceled  — by the member, the staff, or with the event
// No imports but the ones with their extension, so tests can load it directly.
import { formatAppt, israelTime } from "./appointment.ts";

export type EvStatus = "waiting" | "unpaid" | "confirmed" | "canceled";
export const EV_LIMITS = { title: 80, place: 80, price: 40, note: 400, seats: 5000, perBooking: 50 };
/** Places one member may book by default at one event. */
export const EV_PER_DEFAULT = 10;
/** The door check sees events from this long before they start until this long after. */
export const DOOR_BEFORE_MS = 12 * 3_600_000;
export const DOOR_AFTER_MS = 8 * 3_600_000;

export type EvInput = { title: string; date: string; time: string; place: string; seats: number; price: string; note: string; perBooking: number };

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
/** A whole number in range; empty means the default; anything else is NaN (refused). */
const int = (v: unknown, min: number, max: number, dflt: number) => {
  if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) return dflt;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : NaN;
};

/** An event from the owner's form, or why it can't be saved. `seats` 0 means no limit. */
export function cleanEvent(raw: Record<string, unknown> | null | undefined): { ok: true; event: EvInput; startsAt: string } | { ok: false; code: string } {
  const title = clip(raw?.title, EV_LIMITS.title);
  if (!title) return { ok: false, code: "ev_title" };
  const date = typeof raw?.date === "string" ? raw.date : "";
  const time = typeof raw?.time === "string" ? raw.time : "";
  const at = israelTime(date, time);
  if (!at) return { ok: false, code: "ev_when" };
  const seats = int(raw?.seats, 0, EV_LIMITS.seats, 0);
  const perBooking = int(raw?.perBooking, 1, EV_LIMITS.perBooking, EV_PER_DEFAULT);
  if (Number.isNaN(seats) || Number.isNaN(perBooking)) return { ok: false, code: "ev_seats" };
  const note = typeof raw?.note === "string" ? raw.note.replace(/\r/g, "").trim().slice(0, EV_LIMITS.note) : "";
  return { ok: true, event: { title, date, time, place: clip(raw?.place, EV_LIMITS.place), seats, price: clip(raw?.price, EV_LIMITS.price), note, perBooking }, startsAt: at.toISOString() };
}

/** Places asked for one booking: 1 to the event's limit per member. */
export function cleanSeats(v: unknown, perBooking: number): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= Math.min(perBooking || EV_PER_DEFAULT, EV_LIMITS.perBooking) ? n : null;
}

/**
 * Where a new booking goes. `taken`: places already held (unpaid and confirmed) by others. `paid`: the staff booked it
 * as paid. An event without a price needs no payment; one with a price waits for it, unless the staff mark it paid.
 */
export function newStatus(capacity: number, taken: number, seats: number, priced: boolean, paid = false, waitingAhead = 0): EvStatus {
  // Places free only when nobody is already waiting (the line keeps its order).
  const fits = capacity === 0 || (waitingAhead === 0 && taken + seats <= capacity);
  if (!fits) return "waiting";
  return priced && !paid ? "unpaid" : "confirmed";
}

/**
 * The bookings in line that get places now, in order: the first ones that fit. The line keeps its order: once one
 * doesn't fit, the ones behind it wait too (no jumping ahead with fewer places).
 */
export function promotions(capacity: number, taken: number, waiting: { id: string; seats: number }[]): string[] {
  const out: string[] = [];
  let used = taken;
  for (const w of waiting) {
    if (capacity !== 0 && used + w.seats > capacity) break;
    out.push(w.id);
    used += w.seats;
  }
  return out;
}

/** At the door: may this booking come in? */
export type Door = "ok" | "entered" | "unpaid" | "waiting" | "canceled";
export function doorVerdict(b: { status: EvStatus; entered: string | null }): Door {
  if (b.status === "canceled") return "canceled";
  if (b.status === "waiting") return "waiting";
  if (b.status === "unpaid") return "unpaid";
  return b.entered ? "entered" : "ok";
}

/** Is an event close enough to now for the door check? */
export function atTheDoor(startsAt: string, now: Date): boolean {
  const t = Date.parse(startsAt);
  return t - now.getTime() <= DOOR_BEFORE_MS && now.getTime() - t <= DOOR_AFTER_MS;
}

type L = "he" | "ar" | "en";
const langOf = (lang: string): L => (lang === "he" || lang === "ar" ? lang : "en");
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

const W: Record<L, Record<string, string>> = {
  he: {
    none: "אין אירוע שמור", noneLabel: "חבר מועדון", noneSub: "האירועים הקרובים בכרטיס",
    seats1: "מקום אחד", seatsN: "{n} מקומות", show: "מראים את הקוד בכניסה", unpaid: "ממתין לתשלום", waiting: "רשימת המתנה, מקום {n}",
    promoted: "{biz}: התפנה מקום! {title}, {when}. {pay}", promotedPay: "ההזמנה ממתינה לתשלום.", promotedOk: "הכרטיס שלך מוכן, מראים את הקוד בכניסה.",
    paid: "{biz}: התשלום התקבל. {title}, {when}, {seats}. מראים את הקוד בכניסה.",
    remind: "{biz}: תזכורת, {title} מחר, {when}.", remindToday: "{biz}: תזכורת, {title} היום, {when}.",
    canceled: "{biz}: האירוע {title} ({when}) בוטל.",
    added: "{biz}: אירוע חדש! {title}", addedWhen: "📅 {when}", addedPlace: "📍 {place}", addedPrice: "🎟️ {price}", addedBook: "להרשמה: בכרטיס.",
  },
  ar: {
    none: "لا توجد فعالية محجوزة", noneLabel: "عضو النادي", noneSub: "الفعاليات القادمة في البطاقة",
    seats1: "مقعد واحد", seatsN: "{n} مقاعد", show: "أظهر الرمز عند المدخل", unpaid: "بانتظار الدفع", waiting: "قائمة الانتظار، رقم {n}",
    promoted: "{biz}: تحرّر مكان! {title}، {when}. {pay}", promotedPay: "الحجز بانتظار الدفع.", promotedOk: "تذكرتك جاهزة، أظهر الرمز عند المدخل.",
    paid: "{biz}: تم استلام الدفع. {title}، {when}، {seats}. أظهر الرمز عند المدخل.",
    remind: "{biz}: تذكير، {title} غداً، {when}.", remindToday: "{biz}: تذكير، {title} اليوم، {when}.",
    canceled: "{biz}: تم إلغاء الفعالية {title} ({when}).",
    added: "{biz}: فعالية جديدة! {title}", addedWhen: "📅 {when}", addedPlace: "📍 {place}", addedPrice: "🎟️ {price}", addedBook: "للحجز: من البطاقة.",
  },
  en: {
    none: "No event booked", noneLabel: "Club member", noneSub: "Upcoming events are on the card",
    seats1: "1 place", seatsN: "{n} places", show: "Show the code at the entrance", unpaid: "Waiting for payment", waiting: "Waiting list, number {n}",
    promoted: "{biz}: a place freed up! {title}, {when}. {pay}", promotedPay: "The booking waits for payment.", promotedOk: "Your ticket is ready, show the code at the entrance.",
    paid: "{biz}: payment received. {title}, {when}, {seats}. Show the code at the entrance.",
    remind: "{biz}: reminder, {title} tomorrow, {when}.", remindToday: "{biz}: reminder, {title} today, {when}.",
    canceled: "{biz}: the event {title} ({when}) was canceled.",
    added: "{biz}: new event! {title}", addedWhen: "📅 {when}", addedPlace: "📍 {place}", addedPrice: "🎟️ {price}", addedBook: "Book it from the card.",
  },
};

export function seatsText(n: number, lang: string): string {
  const w = W[langOf(lang)];
  return n === 1 ? w.seats1 : fill(w.seatsN, { n });
}

/** The member's next booking, as the card's face shows it. */
export type NextBooking = { title: string; at: string; seats: number; status: EvStatus; place?: number };

export function eventFace(next: NextBooking | null, lang: string): { label: string; value: string; sub: string } {
  const w = W[langOf(lang)];
  if (!next) return { label: w.noneLabel, value: w.none, sub: w.noneSub };
  const when = formatAppt(next.at, lang);
  const sub = next.status === "waiting" ? fill(w.waiting, { n: next.place ?? 1 })
    : next.status === "unpaid" ? `${w.unpaid} · ${seatsText(next.seats, lang)}`
    : `${seatsText(next.seats, lang)} · ${w.show}`;
  return { label: next.title, value: when, sub };
}

/** Messages on the member's wallet card. */
export function evMessage(kind: "promoted" | "paid" | "remind" | "canceled", lang: string, v: { biz: string; title: string; at: string; seats?: number; priced?: boolean; today?: boolean }): string {
  const w = W[langOf(lang)];
  const when = formatAppt(v.at, lang);
  if (kind === "promoted") return fill(w.promoted, { biz: v.biz, title: v.title, when, pay: v.priced ? w.promotedPay : w.promotedOk });
  if (kind === "paid") return fill(w.paid, { biz: v.biz, title: v.title, when, seats: seatsText(v.seats ?? 1, lang) });
  if (kind === "remind") return fill(v.today ? w.remindToday : w.remind, { biz: v.biz, title: v.title, when });
  return fill(w.canceled, { biz: v.biz, title: v.title, when });
}

/** The longest part of an event's details that goes into the announcement. */
export const ANNOUNCE_NOTE_MAX = 220;

/**
 * The announcement of a new event, to every member's card: the name, date and time, place, price and details,
 * one per line, then how to book.
 */
export function announceText(lang: string, v: { biz: string; title: string; at: string; place?: string; price?: string; note?: string }): string {
  const w = W[langOf(lang)];
  const note = (v.note ?? "").replace(/\s+/g, " ").trim();
  return [
    fill(w.added, { biz: v.biz, title: v.title }),
    fill(w.addedWhen, { when: formatAppt(v.at, lang) }),
    v.place ? fill(w.addedPlace, { place: v.place }) : "",
    v.price ? fill(w.addedPrice, { price: v.price }) : "",
    note ? (note.length > ANNOUNCE_NOTE_MAX ? note.slice(0, ANNOUNCE_NOTE_MAX - 1).trimEnd() + "…" : note) : "",
    w.addedBook,
  ].filter(Boolean).join("\n");
}

/** The reminder goes out once, within the day before the event (and not after it started). */
export function remindDue(startsAt: string, now: Date): boolean {
  const left = Date.parse(startsAt) - now.getTime();
  return left > 0 && left <= 24 * 3_600_000;
}
