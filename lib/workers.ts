// Workers without an email: they join from a staff link with name, phone and date of birth only, and sign in at the
// counter with phone + date of birth. Their account carries a placeholder address on a reserved domain (.invalid
// never receives mail), so the email column stays unique and nothing is ever sent to it. Imports with .ts for tests.

export const NO_EMAIL_DOMAIN = "workers.perkly.invalid";

/** A fresh placeholder address for a worker without an email. */
export function noEmailAddress(): string {
  return `w-${crypto.randomUUID()}@${NO_EMAIL_DOMAIN}`;
}

/** Whether the account has a real email (not a worker without one, not a deleted account). */
export function hasRealEmail(email: string | null | undefined): boolean {
  return !!email && !email.endsWith(".invalid");
}

/** The email to show, or "" for a worker without one. */
export function shownEmail(email: string | null | undefined): string {
  return hasRealEmail(email) ? email! : "";
}

/** How many workers one staff link can take. */
export const STAFF_LINK_SIZES = [1, 2, 3, 5, 10, 20] as const;
