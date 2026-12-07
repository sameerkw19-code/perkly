// The library card: books on loan, their return dates, reminders and extensions. Israel time.
// Only an import with its extension, so tests can load it directly.
import { israelTime } from "./appointment.ts";

/**
 * Reminders: an early one (a week before by default), the day before, and on the return day. The librarian sets
 * which go out, how many days before the early one is, and the hour of each (Israel time).
 */
export type LoanStage = "w" | "d1" | "d0";
export const LOAN_STAGES: LoanStage[] = ["w", "d1", "d0"];
export type LoanRemind = { w: { on: boolean; days: number; time: string }; d1: { on: boolean; time: string }; d0: { on: boolean; time: string } };
export const LOAN_REMIND_DEFAULT: LoanRemind = { w: { on: true, days: 7, time: "10:00" }, d1: { on: true, time: "10:00" }, d0: { on: true, time: "09:00" } };
/** The early reminder: 2 to 30 days before (the day before is its own reminder). */
export const REMIND_DAYS_MIN = 2;
export const REMIND_DAYS_MAX = 30;
/** Reminder hours: from 07:00 to 21:30, on the hour or half past. */
export const REMIND_TIMES: string[] = Array.from({ length: 30 }, (_, i) => `${String(7 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

/** The librarian's reminder settings from the saved JSON (or the defaults); anything invalid falls back. */
export function parseRemind(raw: unknown): LoanRemind {
  let v: unknown = raw;
  if (typeof raw === "string") { try { v = JSON.parse(raw); } catch { v = null; } }
  const r = (v && typeof v === "object" ? v : {}) as Record<string, Record<string, unknown> | undefined>;
  const time = (x: unknown, d: string) => (typeof x === "string" && REMIND_TIMES.includes(x) ? x : d);
  const on = (x: unknown) => (typeof x === "boolean" ? x : true);
  const days = Number.isInteger(r.w?.days) && (r.w!.days as number) >= REMIND_DAYS_MIN && (r.w!.days as number) <= REMIND_DAYS_MAX ? (r.w!.days as number) : 7;
  return {
    w: { on: on(r.w?.on), days, time: time(r.w?.time, "10:00") },
    d1: { on: on(r.d1?.on), time: time(r.d1?.time, "10:00") },
    d0: { on: on(r.d0?.on), time: time(r.d0?.time, "09:00") },
  };
}

/** Settings as sent by the librarian: null when something is not valid (instead of quietly changing it). */
export function validRemind(v: unknown): LoanRemind | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, Record<string, unknown> | undefined>;
  const okTime = (x: unknown) => typeof x === "string" && REMIND_TIMES.includes(x);
  const okOn = (x: unknown) => typeof x === "boolean";
  const d = r.w?.days;
  if (!r.w || !r.d1 || !r.d0 || !okOn(r.w.on) || !okOn(r.d1.on) || !okOn(r.d0.on) || !okTime(r.w.time) || !okTime(r.d1.time) || !okTime(r.d0.time)) return null;
  if (!Number.isInteger(d) || (d as number) < REMIND_DAYS_MIN || (d as number) > REMIND_DAYS_MAX) return null;
  return parseRemind(v);
}

function stageAt(s: LoanStage, cfg: LoanRemind): { days: number; time: string } {
  return s === "w" ? { days: -cfg.w.days, time: cfg.w.time } : s === "d1" ? { days: -1, time: cfg.d1.time } : { days: 0, time: cfg.d0.time };
}

/** The librarian's settings: loan length, how much one extension adds, how many extensions a book may get. */
export const LOAN_DAYS_MAX = 120;
export const LOAN_EXT_DAYS_MAX = 60;
export const LOAN_MAX_EXT_MAX = 10;
/** Books one reader may have at once, and the longest title. */
export const LOANS_MAX = 20;
export const TITLE_MAX = 80;

export type Loan = { id: string; title: string; due: string; extensions: number; /** The book's number in the library's list, when lent from it. */ number?: string | null };

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Books in one library's list, and the longest book number. */
export const BOOKS_MAX = 20_000;
export const BOOK_NO_MAX = 20;
/** Lines in one import (paste). */
export const IMPORT_MAX = 2000;

/** A book number as typed: letters, digits, dot, dash and slash, no spaces; "" when empty or invalid. */
export function cleanBookNo(raw: unknown): string {
  const v = typeof raw === "string" || typeof raw === "number" ? String(raw).trim() : "";
  return /^[\p{L}\p{N}][\p{L}\p{N}./-]{0,19}$/u.test(v) ? v : "";
}

/** Lines pasted from a spreadsheet: "number<tab or comma or ;>title". Bad lines are counted, not guessed. */
export function parseBookLines(text: string): { books: { number: string; title: string }[]; bad: number } {
  const books: { number: string; title: string }[] = [];
  let bad = 0;
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/).slice(0, IMPORT_MAX + 1)) {
    if (!line.trim()) continue;
    const m = /^\s*([^\t,;]+?)\s*[\t,;]\s*(.+)$/.exec(line);
    const number = m ? cleanBookNo(m[1]) : "";
    const title = m ? cleanTitle(m[2].replace(/^"|"$/g, "")) : "";
    if (!number || !title) { bad++; continue; }
    if (seen.has(number.toLowerCase())) continue;
    seen.add(number.toLowerCase());
    books.push({ number, title });
  }
  return { books: books.slice(0, IMPORT_MAX), bad };
}

/** A reader's full date of birth, "2015-03-04": a real date, not in the future, from 1900. */
export function validBirthDate(s: unknown, today: string): s is string {
  return validDate(s) && s >= "1900-01-01" && s <= today;
}

/** Age in whole years on `today`. */
export function ageOn(birth: string, today: string): number {
  const [by, bm, bd] = birth.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

/** "2026-11-25" is a real calendar date. */
export function validDate(s: unknown): s is string {
  if (typeof s !== "string") return false;
  const m = DATE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === s;
}

/** The date `n` days after `date` ("2026-11-25" + 7 → "2026-12-02"). */
export function addDays(date: string, n: number): string {
  const m = DATE.exec(date)!;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n)).toISOString().slice(0, 10);
}

/** Today's date in Israel. */
export function israelDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Days from `today` to `due` (0 = today, negative = late). */
export function daysLeft(due: string, today: string): number {
  return Math.round((Date.parse(due + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86_400_000);
}

/** A book title as typed: one line, no control characters or angle brackets, at most TITLE_MAX. */
export function cleanTitle(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, TITLE_MAX) : "";
}

/** When each reminder that is on is due, for a book due back on `due`. */
export function loanStageTimes(due: string, cfg: LoanRemind = LOAN_REMIND_DEFAULT): Partial<Record<LoanStage, number>> {
  const out: Partial<Record<LoanStage, number>> = {};
  for (const s of LOAN_STAGES) {
    if (!cfg[s].on) continue;
    const at = stageAt(s, cfg);
    out[s] = israelTime(addDays(due, at.days), at.time)!.getTime();
  }
  return out;
}

/** Reminders whose time has passed: for a new loan or a new date they are skipped, never sent late. */
export function passedLoanStages(due: string, now: Date, cfg: LoanRemind = LOAN_REMIND_DEFAULT): LoanStage[] {
  const t = loanStageTimes(due, cfg);
  return LOAN_STAGES.filter((s) => t[s] !== undefined && t[s]! <= now.getTime());
}

export function parseLoanSent(v: string | null | undefined): LoanStage[] {
  return (v ?? "").split(",").filter((s): s is LoanStage => (LOAN_STAGES as string[]).includes(s));
}

/**
 * The reminder to send now for one book, if any: the latest one due and not sent. Missed earlier ones (the job was
 * down) are not sent late; `skip` lists them so they are marked too. Nothing after the return day.
 */
export function dueLoanStage(due: string, sent: LoanStage[], now: Date, cfg: LoanRemind = LOAN_REMIND_DEFAULT): { stage: LoanStage; skip: LoanStage[] } | null {
  if (now.getTime() >= israelTime(addDays(due, 1), "0:00")!.getTime()) return null;
  const pending = passedLoanStages(due, now, cfg).filter((s) => !sent.includes(s));
  if (!pending.length) return null;
  return { stage: pending[pending.length - 1], skip: pending.slice(0, -1) };
}

/** The new return date after an extension: `days` more, counted from today when the book is already late. */
export function extendedDue(due: string, today: string, days: number): string {
  return addDays(due < today ? today : due, days);
}

type L = "he" | "ar" | "en";
const langOf = (lang: string): L => (lang === "he" || lang === "ar" ? lang : "en");

/** "יום ד׳, 3.12" — a return date as the card and the station show it. */
export function formatDue(date: string, lang: string, withDay = true): string {
  const m = DATE.exec(date);
  if (!m) return date;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
  const l = langOf(lang);
  const day = new Intl.DateTimeFormat(l === "he" ? "he-IL" : l === "ar" ? "ar" : "en-GB", { weekday: l === "en" ? "short" : "long", timeZone: "UTC" }).format(d);
  const short = `${Number(m[3])}.${Number(m[2])}`;
  return withDay ? `${day}, ${short}` : short;
}

const W = {
  he: { label: "להחזרה עד", books: "ספרים אצלך", none: "אין ספרים בהשאלה", late: "באיחור", today: "היום", ext: "הארכה", renew: "להארכת ההשאלה", mine: "הספרים שלי" },
  ar: { label: "الإرجاع حتى", books: "كتب لديك", none: "لا توجد كتب مستعارة", late: "متأخر", today: "اليوم", ext: "تمديد", renew: "لتمديد الإعارة", mine: "كتبي" },
  en: { label: "Return by", books: "Books with you", none: "No books on loan", late: "Late", today: "Today", ext: "Extend", renew: "Extend your loan", mine: "My books" },
};
export const loanWords = (lang: string) => W[langOf(lang)];

/** The titles in one line: one title, two titles, or the first and how many more. */
function titlesLine(titles: string[], l: L): string {
  const q = (t: string) => `"${t}"`;
  if (titles.length === 1) return q(titles[0]);
  if (titles.length === 2) return l === "he" ? `${q(titles[0])} ו־${q(titles[1])}` : l === "ar" ? `${q(titles[0])} و${q(titles[1])}` : `${q(titles[0])} and ${q(titles[1])}`;
  const more = titles.length - 1;
  return l === "he" ? `${q(titles[0])} ועוד ${more}` : l === "ar" ? `${q(titles[0])} و${more} أخرى` : `${q(titles[0])} and ${more} more`;
}

/** "in a week" or "in 3 days", for the early reminder. */
function inDays(days: number, l: L): string {
  if (days === 7) return l === "he" ? "בעוד שבוע" : l === "ar" ? "بعد أسبوع" : "in a week";
  if (days === 14) return l === "he" ? "בעוד שבועיים" : l === "ar" ? "بعد أسبوعين" : "in two weeks";
  return l === "he" ? `בעוד ${days} ימים` : l === "ar" ? `بعد ${days} أيام` : `in ${days} days`;
}

/** The reminder a reader gets (a notification on the wallet pass). `days`: how early the early one is. */
export function loanReminder(stage: LoanStage, lang: string, library: string, titles: string[], due: string, canExtend: boolean, days = 7): string {
  const l = langOf(lang);
  const books = titlesLine(titles, l);
  const date = formatDue(due, lang);
  const one = titles.length === 1;
  const ext = canExtend ? { he: " אפשר להאריך מהכרטיס.", ar: " يمكن التمديد من البطاقة.", en: " You can extend it from the card." }[l] : "";
  if (l === "he") {
    const verb = one ? "צריך לחזור" : "צריכים לחזור";
    if (stage === "w") return `${library}: ${books} ${verb} ${inDays(days, l)}, ${date}.${ext}`;
    if (stage === "d1") return `${library}: ${books} ${verb} מחר, ${date}.${ext}`;
    return `${library}: היום יום ההחזרה של ${books}.${ext}`;
  }
  if (l === "ar") {
    if (stage === "w") return `${library}: يجب إرجاع ${books} ${inDays(days, l)}، ${date}.${ext}`;
    if (stage === "d1") return `${library}: يجب إرجاع ${books} غداً، ${date}.${ext}`;
    return `${library}: اليوم موعد إرجاع ${books}.${ext}`;
  }
  if (stage === "w") return `${library}: ${books} ${one ? "is" : "are"} due back ${inDays(days, l)}, ${date}.${ext}`;
  if (stage === "d1") return `${library}: ${books} ${one ? "is" : "are"} due back tomorrow, ${date}.${ext}`;
  return `${library}: ${books} ${one ? "is" : "are"} due back today.${ext}`;
}

/** The pass's main line: the nearest return date, or that there are no books. */
export function nextDue(loans: Loan[]): Loan | null {
  return loans.length ? [...loans].sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.title.localeCompare(b.title)))[0] : null;
}

/** A moment as its Israel date, "26.12.2026": the same text on the server and in every browser (no locale formatting). */
export function ilDay(iso: string): string {
  const [y, m, d] = israelDate(new Date(iso)).split("-").map(Number);
  return `${d}.${m}.${y}`;
}
