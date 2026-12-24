// Evently: the rules of events, sections, seats and tickets, the same on the server, the organizer's screens, the
// public page and the tests. Imports with .ts, so tests can load it.
import { israelTime } from "./appointment.ts";

export type EvLang = "he" | "ar" | "en";
export const evLang = (l: string | null | undefined): EvLang => (l === "ar" ? "ar" : l === "en" ? "en" : "he");

export type EventStatus = "draft" | "on_sale" | "closed" | "canceled";
export const EVENT_STATUSES: EventStatus[] = ["draft", "on_sale", "closed", "canceled"];

export type EvEvent = {
  id: string; title: string; subtitle: string | null; venue: string | null; address: string | null; about: string | null;
  date: string; time: string; doors: string | null; starts_at: string; status: EventStatus; public_key: string;
  hold_hours: number; max_per_order: number; pay_note: string | null; map: string | null;
};

export type Section = {
  id: string; name: string; kind: "ga" | "seats"; price: number; color: string;
  capacity: number | null; rows: number | null; per_row: number | null; row_start: string;
  x: number; y: number; w: number; h: number; position: number;
};

export type Seat = { id: string; section: string; row_label: string; seat_no: number; ri: number; si: number; blocked: number };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[ \t]+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}
const timeOf = (v: unknown): string | null => (typeof v === "string" && TIME.test(v.trim()) ? v.trim().padStart(5, "0") : null);
const int = (v: unknown): number | null => (v === "" || v === null || v === undefined ? null : Number.isInteger(Number(v)) ? Number(v) : NaN);

export type EventInput = Omit<EvEvent, "id" | "starts_at" | "status" | "public_key" | "map">;

/** An event from the organizer's form, or the first problem found (a code the screen shows in words). */
export function cleanEvent(p: Record<string, unknown>): { ok: true; event: EventInput; starts_at: string } | { ok: false; error: string } {
  const title = text(p.title, 80);
  if (!title) return { ok: false, error: "title_required" };
  const date = typeof p.date === "string" && DATE.test(p.date) ? p.date : null;
  if (!date) return { ok: false, error: "date_required" };
  const time = timeOf(p.time);
  if (!time) return { ok: false, error: "bad_time" };
  const doors = typeof p.doors === "string" && p.doors.trim() ? timeOf(p.doors) ?? "bad" : null;
  if (doors === "bad") return { ok: false, error: "bad_doors" };
  const start = israelTime(date, time);
  if (!start) return { ok: false, error: "bad_time" };
  const hold = int(p.hold_hours) ?? 48;
  if (!Number.isInteger(hold) || hold < 1 || hold > 336) return { ok: false, error: "bad_hold" };
  const max = int(p.max_per_order) ?? 10;
  if (!Number.isInteger(max) || max < 1 || max > 50) return { ok: false, error: "bad_max" };
  const about = typeof p.about === "string" ? p.about.replace(/\r/g, "").trim().slice(0, 1500) || null : null;
  return {
    ok: true,
    starts_at: start.toISOString(),
    event: { title, subtitle: text(p.subtitle, 80), venue: text(p.venue, 80), address: text(p.address, 140), about, date, time, doors, hold_hours: hold, max_per_order: max, pay_note: text(p.pay_note, 400) },
  };
}

/** Seats in one section at most (rows × seats per row). */
export const SECTION_SEATS_MAX = 2000;

/** A price from the form ("120", "120.50", "₪ 80") in agorot; "" or "0" = free. */
export function parsePrice(v: unknown): number | null {
  if (v === "" || v === null || v === undefined) return 0;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 && v <= 100_000 ? Math.round(v * 100) : null;
  if (typeof v !== "string") return null;
  const clean = v.replace(/[₪$\s,]/g, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(clean)) return null;
  const n = Math.round(parseFloat(clean) * 100);
  return n <= 10_000_000 ? n : null;
}

export type SectionInput = Omit<Section, "id" | "position">;

