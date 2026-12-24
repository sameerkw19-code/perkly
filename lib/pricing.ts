// Prices by market: Israel pays in shekels, everyone else in dollars (the visitor's country decides
// for new visitors, lib/server/region.ts; a business keeps the currency it signed up with).
// Texts write prices as placeholders and get them filled for the visitor:
//   {$m} monthly · {$c} a month with the one-year commitment · {$was} monthly before the discount ·
//   {$launch} with the launch code · {$k} counter kit · {$0} zero
//   (yearly: {$y} · {$ym} · {$save} — the yearly plan is not sold at the moment)

export type Currency = "ILS" | "USD";

// "was": the price shown struck through next to the monthly price.
// "commit": the one-year commitment plan's monthly price (Israel only; charged every month for 12 months).
export const PRICES: Record<Currency, { monthly: number; was: number; commit: number; yearly: number; yearlyMonthly: number; kit: number }> = {
  ILS: { monthly: 199, was: 300, commit: 99, yearly: 1990, yearlyMonthly: 166, kit: 299 },
  USD: { monthly: 59, was: 89, commit: 59, yearly: 590, yearlyMonthly: 49, kit: 29 },
};

/** The one-year commitment plan: {$c} a month, charged monthly, committed for this many months (Israel, shekels). */
export const COMMIT_MONTHS = 12;

/**
 * The counter kit (2 posters and a QR stand) is a gift from Perkly to every paying subscriber in Israel (shekels), on any
 * plan. It is not part of what Polar sells (Polar sells digital products only): Perkly ships it itself, once per
 * business, after the first payment. Businesses abroad don't get one (it ships from Israel); `kit_promised`
 * (drizzle/0062) still covers the few promised one before.
 */
export function kitIncluded(plan: string | null | undefined): boolean {
  return plan === "monthly" || plan === "yearly" || plan === "commit";
}
/** The businesses that get the kit: in shekels, or promised one before. Used in the SQL that marks a kit as owed. */
export const KIT_ELIGIBLE_SQL = "(kit_promised = 1 OR currency = 'ILS')";
export function commitOffered(currency: Currency): boolean {
  return currency === "ILS";
}

/**
 * Launch offer (Israel, shekels): the first 20 businesses pay 99 ₪ a month for good with this code.
 * The code itself lives in Polar (100 ₪ off forever on the monthly product, 20 redemptions, once per customer).
 */
export const LAUNCH = { code: "New2026perkly", price: 99, seats: 20 } as const;

/** The yearly plan is not sold at the moment (only monthly). */
export const YEARLY_SOLD = false;

/** "99 ₪" in Hebrew and Arabic, "₪99" in English, "$29" everywhere. */
export function money(amount: number, currency: Currency, lang: string): string {
  if (currency === "USD") return `$${amount}`;
  return lang === "en" ? `₪${amount}` : `${amount} ₪`;
}

/** How much the yearly plan saves against 12 monthly payments, in whole percent (16 in shekels, 17 in dollars). */
export function yearlySaving(currency: Currency): number {
  const p = PRICES[currency];
  return Math.round((1 - p.yearly / (12 * p.monthly)) * 100);
}

/** Fills the price placeholders in one text. */
export function fillPrices(text: string, currency: Currency, lang: string): string {
  if (!text.includes("{$")) return text;
  const p = PRICES[currency];
  // bal, avg and gift: sample amounts on the landing page's card faces (a balance, an average purchase), not prices.
  const values: Record<string, number> = { m: p.monthly, c: p.commit, was: p.was, launch: LAUNCH.price, y: p.yearly, ym: p.yearlyMonthly, k: p.kit, "0": 0, bal: 24, avg: 38, gift: 150 };
  return text
    .replace(/\{\$save\}/g, String(yearlySaving(currency)))
    .replace(/\{\$(launch|was|ym|m|c|y|k|0|bal|avg|gift)\}/g, (_, key: string) => money(values[key], currency, lang));
}

/** The same object with every price placeholder filled (strings inside objects, arrays and functions' results stay as they are). */
export function withPrices<T>(value: T, currency: Currency, lang: string): T {
  if (typeof value === "string") return fillPrices(value, currency, lang) as T;
  if (Array.isArray(value)) return value.map((v) => withPrices(v, currency, lang)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = withPrices(v, currency, lang);
    return out as T;
  }
  return value;
}

/** Old businesses and anything unknown are in shekels. */
export function asCurrency(value: unknown): Currency {
  return value === "USD" ? "USD" : "ILS";
}
