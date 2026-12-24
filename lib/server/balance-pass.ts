import { averageReward, formatMoney, type CashbackCurrency } from "../cashback.ts";
import { formatAppt, noApptText } from "../appointment.ts";
import { isSimple, type Face } from "../programs.ts";
import { simpleFaceFor } from "./simple-face.ts";
import { daysLeft, formatDue, israelDate, loanWords, nextDue, type Loan } from "../library.ts";

/** The library card on a wallet pass: the nearest return date and how many books, plus the reader's extension link. */
export type PassLibrary = { next: string; count: string; renewUrl?: string; renewLabel: string };

export function passLibrary(loans: Loan[], lang: string, renewUrl?: string): PassLibrary {
  const W = loanWords(lang);
  const first = nextDue(loans);
  if (!first) return { next: W.none, count: "0", renewLabel: W.mine, ...(renewUrl ? { renewUrl } : {}) };
  const left = daysLeft(first.due, israelDate(new Date()));
  const next = left < 0 ? `${formatDue(first.due, lang, false)} · ${W.late}` : left === 0 ? `${W.today} · ${formatDue(first.due, lang, false)}` : formatDue(first.due, lang);
  return { next, count: String(loans.length), renewLabel: W.renew, ...(renewUrl ? { renewUrl } : {}) };
}

/** The balance card on a wallet pass: the balance as text, or undefined for a stamp card. */
export function passBalance(b: { program?: string | null; currency?: string | null }, balance: number | null | undefined): string | undefined {
  if (b.program !== "cashback") return undefined;
  const currency: CashbackCurrency = b.currency === "USD" ? "USD" : "ILS";
  return formatMoney(balance ?? 0, currency, currency === "USD" ? "en" : "he");
}

/** The average card on a wallet pass: what the free purchase is worth (a reward ready, or the average so far). */
export type PassAverage = { worth?: string; ready: boolean };

export function passAverage(
  b: { program?: string | null; currency?: string | null; avg_cap?: number | null },
  c: { stamps: number; round_total?: number | null },
  /** The value of the oldest reward waiting to be used (minor units), if any. */
  readyValue: number | null | undefined,
): PassAverage | undefined {
  if (b.program !== "average") return undefined;
  const currency: CashbackCurrency = b.currency === "USD" ? "USD" : "ILS";
  const lang = currency === "USD" ? "en" : "he";
  if (readyValue != null) return { worth: formatMoney(readyValue, currency, lang), ready: true };
  if (c.stamps <= 0) return { ready: false };
  return { worth: formatMoney(averageReward(c.round_total ?? 0, c.stamps, b.avg_cap ?? 0), currency, lang), ready: false };
}

/**
 * What a wallet pass shows besides stamps, for any kind of card: the balance (balance card) or the
 * worth of the free purchase (average card). Read fresh, so every Google update shows the same thing.
 */
/** The appointments card on a wallet pass: the next appointment as text ("יום ג׳, 25.11 · 10:30"), or undefined for other cards. */
export function passAppointment(b: { program?: string | null; currency?: string | null }, apptAt: string | null | undefined): string | undefined {
  if (b.program !== "appointments") return undefined;
  const lang = b.currency === "USD" ? "en" : "he";
  return apptAt && Date.parse(apptAt) > Date.now() - 3_600_000 ? formatAppt(apptAt, lang) : noApptText(lang);
}

/** What the appointments card adds (the owner's choice): the visits on a gift punch card, points, or the balance. */
export type PassApptExtra = { kind: "stamps" | "points" | "cashback"; value: string };

export function passApptExtra(
  b: { program?: string | null; appt_extra?: string | null; currency?: string | null },
  c: { stamps: number; target: number; balance?: number | null },
): PassApptExtra | undefined {
  if (b.program !== "appointments") return undefined;
  if (b.appt_extra === "stamps" || b.appt_extra === "points") return { kind: b.appt_extra, value: `${Math.min(c.stamps, c.target)}/${c.target}` };
  if (b.appt_extra === "cashback") return { kind: "cashback", value: passBalance({ program: "cashback", currency: b.currency }, c.balance)! };
  return undefined;
}

