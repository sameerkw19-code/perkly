// The library's own management: its list of books (number and title), its readers (name, phone, date of birth,
// books out), and keeping the reminders right when the librarian changes their times.

import { fail, json, str } from "./http";
import { bookBack } from "./library-holds";
import { reportRange } from "../activity-report";
import { formatPhone, maskPhone } from "../phone";
import { cardState, type Business, type Customer } from "./card-actions";
import {
  BOOKS_MAX, IMPORT_MAX, addDays, cleanBookNo, cleanTitle, israelDate, parseBookLines, parseLoanSent, passedLoanStages, validBirthDate, type LoanRemind,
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

type BookRow = { id: string; number: string; title: string; author: string | null; category: string | null; shelf: string | null; isbn: string | null; copies: number; created: string };

/** A book's details as sent: author, category, shelf, ISBN (digits and X), copies (1-99). */
export function bookDetails(p: Record<string, unknown>): { author: string | null; category: string | null; shelf: string | null; isbn: string | null; copies: number } | { error: string } {
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "") || null;
  const isbnRaw = typeof p.isbn === "string" || typeof p.isbn === "number" ? String(p.isbn).replace(/[\s-]/g, "").toUpperCase() : "";
  if (isbnRaw && !/^(\d{9}[\dX]|\d{13})$/.test(isbnRaw)) return { error: "isbn" };
  const copies = p.copies === undefined || p.copies === null || p.copies === "" ? 1 : Number(p.copies);
  if (!Number.isInteger(copies) || copies < 1 || copies > 99) return { error: "copies" };
  return { author: text(p.author, 80), category: text(p.category, 40), shelf: text(p.shelf, 20), isbn: isbnRaw || null, copies };
}

