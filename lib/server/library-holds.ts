// Reservations: a reader waits for a book that is out. When a copy comes back, the first reader in line gets a
// message on their wallet card, and the copy waits for them for the library's hold days. Unclaimed in time, the
// hold ends and the next reader in line is told.

import { liveDesign } from "./designs";
import { cardLang, textsFor } from "../design";
import { addDays, formatDue, israelDate } from "../library.ts";
import { pushAppleCustomersNow } from "./apple-push";

type L = "he" | "ar" | "en";

/** The message on the reader's card: the book they waited for is back, until when it waits. */
export function holdReadyText(lang: string, library: string, title: string, until: string): string {
  const l: L = lang === "he" || lang === "ar" ? lang : "en";
  const date = formatDue(until, l, false);
  if (l === "he") return `${library}: הספר "${title}" ששמרת חזר! הוא מחכה לך עד ${date}.`;
  if (l === "ar") return `${library}: الكتاب "${title}" الذي حجزته عاد! ينتظرك حتى ${date}.`;
  return `${library}: "${title}", the book you reserved, is back! It waits for you until ${date}.`;
}

/**
 * A copy of `bookId` is back on the shelf: if a reader is waiting and a copy is free for them, the first in line is
 * told and the copy is held for them. Returns who it is held for, or null.
 */
export async function bookBack(
  db: D1Database,
  business: { id: string; name: string; reward: string; color: string; hold_days?: number },
  bookId: string,
  _origin: string,
  now: Date,
): Promise<{ customer: string; name: string; until: string } | null> {
  const nowIso = now.toISOString();
  const today = israelDate(now);
  const until = addDays(today, Math.max(1, Math.min(30, business.hold_days ?? 3)));
  // The first reader waiting, when the copies out plus the ones already held are fewer than the copies.
  const next = await db
    .prepare(
      `SELECT h.id, h.customer, c.name, c.google_wallet, b.title FROM holds h JOIN customers c ON c.id = h.customer JOIN books b ON b.id = h.book
       WHERE h.book = ?1 AND h.ready IS NULL AND h.done IS NULL AND h.canceled IS NULL AND c.archived IS NULL
         AND (SELECT COUNT(*) FROM loans WHERE book = ?1 AND returned IS NULL)
           + (SELECT COUNT(*) FROM holds WHERE book = ?1 AND ready IS NOT NULL AND done IS NULL AND canceled IS NULL) < b.copies
       ORDER BY h.created LIMIT 1`,
    )
    .bind(bookId)
    .first<{ id: string; customer: string; name: string; google_wallet: string | null; title: string }>();
  if (!next) return null;
  const design = await liveDesign(db, business);
  const lang = cardLang(design);
  const text = holdReadyText(lang, textsFor(design, lang).title || business.name, next.title, until);
  const [claim] = await db.batch([
    db.prepare("UPDATE holds SET ready = ?, until = ? WHERE id = ? AND ready IS NULL AND done IS NULL AND canceled IS NULL").bind(nowIso, until, next.id),
    db.prepare("UPDATE customers SET lib_msg = ?, lib_msg_at = ? WHERE id = ? AND changes() = 1").bind(text, nowIso, next.customer),
  ]);
  if (!claim.meta.changes) return null;
  // Google Wallet through the outbox (a message), the iPhone by a push (the pass shows it as a notification).
  if (next.google_wallet) {
    await db.prepare("INSERT OR IGNORE INTO wallet_outbox(id, business, customer, kind, not_before, created) VALUES(?, ?, ?, 'lib', ?, ?)")
      .bind(`hold:${next.id}`, business.id, next.customer, nowIso, nowIso).run();
  }
  await pushAppleCustomersNow(db, [next.customer]).catch(() => {});
  return { customer: next.customer, name: next.name, until };
}

/** Holds whose waiting time is over end, and the next reader in line for that book is told. Run by the cron. */
export async function expireHolds(db: D1Database, now: Date): Promise<number> {
  const today = israelDate(now);
  const { results } = await db
    .prepare(
      `SELECT h.id, h.book, b.id AS business, b.name, b.reward, b.color, b.hold_days FROM holds h JOIN businesses b ON b.id = h.business
       WHERE h.ready IS NOT NULL AND h.done IS NULL AND h.canceled IS NULL AND h.until < ? LIMIT 200`,
    )
    .bind(today)
    .all<{ id: string; book: string; business: string; name: string; reward: string; color: string; hold_days: number }>();
  let n = 0;
  for (const h of results ?? []) {
    const r = await db.prepare("UPDATE holds SET canceled = ? WHERE id = ? AND canceled IS NULL AND done IS NULL").bind(now.toISOString(), h.id).run();
    if (!r.meta.changes) continue;
    n++;
    await bookBack(db, { id: h.business, name: h.name, reward: h.reward, color: h.color, hold_days: h.hold_days }, h.book, "", now);
  }
  return n;
}