/** A section from the form, or the problem. */
export function cleanSection(p: Record<string, unknown>): { ok: true; section: SectionInput } | { ok: false; error: string } {
  const name = text(p.name, 40);
  if (!name) return { ok: false, error: "section_name_required" };
  const kind = p.kind === "seats" ? "seats" : p.kind === "ga" ? "ga" : null;
  if (!kind) return { ok: false, error: "bad_kind" };
  const price = parsePrice(p.price);
  if (price === null) return { ok: false, error: "bad_price" };
  const color = typeof p.color === "string" && COLOR.test(p.color) ? p.color.toUpperCase() : "#7558E8";
  const clamp = (v: unknown, d: number, lo: number, hi: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 10) / 10)) : d;
  };
  const x = clamp(p.x, 10, 0, 95), y = clamp(p.y, 30, 0, 95);
  const w = clamp(p.w, 80, 5, 100 - x), h = clamp(p.h, 50, 5, 100 - y);
  if (kind === "ga") {
    const cap = int(p.capacity);
    if (cap === null || !Number.isInteger(cap) || cap < 1 || cap > 20_000) return { ok: false, error: "bad_capacity" };
    return { ok: true, section: { name, kind, price, color, capacity: cap, rows: null, per_row: null, row_start: "A", x, y, w, h } };
  }
  const rows = int(p.rows), per = int(p.per_row);
  if (rows === null || !Number.isInteger(rows) || rows < 1 || rows > 60) return { ok: false, error: "bad_rows" };
  if (per === null || !Number.isInteger(per) || per < 1 || per > 80) return { ok: false, error: "bad_per_row" };
  if (rows * per > SECTION_SEATS_MAX) return { ok: false, error: "too_many_seats" };
  const row_start = p.row_start === "1" ? "1" : "A";
  return { ok: true, section: { name, kind, price, color, capacity: rows * per, rows, per_row: per, row_start, x, y, w, h } };
}

/** The label of row `i` (0 = first): A, B, … Z, AA, AB … or 1, 2, 3 … */
export function rowLabel(i: number, start: string): string {
  if (start === "1") return String(i + 1);
  let n = i;
  let s = "";
  do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
  return s;
}

/** Every seat of a seated section, row by row (seat numbers from 1 in each row). */
export function seatGrid(s: Pick<Section, "rows" | "per_row" | "row_start">): { ri: number; si: number; row_label: string; seat_no: number }[] {
  const out: { ri: number; si: number; row_label: string; seat_no: number }[] = [];
  for (let ri = 0; ri < (s.rows ?? 0); ri++) for (let si = 0; si < (s.per_row ?? 0); si++) out.push({ ri, si, row_label: rowLabel(ri, s.row_start), seat_no: si + 1 });
  return out;
}

/** "120 ₪" (or "חינם" / "مجاني" / "Free"). */
export function money(agorot: number, lang: string): string {
  if (!agorot) return W[evLang(lang)].free;
  const n = agorot / 100;
  return `${Number.isInteger(n) ? n : n.toFixed(2)} ₪`;
}

/** A ticket's number on its event: 1001, 1002, … */
export function ticketNumber(n: number): string {
  return String(1000 + n);
}

/** "יום ה׳ 25.12.2026 · 21:00" */
export function whenText(e: Pick<EvEvent, "date" | "time">, lang: string): string {
  const w = W[evLang(lang)];
  const [y, m, d] = e.date.split("-").map(Number);
  const day = w.days[new Date(e.date + "T12:00:00Z").getUTCDay()];
  return `${day} ${d}.${m}.${y} · ${e.time}`;
}

/** The seat as one line: "גוש A · שורה C · כיסא 7", or the section for standing. */
export function seatText(lang: string, section: string, seat: { row_label: string; seat_no: number } | null): string {
  const w = W[evLang(lang)];
  return seat ? `${section} · ${w.row} ${seat.row_label} · ${w.seat} ${seat.seat_no}` : section;
}

export type DoorResult = "ok" | "already" | "unpaid" | "canceled" | "other_event" | "unknown";

