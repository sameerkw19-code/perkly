// Leads: the sign-up's steps, the types of business it offers, and Perkly's follow-up statuses. Pure, so tests load it directly.
import type { Kind } from "./start-design.ts";
import type { PresetIcon } from "./design.ts";
import type { Program } from "./cashback.ts";

/** The steps of sign-up, in order. A lead's `stage` is the last one it finished, and only moves forward. */
export const STAGES = ["contact", "kind", "card", "design", "account", "business"] as const;
export type Stage = (typeof STAGES)[number];
export const isStage = (v: unknown): v is Stage => typeof v === "string" && (STAGES as readonly string[]).includes(v);
/** The later of two stages (an unknown or missing stage counts as before the first). */
export function laterStage(a: string | null | undefined, b: Stage): Stage {
  const ia = STAGES.indexOf(a as Stage);
  return ia > STAGES.indexOf(b) ? (a as Stage) : b;
}
/** The steps the visitor reports themselves; `contact` is the lead itself and `business` is set when the business is created. */
export const CLIENT_STAGES: readonly Stage[] = ["kind", "card", "design", "account"];

/** Perkly's follow-up, set by hand in the lead center. */
export const STATUSES = ["new", "waiting", "handled", "customer", "not_interested"] as const;
export type LeadStatus = (typeof STATUSES)[number];
export const isStatus = (v: unknown): v is LeadStatus => typeof v === "string" && (STATUSES as readonly string[]).includes(v);

/** The types of business sign-up starts with: each has a starting look, a stamp icon and the card types it suits. */
export type Tile = "cafe" | "barber" | "beauty" | "library" | "shop" | "studio" | "garage" | "other";
export const TILES: readonly Tile[] = ["cafe", "barber", "beauty", "library", "shop", "studio", "garage", "other"];
export const isTile = (v: unknown): v is Tile => typeof v === "string" && (TILES as readonly string[]).includes(v);
export const TILE: Record<Tile, { design: Kind; icon: PresetIcon; cards: Program[] }> = {
  cafe: { design: "cafe", icon: "coffee", cards: ["stamps", "cashback", "club"] },
  barber: { design: "barber", icon: "scissors", cards: ["appointments", "stamps", "pass"] },
  beauty: { design: "studio", icon: "sparkle", cards: ["appointments", "pass", "club"] },
  library: { design: "other", icon: "feather", cards: ["library"] },
  shop: { design: "other", icon: "bag", cards: ["cashback", "club", "coupon"] },
  studio: { design: "studio", icon: "zap", cards: ["entry", "pass", "attendance"] },
  garage: { design: "other", icon: "star", cards: ["service", "stamps", "club"] },
  other: { design: "other", icon: "star", cards: ["stamps", "club", "gift"] },
};

/** Card types an owner can open by themselves; the others (a library's contract, buy-X-get-one) start with a call. */
export const SELF_PROGRAMS: readonly Program[] = ["stamps", "cashback", "appointments", "pass", "club", "gift", "coupon", "service", "attendance", "events", "entry"];
export const TALK_PROGRAMS: readonly Program[] = ["library", "average"];
export const isSelfProgram = (v: unknown): v is Program => typeof v === "string" && (SELF_PROGRAMS as readonly string[]).includes(v);
export const isAnyProgram = (v: unknown): v is Program => isSelfProgram(v) || (typeof v === "string" && (TALK_PROGRAMS as readonly string[]).includes(v));

/** Labels for the lead center (Hebrew, as the admin is). */
export const STAGE_LABEL: Record<Stage | "paid", string> = {
  contact: "השאיר פרטים", kind: "בחר תחום", card: "בחר כרטיס", design: "עיצב כרטיס", account: "פתח חשבון", business: "יצר עסק", paid: "שילם",
};
export const STATUS_LABEL: Record<LeadStatus, string> = {
  new: "חדש", waiting: "ממתין לתשובה", handled: "טופל", customer: "הפך ללקוח", not_interested: "לא מעוניין",
};
/** Both the sign-up's types and the older "talk to us" form's. */
export const KIND_LABEL: Record<string, string> = {
  cafe: "בית קפה / מסעדה", barber: "מספרה", beauty: "קליניקה / יופי", library: "ספרייה", shop: "חנות / סופרמרקט",
  studio: "סטודיו / כושר / בריכה", garage: "מוסך / שירות", other: "אחר", food: "מסעדה או פיצרייה", icecream: "גלידרייה", bar: "בר",
};
export const PROGRAM_LABEL: Record<string, string> = {
  stamps: "חותמות", cashback: "יתרה", average: "קנה X", appointments: "תורים", library: "ספרייה", pass: "כרטיסייה",
  gift: "מתנה", club: "מועדון", service: "טיפול תקופתי", coupon: "שובר", attendance: "נוכחות", events: "אירועים", entry: "כרטיס כניסה",
};

/** One CSV cell: quoted, and a leading = + - @ made harmless (a spreadsheet would run it as a formula). */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
/** Rows as CSV with a byte-order mark, so Excel opens Hebrew and Arabic correctly. */
export function toCsv(header: string[], rows: unknown[][]): string {
  return "﻿" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
