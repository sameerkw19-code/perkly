// A gift from the owner on a balance or points card: the message the customer gets in their wallet.
// The owner writes it once (with {name}, {amount}, {business}); the next gift starts from the same words.
// Imports with .ts, so tests can load it.

export const GIFT_TEXT_MAX = 200;
/** How long the gift's message stays on the back of the iPhone pass. */
export const GIFT_SHOW_DAYS = 30;
/** Most points in one gift. */
export const GIFT_POINTS_MAX = 1000;

type L = "he" | "ar" | "en";
const langOf = (lang: string): L => (lang === "he" || lang === "ar" ? lang : "en");

const DEFAULT: Record<L, string> = {
  he: "🎁 {name}, קיבלת מתנה מ{business}: {amount}!",
  ar: "🎁 {name}، وصلتك هدية من {business}: {amount}!",
  en: "🎁 {name}, you got a gift from {business}: {amount}!",
};

/** The wording when the owner has not written their own. */
export function giftDefault(lang: string): string {
  return DEFAULT[langOf(lang)];
}

/** "100 נקודות" / "100 نقطة" / "100 points". */
export function pointsText(n: number, lang: string): string {
  const l = langOf(lang);
  return l === "he" ? `${n} נקודות` : l === "ar" ? `${n} نقطة` : `${n} ${n === 1 ? "point" : "points"}`;
}

/** The owner's wording as typed: one paragraph, no control characters or angle brackets. Empty means the default. */
export function cleanGiftText(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, GIFT_TEXT_MAX) : "";
}

/** The message itself: the wording with the customer's name, the gift and the business filled in. */
export function giftMessage(template: string, v: { name: string; amount: string; business: string }, lang: string): string {
  const t = cleanGiftText(template) || giftDefault(lang);
  const first = v.name.trim().split(/\s+/)[0] ?? "";
  let out = t.replaceAll("{name}", first).replaceAll("{amount}", v.amount).replaceAll("{business}", v.business);
  // Without the amount in the wording the customer still learns what they got.
  if (!t.includes("{amount}")) out = `${out} (${v.amount})`;
  return out.replace(/\s+([,،.!])/g, "$1").replace(/\s+/g, " ").trim().slice(0, 300);
}