/** The links a pass adds before the business's own: its booking page and the client's pet booklet, when switched on. */
async function extraLinksFor(db: D1Database, customerId: string, origin: string | null | undefined, lang: string): Promise<{ id: string; uri: string; description: string }[]> {
  if (!origin) return [];
  const r = await db
    .prepare("SELECT b.booking_on, b.booking_key, b.vet_on, b.currency, c.pet_key FROM customers c JOIN businesses b ON b.id = c.business WHERE c.id = ?")
    .bind(customerId)
    .first<{ booking_on: number; booking_key: string | null; vet_on: number; currency: string; pet_key: string | null }>();
  if (!r) return [];
  lang = r.currency === "USD" ? "en" : lang;
  const words = lang === "en" ? { book: "Book an appointment", pets: "Pet booklet" } : lang === "ar" ? { book: "لحجز موعد", pets: "دفتر الحيوانات" } : { book: "לקביעת תור", pets: "פנקס החיות" };
  return [
    ...(r.booking_on && r.booking_key ? [{ id: "book", uri: `${origin}/book/${r.booking_key}`, description: words.book }] : []),
    ...(r.vet_on && r.pet_key ? [{ id: "pets", uri: `${origin}/p/${r.pet_key}`, description: words.pets }] : []),
  ];
}

export async function passProgram(db: D1Database, customerId: string, origin?: string | null): Promise<{ balance?: string; average?: PassAverage; appointment?: string; apptExtra?: PassApptExtra; library?: PassLibrary; face?: Face; extraLinks?: { id: string; uri: string; description: string }[] }> {
  // In the card's language: English for a business abroad, Hebrew in Israel (as the other pass texts).
  // Perkly Travel: the current flight on the front, and the passenger's trip page as a link.
  const travel = await db.prepare("SELECT 1 AS t FROM customers c JOIN businesses b ON b.id = c.business WHERE c.id = ? AND b.program = 'travel'").bind(customerId).first<{ t: number }>();
  if (travel) return (await import("./travel")).travelGoogle(db, customerId, origin);
  // Evently: the event, its date and the seat on the front, and the ticket page as a link.
  const ticket = await db.prepare("SELECT 1 AS t FROM customers c JOIN businesses b ON b.id = c.business WHERE c.id = ? AND b.program = 'evently'").bind(customerId).first<{ t: number }>();
  if (ticket) return (await import("./evently")).evGoogle(db, customerId, origin);
  return { ...(await passProgramFields(db, customerId, origin)), extraLinks: await extraLinksFor(db, customerId, origin, "he") };
}

async function passProgramFields(db: D1Database, customerId: string, origin?: string | null): Promise<{ balance?: string; average?: PassAverage; appointment?: string; apptExtra?: PassApptExtra; library?: PassLibrary; face?: Face }> {
  const row = await db
    .prepare(
      `SELECT c.stamps, c.target, c.balance, c.round_total, c.appt_at, c.loan_key, b.program, b.appt_extra, b.currency, b.avg_cap,
         (SELECT value FROM rewards r WHERE r.customer = c.id AND r.redeemed IS NULL AND (r.expires IS NULL OR r.expires > ?2) ORDER BY earned, id LIMIT 1) AS ready_value
       FROM customers c JOIN businesses b ON b.id = c.business WHERE c.id = ?1`,
    )
    .bind(customerId, new Date().toISOString())
    .first<{ stamps: number; target: number; balance: number; round_total: number; appt_at: string | null; loan_key: string | null; program: string; appt_extra: string | null; currency: string; avg_cap: number; ready_value: number | null }>();
  if (!row) return {};
  if (isSimple(row.program)) {
    // The face follows the card's own language (Hebrew, Arabic or English).
    const lang = await cardLangOf(db, customerId);
    const face = await simpleFaceFor(db, customerId, lang);
    return face ? { face } : {};
  }
  if (row.program === "library") {
    const { results } = await db.prepare("SELECT id, title, due, extensions FROM loans WHERE customer = ? AND returned IS NULL").bind(customerId).all<Loan>();
    const lang = row.currency === "USD" ? "en" : "he";
    return { library: passLibrary(results ?? [], lang, origin && row.loan_key ? `${origin}/l/${row.loan_key}` : undefined) };
  }
  return { balance: passBalance(row, row.balance), average: passAverage(row, row, row.ready_value), appointment: passAppointment(row, row.appt_at), apptExtra: passApptExtra(row, row) };
}

/** The card's first language (loaded only for the cards that may be in Arabic). */
async function cardLangOf(db: D1Database, customerId: string): Promise<string> {
  const b = await db.prepare("SELECT b.id, b.name, b.reward, b.color FROM customers c JOIN businesses b ON b.id = c.business WHERE c.id = ?").bind(customerId)
    .first<{ id: string; name: string; reward: string; color: string }>();
  if (!b) return "he";
  const [{ liveDesign }, { cardLang }] = await Promise.all([import("./designs"), import("../design")]);
  return cardLang(await liveDesign(db, b));
}
