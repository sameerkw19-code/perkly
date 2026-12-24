// Tranzila (Israeli card processing), the rules only: request signing, the signed state that ties a card saved on
// Tranzila's page to a business, the amount each plan charges, and the retry schedule after a failed charge.
// lib/server/tranzila.ts does the calls. Imports with .ts, so tests can load it.
//
// How it works: the owner types the card into Tranzila's own page (an iframe on the token terminal), never into
// Perkly. Tranzila sends us back a token. Our server checks the token with Tranzila itself by opening a standing
// order on it (verify_mode 6), and only then saves it. Each month the server charges the standing order (txn_type
// "sto") with the token. Card numbers never reach Perkly.

import { PRICES } from "./pricing.ts";

export type TzPlan = "monthly" | "commit";

/** What one period costs on a plan, in shekels (VAT included). */
export function chargeAmount(plan: string): number {
  return plan === "commit" ? PRICES.ILS.commit : PRICES.ILS.monthly;
}

/** The line on the charge and the invoice. */
export function chargeLabel(plan: string): string {
  return plan === "commit" ? "Perkly – מנוי בהתחייבות לשנה" : "Perkly – מנוי חודשי";
}

/** Days to wait before trying a failed charge again; after the last one the subscription stops ("unpaid"). */
export const RETRY_DAYS = [1, 3, 7] as const;

/** When to try again after `fails` failed charges in a row, or null when it is time to stop. */
export function nextTry(fails: number, now: Date): string | null {
  const days = RETRY_DAYS[fails - 1];
  return days === undefined ? null : new Date(now.getTime() + days * 86_400_000).toISOString();
}

const enc = new TextEncoder();

async function hmacHex(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(message)));
  return [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The four headers every Tranzila API call carries (Tranzila docs, Authentication): the access token is an
 * HMAC-SHA256 (hex) of the app key, keyed with secret + request time (Unix seconds) + nonce.
 */
export async function authHeaders(appKey: string, secret: string, now = Date.now(), nonce?: string): Promise<Record<string, string>> {
  const time = String(Math.floor(now / 1000));
  const n = nonce ?? [...crypto.getRandomValues(new Uint8Array(40))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return {
    "X-tranzila-api-app-key": appKey,
    "X-tranzila-api-request-time": time,
    "X-tranzila-api-nonce": n,
    "X-tranzila-api-access-token": await hmacHex(secret + time + n, appKey),
  };
}

/** What the card page asks for: a new subscription on a plan, or a new card for the existing one. */
export type CardState = { b: string; p: TzPlan; m: "new" | "update"; u: string; f: "billing" | "start"; t: number; /** Pay from today, no trial. */ n?: boolean };

function b64url(s: string): string {
  return btoa(String.fromCharCode(...enc.encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64url(s: string): string {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** Signs the state sent through Tranzila's page, so the notice that comes back can't be pointed at another business. */
export async function signState(secret: string, s: CardState): Promise<string> {
  const body = b64url(JSON.stringify(s));
  return `${body}.${(await hmacHex(`state:${secret}`, body)).slice(0, 32)}`;
}

/** The state back from Tranzila: valid signature and at most `maxAgeMs` old, or null. */
export async function readState(secret: string, value: string | null | undefined, now = Date.now(), maxAgeMs = 3 * 3600_000): Promise<CardState | null> {
  const m = /^([A-Za-z0-9_-]{8,600})\.([0-9a-f]{32})$/.exec(value ?? "");
  if (!m) return null;
  const want = (await hmacHex(`state:${secret}`, m[1])).slice(0, 32);
  let diff = 0;
  for (let i = 0; i < 32; i++) diff |= want.charCodeAt(i) ^ m[2].charCodeAt(i);
  if (diff) return null;
  try {
    const s = JSON.parse(unb64url(m[1])) as CardState;
    if (typeof s.b !== "string" || (s.p !== "monthly" && s.p !== "commit") || (s.m !== "new" && s.m !== "update") || typeof s.t !== "number") return null;
    if (now - s.t > maxAgeMs || s.t - now > 300_000) return null;
    return s;
  } catch {
    return null;
  }
}

/** The card's expiry from Tranzila's page fields (expmonth + expyear, or expdate as MMYY). */
export function cardExpiry(f: Record<string, string>): { month: number; year: number } | null {
  let month = Number(f.expmonth);
  let year = Number(f.expyear);
  if (!(month >= 1 && month <= 12) && /^\d{4}$/.test(f.expdate ?? "")) {
    month = Number(f.expdate.slice(0, 2));
    year = Number(f.expdate.slice(2));
  }
  if (!(month >= 1 && month <= 12) || !(year >= 0)) return null;
  if (year < 100) year += 2000;
  return year >= 2000 && year < 2100 ? { month, year } : null;
}

/** Whether a card is past its expiry month at `now`. */
export function cardExpired(month: number, year: number, now: Date): boolean {
  const y = now.getUTCFullYear();
  return year < y || (year === y && month < now.getUTCMonth() + 1);
}

/**
 * The query for Tranzila's card page (DirectNG iframe, token terminal): check the card (J2, no charge), return a token,
 * and send the result to our notice address. The sum is the plan's monthly price, hidden on the page.
 */
export function iframeParams(o: { plan: TzPlan; state: string; origin: string; company: string; contact: string; email: string }): Record<string, string> {
  return {
    sum: String(chargeAmount(o.plan)),
    currency: "1",
    tranmode: "N",
    hidesum: "1",
    cred_type: "1",
    lang: "il",
    nologo: "1",
    buttonLabel: "שמירת הכרטיס",
    trButtonColor: "7558E8",
    company: o.company.slice(0, 60),
    contact: o.contact.slice(0, 60),
    email: o.email.slice(0, 100),
    country: "Israel",
    pdesc: chargeLabel(o.plan),
    notify_url_address: `${o.origin}/api/billing/tranzila/notify`,
    success_url_address: `${o.origin}/api/billing/tranzila/back?r=ok`,
    fail_url_address: `${o.origin}/api/billing/tranzila/back?r=fail`,
    // Comes back with the result (custom fields are echoed); `remarks` as a fallback.
    pk: o.state,
    remarks: o.state,
  };
}
