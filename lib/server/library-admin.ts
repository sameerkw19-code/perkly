// The library's own management: its list of books (number and title), its readers (name, phone, date of birth,
// books out), and keeping the reminders right when the librarian changes their times.

import { fail, json, str } from "./http";
import { formatPhone, maskPhone } from "../phone";
import { cardState, type Business, type Customer } from "./card-actions";
import {
  BOOKS_MAX, cleanBookNo, cleanTitle, israelDate, parseBookLines, parseLoanSent, passedLoanStages, validBirthDate, type LoanRemind,
} from "../library.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A reader's details as sent: first and last name and the full date of birth. */
export function readerDetails(p: Record<string, unknown>, today: string): { name: string; last: string; birthDate: string } | { error: string } {
  const first = str(p.firstName, 40);
  const last = str(p.lastName, 40);
  if (!first || !last) return { error: "Write the reader's first and last name" };
  if (!validBirthDate(p.birthDate, today)) return { error: "Invalid date of birth" };
  return { name: `${first} ${last}`.slice(0, 80), last, birthDate: p.birthDate as string };
}

/** After the reminder times change: on books already out, reminders whose new time has passed are marked sent. */
export async function markPassedReminders(db: D1Database, businessId: string, cfg: LoanRemind, now: Date): Promise<number> {
  const { results } = await db.prepare("SELECT id, due, sent FROM loans WHERE business = ? AND returned IS NULL").bind(businessId).all<{ id: string; due: string; sent: string | null }>();
  const updates: D1PreparedStatement[] = [];
  for (const l of results ?? []) {
    const sent = parseLoanSent(l.sent);
    const next = [...new Set([...sent, ...passedLoanStages(l.due, now, cfg)])];
    if (next.length !== sent.length) updates.push(db.prepare("UPDATE loans SET sent = ? WHERE id = ? AND sent IS ?").bind(next.join(","), l.id, l.sent));
  }
  for (let i = 0; i < updates.length; i += 50) await db.batch(updates.slice(i, i + 50));
  return updates.length;
}

type BookRow = { id: string; number: string; title: string; created: string; loan: string | null; due: string | null; customer: string | null; name: string | null };