export const W = {
  he: {
    free: "חינם", row: "שורה", seat: "כיסא", days: ["יום א׳", "יום ב׳", "יום ג׳", "יום ד׳", "יום ה׳", "יום ו׳", "שבת"],
    ticket: "כרטיס", tickets: "כרטיסים", event: "אירוע", when: "מתי", where: "איפה", doors: "פתיחת דלתות", holder: "שם", number: "מספר כרטיס", order: "הזמנה",
    reserved: "ממתין לתשלום", valid: "בתוקף", canceled: "בוטל", used: "נכנס", expired: "פג תוקף ההזמנה", paid: "שולם",
    soldOut: "אזל", choose: "בחירת כרטיסים", selected: "נבחרו", total: "סה״כ", reserve: "שמירת מקומות", reserving: "שומרים…", name: "שם מלא", phone: "טלפון", email: "אימייל (לא חובה)",
    terms: "קראתי ואני מסכים/ה לתנאי השימוש ולמדיניות הפרטיות", marketing: "אשמח לקבל עדכונים מהמארגן (לא חובה)", available: "פנוי", taken: "תפוס", yours: "נבחר", qty: "כמות",
    notOnSale: "המכירה עוד לא נפתחה", closed: "המכירה נסגרה", eventCanceled: "האירוע בוטל", over: "האירוע כבר התקיים", maxReached: "עד {n} כרטיסים בהזמנה",
    reservedTitle: "המקומות שמורים!", payBy: "יש לשלם עד {d}, אחרת המקומות ישתחררו.", howToPay: "איך משלמים", paidTitle: "ההזמנה שולמה. נתראה באירוע!",
    showAtDoor: "מציגים את הקוד בכניסה", addWallet: "הוספה לארנק", openTicket: "פתיחת הכרטיס", notValidYet: "הכרטיס ייכנס לתוקף כשהמארגן יאשר את התשלום.",
    organizer: "המארגן", map: "מפת האולם", stage: "במה",
  },
  ar: {
    free: "مجاني", row: "صف", seat: "مقعد", days: ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"],
    ticket: "تذكرة", tickets: "تذاكر", event: "فعالية", when: "متى", where: "أين", doors: "فتح الأبواب", holder: "الاسم", number: "رقم التذكرة", order: "طلب",
    reserved: "بانتظار الدفع", valid: "سارية", canceled: "أُلغيت", used: "دخل", expired: "انتهت مدة الطلب", paid: "مدفوع",
    soldOut: "نفدت", choose: "اختيار التذاكر", selected: "مختارة", total: "المجموع", reserve: "حجز المقاعد", reserving: "جارٍ الحجز…", name: "الاسم الكامل", phone: "الهاتف", email: "البريد (اختياري)",
    terms: "قرأت وأوافق على شروط الاستخدام وسياسة الخصوصية", marketing: "أرغب في تلقي تحديثات من المنظّم (اختياري)", available: "متاح", taken: "محجوز", yours: "مختار", qty: "العدد",
    notOnSale: "لم يبدأ البيع بعد", closed: "انتهى البيع", eventCanceled: "أُلغيت الفعالية", over: "انتهت الفعالية", maxReached: "حتى {n} تذاكر في الطلب",
    reservedTitle: "المقاعد محجوزة!", payBy: "يجب الدفع حتى {d}، وإلا تُحرَّر المقاعد.", howToPay: "طريقة الدفع", paidTitle: "تم دفع الطلب. نراكم في الفعالية!",
    showAtDoor: "اعرض الرمز عند الدخول", addWallet: "إضافة إلى المحفظة", openTicket: "فتح التذكرة", notValidYet: "تصبح التذكرة سارية عندما يؤكد المنظّم الدفع.",
    organizer: "المنظّم", map: "خريطة القاعة", stage: "المسرح",
  },
  en: {
    free: "Free", row: "Row", seat: "Seat", days: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    ticket: "Ticket", tickets: "Tickets", event: "Event", when: "When", where: "Where", doors: "Doors open", holder: "Name", number: "Ticket number", order: "Order",
    reserved: "Waiting for payment", valid: "Valid", canceled: "Canceled", used: "Checked in", expired: "Reservation expired", paid: "Paid",
    soldOut: "Sold out", choose: "Choose tickets", selected: "selected", total: "Total", reserve: "Reserve", reserving: "Reserving…", name: "Full name", phone: "Phone", email: "Email (optional)",
    terms: "I have read and agree to the terms of use and the privacy policy", marketing: "Send me news from the organizer (optional)", available: "Available", taken: "Taken", yours: "Selected", qty: "Quantity",
    notOnSale: "Tickets aren't on sale yet", closed: "Sales are closed", eventCanceled: "The event is canceled", over: "The event has taken place", maxReached: "Up to {n} tickets per order",
    reservedTitle: "Your seats are reserved!", payBy: "Pay by {d}, or the seats are released.", howToPay: "How to pay", paidTitle: "Your order is paid. See you there!",
    showAtDoor: "Show the code at the door", addWallet: "Add to wallet", openTicket: "Open ticket", notValidYet: "The ticket becomes valid once the organizer confirms the payment.",
    organizer: "Organizer", map: "Hall map", stage: "Stage",
  },
} as const;

export function evWords(lang: string) {
  return W[evLang(lang)];
}

/** The ticket's front (the web page, the Google pass): the event, when, and the seat. */
export function ticketFace(e: Pick<EvEvent, "title" | "date" | "time">, seat: string, status: string, lang: string): { label: string; value: string; sub: string } {
  const w = evWords(lang);
  const state = status === "valid" ? "" : status === "reserved" ? w.reserved : status === "canceled" ? w.canceled : "";
  return { label: e.title.slice(0, 40), value: whenText(e, lang), sub: [seat, state].filter(Boolean).join(" · ") };
}
