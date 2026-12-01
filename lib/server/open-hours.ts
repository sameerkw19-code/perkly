// Opening hours on the server: whether each business is open now (and when it opens next), and iPhone notifications
// that wait for the opening. Messages to customers use these; a customer's own action (a stamp, a booking) does not.

import { isOpen, nextOpen, parseOpenHours } from "../open-hours.ts";
import { pushAppleBusinessNow, pushAppleCustomersNow } from "./apple-push";

export type OpenState = { open: boolean; next: string };

/** Open now or not, and the next opening, for the given businesses. */
export async function openStates(db: D1Database, businessIds: string[], now: Date): Promise<Map<string, OpenState>> {
  const ids = [...new Set(businessIds)];
  const out = new Map<string, OpenState>();
  for (let i = 0; i < ids.length; i += 50) {
    const part = ids.slice(i, i + 50);
    const rows = (await db.prepare(`SELECT id, open_hours FROM businesses WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part)
      .all<{ id: string; open_hours: string | null }>()).results ?? [];
    for (const r of rows) {
      const h = parseOpenHours(r.open_hours);
      out.set(r.id, { open: isOpen(h, now), next: nextOpen(h, now).toISOString() });
    }
  }
  return out;
}

/** Notifies customers' iPhones now where their business is open, and at its opening otherwise. */
export async function notifyAppleCustomers(db: D1Database, customerIds: string[], now = new Date()): Promise<void> {
  if (!customerIds.length) return;
  const rows: { id: string; business: string }[] = [];
  for (let i = 0; i < customerIds.length; i += 50) {
    const part = customerIds.slice(i, i + 50);
    rows.push(...((await db.prepare(`SELECT id, business FROM customers WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part)
      .all<{ id: string; business: string }>()).results ?? []));
  }
  const states = await openStates(db, rows.map((r) => r.business), now);
  const nowList = rows.filter((r) => states.get(r.business)?.open !== false).map((r) => r.id);
  const later = rows.filter((r) => states.get(r.business)?.open === false);
  for (let i = 0; i < later.length; i += 50) {
    await db.batch(later.slice(i, i + 50).map((r) =>
      db.prepare("INSERT INTO apple_later(id, business, customer, not_before) VALUES(?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET not_before = excluded.not_before")
        .bind(`c:${r.id}`, r.business, r.id, states.get(r.business)!.next)));
  }
  if (nowList.length) await pushAppleCustomersNow(db, nowList);
}

/** Notifies every iPhone with the business's card: now if open, at its opening otherwise. */
export async function notifyAppleBusiness(db: D1Database, businessId: string, now = new Date()): Promise<void> {
  const s = (await openStates(db, [businessId], now)).get(businessId);
  if (s && !s.open) {
    await db.prepare("INSERT INTO apple_later(id, business, customer, not_before) VALUES(?, ?, NULL, ?) ON CONFLICT(id) DO UPDATE SET not_before = excluded.not_before")
      .bind(`b:${businessId}`, businessId, s.next).run();
    return;
  }
  await pushAppleBusinessNow(db, businessId);
}

/** Sends the iPhone notifications whose business has opened. */
export async function drainAppleLater(db: D1Database, nowIso: string): Promise<number> {
  const due = (await db.prepare("SELECT id, business, customer FROM apple_later WHERE not_before <= ? ORDER BY not_before LIMIT 500").bind(nowIso)
    .all<{ id: string; business: string; customer: string | null }>()).results ?? [];
  if (!due.length) return 0;
  for (let i = 0; i < due.length; i += 50) {
    const part = due.slice(i, i + 50);
    await db.prepare(`DELETE FROM apple_later WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part.map((r) => r.id)).run();
  }
  const customers = due.filter((r) => r.customer).map((r) => r.customer!);
  if (customers.length) await pushAppleCustomersNow(db, customers);
  for (const b of new Set(due.filter((r) => !r.customer).map((r) => r.business))) await pushAppleBusinessNow(db, b);
  return due.length;
}