export async function libraryAction(x: { db: D1Database; p: Record<string, unknown>; business: Business; role: "owner" | "staff"; origin: string }): Promise<Response> {
  const { db, p, business, role } = x;
  const ownerOnly = () => (role === "owner" ? null : fail("forbidden", 403, "Owner permission required"));
  const now = new Date().toISOString();
  const action = String(p.action);

  if (action === "book_list") {
    // Every book, and who has it now (the open loan of that book).
    const { results } = await db
      .prepare(
        `SELECT b.id, b.number, b.title, b.created, l.id AS loan, l.due, c.id AS customer, c.name
         FROM books b LEFT JOIN loans l ON l.book = b.id AND l.returned IS NULL LEFT JOIN customers c ON c.id = l.customer
         WHERE b.business = ? AND b.archived IS NULL ORDER BY b.number COLLATE NOCASE LIMIT ?`,
      )
      .bind(business.id, BOOKS_MAX)
      .all<BookRow>();
    return json({
      books: (results ?? []).map((b) => ({ id: b.id, number: b.number, title: b.title, created: b.created, out: b.loan ? { loan: b.loan, due: b.due, customer: b.customer, name: b.name } : null })),
    });
  }

  if (action === "book_save") {
    // A new book, or a book's number and title (owners and staff).
    const number = cleanBookNo(p.number);
    const title = cleanTitle(p.title);
    if (!number) return fail("book_number", 400, "Invalid book number");
    if (!title) return fail("bad_details", 400, "Write the book's name");
    const taken = await db.prepare("SELECT id FROM books WHERE business = ? AND number = ? COLLATE NOCASE AND archived IS NULL").bind(business.id, number).first<{ id: string }>();
    if (p.id !== undefined) {
      if (typeof p.id !== "string" || !UUID.test(p.id)) return fail("unknown_book", 404, "Book not found");
      if (taken && taken.id !== p.id) return fail("book_number_taken", 409, "Another book has this number");
      const r = await db.prepare("UPDATE books SET number = ?, title = ? WHERE id = ? AND business = ? AND archived IS NULL").bind(number, title, p.id, business.id).run();
      if (!r.meta.changes) return fail("unknown_book", 404, "Book not found");
      // A book that is out keeps its number on the loan too.
      await db.prepare("UPDATE loans SET book_no = ? WHERE book = ? AND returned IS NULL").bind(number, p.id).run();
      return json({ ok: true, id: p.id });
    }
    if (taken) return fail("book_number_taken", 409, "Another book has this number");
    const count = await db.prepare("SELECT COUNT(*) AS n FROM books WHERE business = ? AND archived IS NULL").bind(business.id).first<{ n: number }>();
    if ((count?.n ?? 0) >= BOOKS_MAX) return fail("books_max", 409, `At most ${BOOKS_MAX} books`);
    const id = crypto.randomUUID();
    const r = await db.prepare("INSERT OR IGNORE INTO books(id, business, number, title, created) VALUES(?, ?, ?, ?, ?)").bind(id, business.id, number, title, now).run();
    if (!r.meta.changes) return fail("book_number_taken", 409, "Another book has this number");
    return json({ ok: true, id });
  }

  if (action === "book_delete") {
    // Off the list (kept for the history of its loans). Not while it is out.
    const denied = ownerOnly(); if (denied) return denied;
    if (typeof p.id !== "string" || !UUID.test(p.id)) return fail("unknown_book", 404, "Book not found");
    const r = await db
      .prepare("UPDATE books SET archived = ? WHERE id = ? AND business = ? AND archived IS NULL AND NOT EXISTS(SELECT 1 FROM loans WHERE book = ? AND returned IS NULL)")
      .bind(now, p.id, business.id, p.id)
      .run();
    if (r.meta.changes) return json({ ok: true });
    const out = await db.prepare("SELECT 1 FROM loans WHERE book = ? AND returned IS NULL").bind(p.id).first();
    return out ? fail("book_out", 409, "The book is out") : fail("unknown_book", 404, "Book not found");
  }

  if (action === "book_import") {
    // A list pasted from a spreadsheet: one book per line, the number and the title. Numbers already on the list are skipped.
    const denied = ownerOnly(); if (denied) return denied;
    const text = typeof p.text === "string" ? p.text.slice(0, 400_000) : "";
    const { books, bad } = parseBookLines(text);
    if (!books.length) return fail("book_import_empty", 400, "No lines with a number and a title");
    const count = await db.prepare("SELECT COUNT(*) AS n FROM books WHERE business = ? AND archived IS NULL").bind(business.id).first<{ n: number }>();
    const room = Math.max(0, BOOKS_MAX - (count?.n ?? 0));
    const take = books.slice(0, room);
    let added = 0;
    for (let i = 0; i < take.length; i += 80) {
      const res = await db.batch(take.slice(i, i + 80).map((b) =>
        db.prepare("INSERT OR IGNORE INTO books(id, business, number, title, created) VALUES(?, ?, ?, ?, ?)").bind(crypto.randomUUID(), business.id, b.number, b.title, now)));
      added += res.reduce((n, r) => n + (r.meta.changes ? 1 : 0), 0);
    }
    return json({ ok: true, added, skipped: books.length - added, bad });
  }

  if (action === "reader_list") {
    // The readers: their details, how many books they have now and how many are late. Staff see a masked phone.
    const today = israelDate(new Date());
    const { results } = await db
      .prepare(
        `SELECT c.id, c.name, c.last_name, c.birth_date, c.phone, c.created,
           (SELECT COUNT(*) FROM loans l WHERE l.customer = c.id AND l.returned IS NULL) AS out,
           (SELECT COUNT(*) FROM loans l WHERE l.customer = c.id AND l.returned IS NULL AND l.due < ?) AS late,
           (SELECT COUNT(*) FROM loans l WHERE l.customer = c.id) AS total,
           (SELECT MAX(created) FROM loans l WHERE l.customer = c.id) AS last_loan
         FROM customers c WHERE c.business = ? AND c.archived IS NULL ORDER BY c.name LIMIT 10000`,
      )
      .bind(today, business.id)
      .all<{ id: string; name: string; last_name: string | null; birth_date: string | null; phone: string; created: string; out: number; late: number; total: number; last_loan: string | null }>();
    return json({ readers: (results ?? []).map((r) => ({ ...r, phone: role === "owner" ? formatPhone(r.phone) : maskPhone(r.phone) })) });
  }

  if (typeof p.customer !== "string" || !UUID.test(p.customer)) return fail("not_found", 404, "Reader not found");
  const c = await db.prepare("SELECT * FROM customers WHERE id = ? AND business = ? AND archived IS NULL").bind(p.customer, business.id).first<Customer>();
  if (!c) return fail("not_found", 404, "Reader not found");

  if (action === "reader_save") {
    // The reader's name and date of birth (owners and staff). The phone changes from the customer's own row.
    const today = israelDate(new Date());
    const d = readerDetails(p, today);
    if ("error" in d) return fail("bad_details", 400, d.error);
    await db.prepare("UPDATE customers SET name = ?, last_name = ?, birth_date = ?, birthday = CASE WHEN ? THEN ? ELSE birthday END WHERE id = ?")
      .bind(d.name, d.last, d.birthDate, business.birthdays ? 1 : 0, d.birthDate.slice(5), c.id).run();
    return json({ ok: true });
  }

  // reader_card: the reader's card, to open at the station from the readers list.
  const card = await cardState(db, c, business.reward_mode, business.program);
  return json({ card: { ...card, phone: role === "owner" ? formatPhone(c.phone) : maskPhone(c.phone) } });
}
