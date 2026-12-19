// Perkly Clinic and Perkly Vet: the reminders after a vaccine or treatment's date passed, and the review request after a
// visit. Pure functions with Israel dates (imports with .ts, so tests can load it).
import { israelTime } from "./appointment.ts";
import { addDays } from "./library.ts";
import { shortDate } from "./programs.ts";

export const SUITES = ["clinic", "vet"] as const;
export type Suite = (typeof SUITES)[number];
export const isSuite = (v: unknown): v is Suite => (SUITES as readonly string[]).includes(v as string);

type L = "he" | "ar" | "en";
const langOf = (lang: string): L => (lang === "he" || lang === "ar" ? lang : "en");

/** Reminders after the date passed without the vaccine or treatment given: a week and three weeks after, at 10:00. */
export const RECALL_STAGES = [{ key: "o7", days: 7 }, { key: "o21", days: 21 }] as const;
/** A reminder is never sent more than this many days after its time (turned on late, or the job was down). */
const RECALL_GRACE_DAYS = 3;

/**
 * The reminder to send now after a missed date, if any: the latest one whose time came and is unsent. Earlier unsent
 * ones are marked without sending (`skip`), and so is one whose time passed more than three days ago.
 */
export function recallStageNow(due: string, sent: string[], now: Date): { stage: string | null; skip: string[] } | null {
  const passed = RECALL_STAGES.filter((s) => israelTime(addDays(due, s.days), "10:00")!.getTime() <= now.getTime() && !sent.includes(s.key));
  if (!passed.length) return null;
  const last = passed[passed.length - 1];
  const late = now.getTime() - israelTime(addDays(due, last.days), "10:00")!.getTime() > RECALL_GRACE_DAYS * 86_400_000;
  return late ? { stage: null, skip: passed.map((s) => s.key) } : { stage: last.key, skip: passed.slice(0, -1).map((s) => s.key) };
}

/** The dates of missed vaccines and treatments that may still get a reminder (`due` in this range). */
export function recallWindow(today: string): { from: string; to: string } {
  const last = RECALL_STAGES[RECALL_STAGES.length - 1].days;
  return { from: addDays(today, -(last + RECALL_GRACE_DAYS + 1)), to: addDays(today, -RECALL_STAGES[0].days) };
}

const RECALL: Record<L, Record<string, string>> = {
  he: { o7: "🐾 {what} ל{pet}: המועד עבר ({d}). אפשר לקבוע תור ב{business}", o21: "🐾 תזכורת אחרונה: {what} ל{pet}, מ־{d}. נשמח לקבוע לכם תור ב{business}" },
  ar: { o7: "🐾 {what} لـ{pet}: فات الموعد ({d}). يمكنكم حجز دور في {business}", o21: "🐾 تذكير أخير: {what} لـ{pet} منذ {d}. يسعدنا حجز دور لكم في {business}" },
  en: { o7: "🐾 {pet}'s {what} was due {d}. Book a visit at {business}", o21: "🐾 Last reminder: {pet}'s {what}, due since {d}. We'd be glad to see you at {business}" },
};

/** The reminder's text. With `today`, a date in this year is written without the year. */
export function recallText(stage: string, lang: string, business: string, pet: string, what: string, due: string, today?: string): string {
  const l = langOf(lang);
  return (RECALL[l][stage] ?? RECALL[l].o7).replace("{d}", shortDate(due, today)).replace("{what}", what).replace("{pet}", pet).replace("{business}", business);
}

/** Review requests: how long after the visit (hours), the latest a visit still gets one, and once per client per how long. */
export const REVIEW_HOURS = [1, 2, 3, 6, 24] as const;
export const REVIEW_WINDOW_H = 48;
export const REVIEW_EVERY_DAYS = 120;

/** Whether a visit at `visit` gets a review request now: `hours` after it, within two days, and not asked lately. */
export function reviewDue(visit: string, now: Date, hours: number, lastAsked: string | null): boolean {
  const at = Date.parse(visit);
  if (!Number.isFinite(at)) return false;
  const since = now.getTime() - at;
  if (since < hours * 3_600_000 || since > REVIEW_WINDOW_H * 3_600_000) return false;
  return !lastAsked || now.getTime() - Date.parse(lastAsked) >= REVIEW_EVERY_DAYS * 86_400_000;
}

const REVIEW: Record<L, string> = {
  he: "תודה שביקרתם ב{business}! נשמח לשמוע איך היה: {url}",
  ar: "شكراً لزيارتكم {business}! يسعدنا أن نسمع رأيكم: {url}",
  en: "Thanks for visiting {business}! We'd love to hear how it went: {url}",
};

export function reviewText(lang: string, business: string, url: string): string {
  return REVIEW[langOf(lang)].replace("{business}", business).replace("{url}", url);
}

/** The review link: an https address, up to 300 characters. Null when empty, undefined when invalid. */
export function cleanReviewUrl(v: unknown): string | null | undefined {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  if (!s) return null;
  if (s.length > 300) return undefined;
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.hostname.includes(".") ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}