export async function libraryAction(x: { db: D1Database; p: Record<string, unknown>; business: Business; role: "owner" | "staff"; origin: string; actor?: string }): Promise<Response> {
  const { db, p, business, role } = x;
  const ownerOnly = () => (role === "owner" ? null : fail("forbidden", 403, "Owner permission required"));
  const now = new Date().toISOString();
  const action = String(p.action);

  if (action === "book_list") {
    // Every book with its details, the copies out now (who has them) and readers waiting.
    const [books, out, holds] = await db.batch([
      db.prepare(
        `SELECT id, number, title, author, category, shelf, isbn, copies, created FROM books
         WHERE business = ? AND archived IS NULL ORDER BY number COLLATE NOCASE LIMIT ?`,
      ).bind(business.id, BOOKS_MAX),
      db.prepare(
        `SELECT l.id AS loan, l.book, l.due, c.id AS customer, c.name FROM loans l JOIN customers c ON c.id = l.customer
         WHERE l.business = ? AND l.returned IS NULL AND l.book IS NOT NULL ORDER BY l.due`,
      ).bind(business.id),
      db.prepare(
        `SELECT h.book, COUNT(*) AS waiting, SUM(h.ready IS NOT NULL) AS ready FROM holds h
         WHERE h.business = ? AND h.done IS NULL AND h.canceled IS NULL GROUP BY h.book`,
      ).bind(business.id),
    ]);
    const outBy = new Map<string, { loan: string; due: string; customer: string; name: string }[]>();
    for (const o of (out.results ?? []) as { loan: string; book: string; due: string; customer: string; name: string }[]) {
      outBy.set(o.book, [...(outBy.get(o.book) ?? []), { loan: o.loan, due: o.due, customer: o.customer, name: o.name }]);
    }
    const holdBy = new Map(((holds.results ?? []) as { book: string; waiting: number; ready: number }[]).map((h) => [h.book, h]));
    return json({
      books: ((books.results ?? []) as BookRow[]).map((b) => {
        const loans = outBy.get(b.id) ?? [];
        return { ...b, loans, out: loans[0] ? { loan: loans[0].loan, due: loans[0].due, customer: loans[0].customer, name: loans[0].name } : null, holds: holdBy.get(b.id)?.waiting ?? 0, held: holdBy.get(b.id)?.ready ?? 0 };
      }),
    });
  }

  if (action === "book_save") {
    // A new book, or a book's number and title (owners and staff).
    const number = cleanBookNo(p.number);
    const title = cleanTitle(p.title);
    if (!number) return fail("book_number", 400, "Invalid book number");
    if (!title) return fail("bad_details", 400, "Write the book's name");
    const d = bookDetails(p);
    if ("error" in d) return fail(d.error === "isbn" ? "book_isbn" : "book_copies", 400, d.error === "isbn" ? "Invalid ISBN" : "Copies must be 1-99");
    const taken = await db.prepare("SELECT id FROM books WHERE business = ? AND number = ? COLLATE NOCASE AND archived IS NULL").bind(business.id, number).first<{ id: string }>();
    if (p.id !== undefined) {
      if (typeof p.id !== "string" || !UUID.test(p.id)) return fail("unknown_book", 404, "Book not found");
      if (taken && taken.id !== p.id) return fail("book_number_taken", 409, "Another book has this number");
      // Fewer copies than are out now is not possible.
      const outNow = await db.prepare("SELECT COUNT(*) AS n FROM loans WHERE book = ? AND returned IS NULL").bind(p.id).first<{ n: number }>();
      if ((outNow?.n ?? 0) > d.copies) return fail("book_copies_out", 409, "More copies are out than that");
      const r = await db.prepare("UPDATE books SET number = ?, title = ?, author = ?, category = ?, shelf = ?, isbn = ?, copies = ? WHERE id = ? AND business = ? AND archived IS NULL")
        .bind(number, title, d.author, d.category, d.shelf, d.isbn, d.copies, p.id, business.id).run();
      if (!r.meta.changes) return fail("unknown_book", 404, "Book not found");
      // A book that is out keeps its number on the loan too.
      await db.prepare("UPDATE loans SET book_no = ? WHERE book = ? AND returned IS NULL").bind(number, p.id).run();
      return json({ ok: true, id: p.id });
    }
    if (taken) return fail("book_number_taken", 409, "Another book has this number");
    const count = await db.prepare("SELECT COUNT(*) AS n FROM books WHERE business = ? AND archived IS NULL").bind(business.id).first<{ n: number }>();
    if ((count?.n ?? 0) >= BOOKS_MAX) return fail("books_max", 409, `At most ${BOOKS_MAX} books`);
    const id = crypto.randomUUID();
    const r = await db.prepare("INSERT OR IGNORE INTO books(id, business, number, title, created, author, category, shelf, isbn, copies) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, business.id, number, title, now, d.author, d.category, d.shelf, d.isbn, d.copies).run();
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
    // Rows from a spreadsheet (with details), or lines pasted ("number, title").
    let books: { number: string; title: string; author?: string | null; category?: string | null; shelf?: string | null; isbn?: string | null; copies?: number }[];
    let bad = 0;
    if (Array.isArray(p.rows)) {
      books = [];
      const seen = new Set<string>();
      for (const raw of p.rows.slice(0, IMPORT_MAX)) {
        const row = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
        const number = cleanBookNo(row.number);
        const title = cleanTitle(row.title);
        const d = bookDetails({ ...row, isbn: row.isbn || undefined, copies: row.copies || undefined });
        if (!number || !title || "error" in d) { bad++; continue; }
        if (seen.has(number.toLowerCase())) continue;
        seen.add(number.toLowerCase());
        books.push({ number, title, ...d });
      }
    } else {
      const text = typeof p.text === "string" ? p.text.slice(0, 400_000) : "";
      ({ books, bad } = parseBookLines(text));
    }
    if (!books.length) return fail("book_import_empty", 400, "No lines with a number and a title");
    const count = await db.prepare("SELECT COUNT(*) AS n FROM books WHERE business = ? AND archived IS NULL").bind(business.id).first<{ n: number }>();
    const room = Math.max(0, BOOKS_MAX - (count?.n ?? 0));
    const take = books.slice(0, room);
    let added = 0;
    for (let i = 0; i < take.length; i += 80) {
      const res = await db.batch(take.slice(i, i + 80).map((b) =>
        db.prepare("INSERT OR IGNORE INTO books(id, business, number, title, created, author, category, shelf, isbn, copies) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(crypto.randomUUID(), business.id, b.number, b.title, now, b.author ?? null, b.category ?? null, b.shelf ?? null, b.isbn ?? null, b.copies ?? 1)));
      added += res.reduce((n, r) => n + (r.meta.changes ? 1 : 0), 0);
    }
    return json({ ok: true, added, skipped: books.length - added, bad });
  }

  if (action === "reader_list") {
    // The readers: their details, how many books they have now and how many are late. Staff see a masked phone.
    const today = israelDate(new Date());
    const { results } = await db
      .prepare(
        `SELECT c.id, c.name, c.last_name, c.birth_date, c.phone, c.created, c.parent,
           (SELECT COUNT(*) FROM loans l WHERE l.customer = c.id AND l.returned IS NULL) AS out,
           (SELECT COUNT(*) FROM loans l WHERE l.customer = c.id AND l.returned IS NULL AND l.due < ?) AS late,
           (SELECT COUNT(*) FROM loans l WHERE l.customer = c.id) AS total,
           (SELECT MAX(created) FROM loans l WHERE l.customer = c.id) AS last_loan
         FROM customers c WHERE c.business = ? AND c.archived IS NULL ORDER BY c.name LIMIT 10000`,
      )
      .bind(today, business.id)
      .all<{ id: string; name: string; last_name: string | null; birth_date: string | null; phone: string; created: string; parent: string | null; out: number; late: number; total: number; last_loan: string | null }>();
    return json({ readers: (results ?? []).map((r) => ({ ...r, family: r.parent ?? r.id, phone: role === "owner" ? formatPhone(r.phone) : maskPhone(r.phone) })) });
  }

  if (action === "lib_rules") {
    // The library's lending rules (owner): most books per reader (0 = no limit), no loans while one is late, hold days.
    const denied = ownerOnly(); if (denied) return denied;
    const max = Number(p.maxBooks), hold = Number(p.holdDays);
    if (!Number.isInteger(max) || max < 0 || max > 50 || !Number.isInteger(hold) || hold < 1 || hold > 30) return fail("bad_details", 400, "Invalid rules");
    await db.prepare("UPDATE businesses SET loan_max_books = ?, loan_block_late = ?, hold_days = ? WHERE id = ?").bind(max, p.blockLate === true ? 1 : 0, hold, business.id).run();
    return json({ ok: true });
  }

  if (action === "book_find") {
    // A scanned or typed code: the book by its number or ISBN, and who has its copies now (to return it).
    const raw = typeof p.code === "string" ? p.code.trim() : "";
    const isbn = raw.replace(/[\s-]/g, "").toUpperCase();
    const book = raw
      ? await db
          .prepare("SELECT id, number, title, author, shelf, copies FROM books WHERE business = ? AND archived IS NULL AND (number = ? COLLATE NOCASE OR (isbn IS NOT NULL AND isbn = ?)) LIMIT 1")
          .bind(business.id, raw.slice(0, 40), isbn.slice(0, 20))
          .first<{ id: string; number: string; title: string; author: string | null; shelf: string | null; copies: number }>()
      : null;
    if (!book) return fail("unknown_book", 404, "Book not found");
    const { results } = await db
      .prepare(
        `SELECT l.id, l.due, l.created, c.id AS customer, c.name FROM loans l JOIN customers c ON c.id = l.customer
         WHERE l.book = ? AND l.returned IS NULL ORDER BY l.created`,
      )
      .bind(book.id)
      .all<{ id: string; due: string; created: string; customer: string; name: string }>();
    return json({ book, loans: results ?? [] });
  }

  if (action === "book_history") {
    // Every loan of one book, newest first.
    if (typeof p.id !== "string" || !UUID.test(p.id)) return fail("unknown_book", 404, "Book not found");
    const { results } = await db
      .prepare(
        `SELECT l.id, l.created, l.due, l.returned, l.extensions, c.id AS customer, c.name FROM loans l JOIN customers c ON c.id = l.customer
         WHERE l.book = ? AND l.business = ? ORDER BY l.created DESC LIMIT 300`,
      )
      .bind(p.id, business.id)
      .all();
    return json({ loans: results ?? [] });
  }

  if (action === "hold_list") {
    // Every reservation waiting: the book, the reader, their place in line, and whether the book is back for them.
    const { results } = await db
      .prepare(
        `SELECT h.id, h.created, h.ready, h.until, b.id AS book, b.number, b.title, c.id AS customer, c.name,
           (SELECT COUNT(*) FROM holds h2 WHERE h2.book = h.book AND h2.done IS NULL AND h2.canceled IS NULL AND h2.created <= h.created) AS place
         FROM holds h JOIN books b ON b.id = h.book JOIN customers c ON c.id = h.customer
         WHERE h.business = ? AND h.done IS NULL AND h.canceled IS NULL ORDER BY h.ready IS NULL, h.until, h.created LIMIT 2000`,
      )
      .bind(business.id)
      .all();
    return json({ holds: results ?? [] });
  }

  if (action === "hold_cancel") {
    if (typeof p.id !== "string" || !UUID.test(p.id)) return fail("not_found", 404, "Reservation not found");
    const h = await db.prepare("SELECT book, ready FROM holds WHERE id = ? AND business = ? AND done IS NULL AND canceled IS NULL").bind(p.id, business.id).first<{ book: string; ready: string | null }>();
    if (!h) return fail("not_found", 404, "Reservation not found");
    await db.prepare("UPDATE holds SET canceled = ? WHERE id = ?").bind(now, p.id).run();
    // A copy that was waiting for this reader goes to the next one in line.
    if (h.ready) await bookBack(db, business, h.book, x.origin, new Date());
    return json({ ok: true });
  }

  if (action === "lib_report") {
    // Loans in a date range: totals, the most lent books, the most active readers, by category, and books late now.
    const range = reportRange(typeof p.from === "string" ? p.from : null, typeof p.to === "string" ? p.to : null);
    if (!range) return fail("bad_range", 400, "Invalid dates (up to a year)");
    const today = israelDate(new Date());
    const [totals, books, readers, categories, late, months] = await db.batch([
      db.prepare(
        `SELECT COUNT(*) AS loans, COUNT(DISTINCT customer) AS readers,
           (SELECT COUNT(*) FROM loans WHERE business = ?1 AND returned >= ?2 AND returned < ?3) AS returns,
           (SELECT COUNT(*) FROM customers WHERE business = ?1 AND created >= ?2 AND created < ?3 AND archived IS NULL) AS joined,
           (SELECT COUNT(*) FROM loans WHERE business = ?1 AND returned IS NULL) AS out,
           (SELECT COUNT(*) FROM loans WHERE business = ?1 AND returned IS NULL AND due < ?4) AS late_now,
           (SELECT COUNT(*) FROM books WHERE business = ?1 AND archived IS NULL) AS books
         FROM loans WHERE business = ?1 AND created >= ?2 AND created < ?3`,
      ).bind(business.id, range.start, range.end, today),
      db.prepare(
        `SELECT COALESCE(l.book_no, '') AS number, l.title, COUNT(*) AS n FROM loans l
         WHERE l.business = ? AND l.created >= ? AND l.created < ? GROUP BY COALESCE(l.book, l.title) ORDER BY n DESC, l.title LIMIT 20`,
      ).bind(business.id, range.start, range.end),
      db.prepare(
        `SELECT c.id, c.name, c.birth_date, COUNT(*) AS n FROM loans l JOIN customers c ON c.id = l.customer
         WHERE l.business = ? AND l.created >= ? AND l.created < ? GROUP BY l.customer ORDER BY n DESC, c.name LIMIT 20`,
      ).bind(business.id, range.start, range.end),
      db.prepare(
        `SELECT COALESCE(b.category, '') AS category, COUNT(*) AS n FROM loans l LEFT JOIN books b ON b.id = l.book
         WHERE l.business = ? AND l.created >= ? AND l.created < ? GROUP BY COALESCE(b.category, '') ORDER BY n DESC LIMIT 30`,
      ).bind(business.id, range.start, range.end),
      db.prepare(
        `SELECT l.id, l.title, l.book_no AS number, l.due, c.id AS customer, c.name, c.phone FROM loans l JOIN customers c ON c.id = l.customer
         WHERE l.business = ? AND l.returned IS NULL AND l.due < ? ORDER BY l.due LIMIT 500`,
      ).bind(business.id, today),
      db.prepare(
        `SELECT substr(created, 1, 7) AS month, COUNT(*) AS n FROM loans WHERE business = ? AND created >= ? AND created < ?
         GROUP BY substr(created, 1, 7) ORDER BY month`,
      ).bind(business.id, range.start, range.end),
    ]);
    return json({
      from: range.from, to: range.to, totals: totals.results?.[0] ?? {},
      books: books.results ?? [], readers: readers.results ?? [], categories: categories.results ?? [], months: months.results ?? [],
      late: ((late.results ?? []) as { phone: string }[]).map((r) => ({ ...r, phone: role === "owner" ? formatPhone(r.phone) : maskPhone(r.phone) })),
    });
  }

  if (action === "stock_list") {
    // Stock-taking: the count in progress (if any) and the last ones.
    const { results } = await db
      .prepare(
        `SELECT s.id, s.started, s.finished, s.note, (SELECT COUNT(*) FROM stock_seen WHERE count_id = s.id) AS seen
         FROM stock_counts s WHERE s.business = ? ORDER BY s.started DESC LIMIT 10`,
      )
      .bind(business.id)
      .all();
    return json({ counts: results ?? [] });
  }

  if (action === "stock_start") {
    // One count at a time.
    const open = await db.prepare("SELECT id FROM stock_counts WHERE business = ? AND finished IS NULL").bind(business.id).first<{ id: string }>();
    if (open) return json({ ok: true, id: open.id });
    const id = crypto.randomUUID();
    await db.prepare("INSERT INTO stock_counts(id, business, started, by_user, note) VALUES(?, ?, ?, ?, ?)").bind(id, business.id, now, x.actor ?? null, str(p.note, 80) || null).run();
    return json({ ok: true, id });
  }

  if (action === "stock_seen" || action === "stock_status" || action === "stock_finish") {
    if (typeof p.count !== "string" || !UUID.test(p.count)) return fail("not_found", 404, "Count not found");
    const count = await db.prepare("SELECT id, finished FROM stock_counts WHERE id = ? AND business = ?").bind(p.count, business.id).first<{ id: string; finished: string | null }>();
    if (!count) return fail("not_found", 404, "Count not found");
    if (action === "stock_seen") {
      if (count.finished) return fail("stock_finished", 409, "This count is finished");
      // A book on the shelf: by its number or ISBN. Seen twice counts once.
      const raw = typeof p.code === "string" ? p.code.trim() : "";
      const isbn = raw.replace(/[\s-]/g, "").toUpperCase();
      const book = raw
        ? await db.prepare("SELECT id, number, title, shelf FROM books WHERE business = ? AND archived IS NULL AND (number = ? COLLATE NOCASE OR (isbn IS NOT NULL AND isbn = ?)) LIMIT 1")
            .bind(business.id, raw.slice(0, 40), isbn.slice(0, 20)).first<{ id: string; number: string; title: string; shelf: string | null }>()
        : null;
      if (!book) return fail("unknown_book", 404, "Book not found");
      const r = await db.prepare("INSERT OR IGNORE INTO stock_seen(count_id, book, seen) VALUES(?, ?, ?)").bind(count.id, book.id, now).run();
      const out = await db.prepare("SELECT COUNT(*) AS n FROM loans WHERE book = ? AND returned IS NULL").bind(book.id).first<{ n: number }>();
      return json({ ok: true, book, again: !r.meta.changes, out: out?.n ?? 0 });
    }
    if (action === "stock_finish") {
      await db.prepare("UPDATE stock_counts SET finished = COALESCE(finished, ?) WHERE id = ?").bind(now, count.id).run();
    }
    // The result: books not seen and not out (missing), books seen though out (check them), and what was seen.
    const { results } = await db
      .prepare(
        `SELECT b.id, b.number, b.title, b.shelf, b.category, b.copies,
           (SELECT COUNT(*) FROM loans l WHERE l.book = b.id AND l.returned IS NULL) AS out,
           EXISTS(SELECT 1 FROM stock_seen s WHERE s.count_id = ? AND s.book = b.id) AS seen
         FROM books b WHERE b.business = ? AND b.archived IS NULL ORDER BY b.shelf, b.number COLLATE NOCASE LIMIT ?`,
      )
      .bind(count.id, business.id, BOOKS_MAX)
      .all<{ id: string; number: string; title: string; shelf: string | null; category: string | null; copies: number; out: number; seen: number }>();
    const rows = results ?? [];
    return json({
      id: count.id, finished: action === "stock_finish" ? now : count.finished,
      total: rows.length, seen: rows.filter((b) => b.seen).length,
      missing: rows.filter((b) => !b.seen && b.out < b.copies),
      outButSeen: rows.filter((b) => b.seen && b.out >= b.copies),
    });
  }

  if (typeof p.customer !== "string" || !UUID.test(p.customer)) return fail("not_found", 404, "Reader not found");
  const c = await db.prepare("SELECT * FROM customers WHERE id = ? AND business = ? AND archived IS NULL").bind(p.customer, business.id).first<Customer>();
  if (!c) return fail("not_found", 404, "Reader not found");

  if (action === "reader_history") {
    // Every book the reader borrowed, newest first.
    const { results } = await db
      .prepare("SELECT id, title, book_no AS number, created, due, returned, extensions FROM loans WHERE customer = ? ORDER BY created DESC LIMIT 300")
      .bind(c.id)
      .all();
    return json({ loans: results ?? [] });
  }

  if (action === "hold_add") {
    // Reserve a book that is out for this reader (one hold per reader and book).
    if (typeof p.book !== "string" || !UUID.test(p.book)) return fail("unknown_book", 404, "Book not found");
    const book = await db.prepare("SELECT id, copies FROM books WHERE id = ? AND business = ? AND archived IS NULL").bind(p.book, business.id).first<{ id: string; copies: number }>();
    if (!book) return fail("unknown_book", 404, "Book not found");
    const state = await db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM loans WHERE book = ?1 AND returned IS NULL) AS out,
           (SELECT COUNT(*) FROM holds WHERE book = ?1 AND done IS NULL AND canceled IS NULL) AS waiting,
           EXISTS(SELECT 1 FROM holds WHERE book = ?1 AND customer = ?2 AND done IS NULL AND canceled IS NULL) AS mine,
           EXISTS(SELECT 1 FROM loans WHERE book = ?1 AND customer = ?2 AND returned IS NULL) AS has`,
      )
      .bind(book.id, c.id)
      .first<{ out: number; waiting: number; mine: number; has: number }>();
    if (state?.mine) return fail("hold_exists", 409, "Already reserved");
    if (state?.has) return fail("hold_has_it", 409, "The reader has this book");
    if ((state?.out ?? 0) + (state?.waiting ?? 0) < book.copies) return fail("book_available", 409, "A copy is on the shelf: lend it now");
    const id = crypto.randomUUID();
    await db.prepare("INSERT INTO holds(id, business, book, customer, created) VALUES(?, ?, ?, ?, ?)").bind(id, business.id, book.id, c.id, now).run();
    return json({ ok: true, id, place: (state?.waiting ?? 0) + 1 });
  }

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
