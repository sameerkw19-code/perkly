"use client";

// The library card: the librarian's side.
// LibraryStation — at the station, for one reader: their books (return, extend) and lending a new one.
// LibraryDesk — every book out now (late first), and for the owner the loan settings.

import { useEffect, useMemo, useState } from "react";
import { Bell, BookOpen, BookPlus, Bookmark, History, ScanBarcode, CalendarClock, Check, ExternalLink, FileSpreadsheet, Library, Pencil, Plus, RotateCcw, Search, Settings2, Trash2, Upload, Users, X } from "lucide-react";
import { readSheetFile } from "../lib/sheet-file";
import { BookScanner } from "./book-scanner";
import { guessColumns, guessExtraColumns } from "../lib/sheet-read";
import { post } from "../lib/api";
import { errorText } from "../lib/i18n";
import type { SiteLang } from "../lib/i18n-types";
import {
  BOOK_NO_MAX, IMPORT_MAX, REMIND_DAYS_MAX, REMIND_DAYS_MIN, REMIND_TIMES, TITLE_MAX, addDays, ageOn, cleanBookNo, cleanTitle, daysLeft, formatDue, ilDay, israelDate, parseRemind, type LoanRemind, type Loan,
} from "../lib/library";

type T = (key: string, vars?: Record<string, string | number>) => string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each action answers with its own shape
type Call = (b: Record<string, unknown>) => Promise<any>;

export type LibraryBusiness = { id: string; loan_days?: number; loan_ext_days?: number; loan_max_ext?: number; loan_remind?: string | null; loan_max_books?: number; loan_block_late?: number; hold_days?: number };
/** A book on the library's list, as the station's picker gets it. */
type PickBook = { id: string; number: string; title: string; author?: string | null; isbn?: string | null; copies: number; outN: number; heldN: number };
type Hold = { id: string; book: string; number: string; title: string; ready: string | null; until: string | null; created: string };
type Family = { id: string; name: string; parent: string | null; birth_date: string | null; out: number };
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the station's card state, passed through
type Card = Record<string, any> & { id: string; loans?: Loan[] };

/** Today in Israel (outside render, so components stay pure). */
function todayIL(): string {
  return israelDate(new Date());
}

/** "Late 3 days", "Today", "In 5 days", in the station's words. */
function dueBadge(due: string, today: string, t: T): { text: string; tone: "late" | "soon" | "ok" } {
  const left = daysLeft(due, today);
  if (left < 0) return { text: t("libLateDays", { n: -left }), tone: "late" };
  if (left === 0) return { text: t("libDueToday"), tone: "soon" };
  if (left <= 3) return { text: t("libDueIn", { n: left }), tone: "soon" };
  return { text: t("libDueIn", { n: left }), tone: "ok" };
}

export function LibraryStation({ business, customer, t, lang, branch, notify, onCard, owner = false, openReader }: {
  business: LibraryBusiness; customer: Card; t: T; lang: string; branch?: string;
  notify: (s: string, bad?: boolean) => void;
  /** The reader's card after an action (their books). */
  onCard: (card: Card, message: string) => void;
  /** The owner may lend past the library's rules (a limit, a late book, a copy held for someone). */
  owner?: boolean;
  /** Opens another reader at the station (a family member). */
  openReader?: (customerId: string) => void;
}) {
  const loans = customer.loans ?? [];
  const holds = (customer.holds ?? []) as Hold[];
  const family = (customer.family ?? []) as Family[];
  const [scan, setScan] = useState(false);
  const [override, setOverride] = useState<{ code: string; key: string; extra: Record<string, unknown> } | null>(null);
  const [kid, setKid] = useState<{ first: string; last: string; birth: string } | null>(null);
  const [today] = useState(todayIL);
  const loanDays = business.loan_days ?? 14;
  const [title, setTitle] = useState("");
  const [due, setDue] = useState(() => addDays(todayIL(), loanDays));
  const [titles, setTitles] = useState<string[]>([]);
  // The library's list of books (number and title), and the one picked from it.
  const [books, setBooks] = useState<PickBook[]>([]);
  const [picked, setPicked] = useState<PickBook | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [returnAsk, setReturnAsk] = useState<string | null>(null);
  // A retry after a network error reuses the request id, so nothing happens twice.
  const [pending, setPending] = useState<{ key: string; id: string } | null>(null);
  useEffect(() => {
    let live = true;
    post("/api/loyalty", { action: "loan_titles", business: business.id }).then((r) => {
      if (live && r.ok) { setTitles(r.data.titles as string[]); setBooks((r.data.books as PickBook[]) ?? []); }
    });
    return () => { live = false; };
  }, [business.id]);

  async function act(action: "lend" | "return" | "renew", key: string, extra: Record<string, unknown>, done: (card: Card, data: Record<string, unknown>) => string) {
    if (busy) return;
    const requestId = pending?.key === key ? pending.id : crypto.randomUUID();
    setPending({ key, id: requestId });
    setBusy(key);
    const r = await post("/api/loyalty", { action, business: business.id, customer: customer.id, requestId, branch, ...extra });
    setBusy(null);
    if (r.ok) {
      setPending(null);
      onCard(r.data.card as Card, r.data.replayed ? t("replayed") : done(r.data.card as Card, r.data));
    } else if (r.network) {
      notify(t("err_network"), true);
    } else {
      setPending(null);
      if (r.data?.card) onCard(r.data.card as Card, "");
      notify(errorText(lang as SiteLang, r.code), true);
      // The library's rules: the owner can lend anyway.
      if (owner && action === "lend" && ["loan_limit", "reader_late", "book_held"].includes(r.code)) setOverride({ code: r.code, key, extra });
    }
  }
  /** The reader's card again (after a reservation or a family member added). */
  async function refreshCard(message: string) {
    const r = await post("/api/loyalty", { action: "reader_card", business: business.id, customer: customer.id });
    if (r.ok) onCard(r.data.card as Card, message);
  }
  async function reserve(book: PickBook) {
    if (busy) return;
    setBusy("hold");
    const r = await post("/api/loyalty", { action: "hold_add", business: business.id, customer: customer.id, book: book.id });
    setBusy(null);
    if (!r.ok) { notify(errorText(lang as SiteLang, r.code), true); return; }
    setTitle("");
    refreshCard(t("holdAdded", { title: book.title, place: r.data.place as number }));
  }
  async function cancelHold(h: Hold) {
    if (busy) return;
    setBusy("hold");
    const r = await post("/api/loyalty", { action: "hold_cancel", business: business.id, id: h.id });
    setBusy(null);
    if (!r.ok) { notify(errorText(lang as SiteLang, r.code), true); return; }
    refreshCard(t("holdCanceled", { title: h.title }));
  }
  async function addKid(e: React.FormEvent) {
    e.preventDefault();
    if (!kid || busy) return;
    setBusy("kid");
    const r = await post("/api/loyalty", { action: "register_customer", business: business.id, parent: customer.parent ?? customer.id, firstName: kid.first, lastName: kid.last, birthDate: kid.birth });
    setBusy(null);
    if (!r.ok) { notify(errorText(lang as SiteLang, r.code), true); return; }
    setKid(null);
    notify(t("familyAdded", { name: `${kid.first} ${kid.last}` }));
    if (openReader) openReader(r.data.id as string); else refreshCard("");
  }
  /** Copies on the shelf for this reader: the copies, less the ones out and the ones held for others. */
  const myReady = new Set(holds.filter((h) => h.ready).map((h) => h.book));
  const free = (b: PickBook) => b.copies - b.outN - b.heldN + (myReady.has(b.id) ? 1 : 0);

  // A number typed exactly picks that book (a barcode scanner types the number and Enter).
  const exact = (q: string) => {
    const v = q.trim().toLowerCase();
    const isbn = v.replace(/[\s-]/g, "");
    return books.find((b) => b.number.toLowerCase() === v || (!!b.isbn && b.isbn.toLowerCase() === isbn)) ?? null;
  };
  const lend = () => {
    const book = picked ?? exact(title);
    if (book && free(book) <= 0 && !owner) { notify(t("err_book_out"), true); return; }
    const name = book ? book.title : title.trim();
    if (!name) { notify(t("libTitleNeeded"), true); return; }
    act("lend", `lend:${book?.id ?? name}:${due}`, book ? { book: book.id, due } : { title: name, due }, () => {
      setTitle(""); setPicked(null);
      setDue(addDays(today, loanDays));
      if (book) setBooks(books.map((b) => (b.id === book.id ? { ...b, outN: b.outN + 1, heldN: myReady.has(b.id) ? b.heldN - 1 : b.heldN } : b)));
      else if (!titles.includes(name)) setTitles([name, ...titles]);
      return t("libLent", { title: book ? `#${book.number} ${name}` : name, date: formatDue(due, lang) });
    });
  };
  const quick = [7, 14, 21, 30].includes(loanDays) ? [7, 14, 21, 30] : [loanDays, 7, 14, 30].sort((a, b) => a - b);
  // Books from the list: by number (from its start) or by title; then titles lent lately that are not on the list.
  const bookMatches = useMemo(() => {
    const q = title.trim().toLowerCase();
    if (!q || picked) return [];
    const isbn = q.replace(/[\s-]/g, "");
    return books.filter((b) => b.number.toLowerCase().startsWith(q) || b.title.toLowerCase().includes(q) || (b.author ?? "").toLowerCase().includes(q) || (isbn.length >= 5 && (b.isbn ?? "").toLowerCase().startsWith(isbn))).slice(0, 8);
  }, [title, books, picked]);
  const matches = useMemo(() => {
    const q = title.trim().toLowerCase();
    if (picked) return [];
    const onList = new Set(books.map((b) => b.title));
    return (q ? titles.filter((x) => x.toLowerCase().includes(q) && x !== title.trim()) : titles).filter((x) => !onList.has(x)).slice(0, books.length ? 4 : 8);
  }, [title, titles, books, picked]);
  // A book coming back: it is on the shelf again in the picker.
  const back = (loanId: string) => {
    const l = loans.find((x) => x.id === loanId);
    if (l?.number) setBooks(books.map((b) => (b.number === l.number ? { ...b, outN: Math.max(0, b.outN - 1) } : b)));
  };

  return (
    <div className="lib">
      <div className="sx-box">
        <div className="sx-box-head">
          <span className="sx-box-icon" aria-hidden="true"><BookOpen size={18} /></span>
          <strong>{loans.length === 1 ? t("libHasOne") : loans.length ? t("libHasBooks", { n: loans.length }) : t("libNoBooks")}</strong>
        </div>
        {loans.length > 0 && (
          <ul className="lib-loans">
            {loans.map((l) => {
              const badge = dueBadge(l.due, today, t);
              return (
                <li key={l.id} className={"lib-loan " + badge.tone}>
                  <div className="lib-loan-text">
                    <strong>{l.number && <span className="lib-no">#{l.number}</span>}{l.title}</strong>
                    <small><bdi>{t("libReturnBy")} {formatDue(l.due, lang)}</bdi> · <span className={"lib-badge " + badge.tone}>{badge.text}</span>
                      {l.extensions > 0 && <> · {t("libExtendedN", { n: l.extensions })}</>}</small>
                  </div>
                  <div className="lib-loan-actions">
                    <button className="btn soft small" disabled={!!busy} onClick={() => act("renew", `renew:${l.id}`, { loan: l.id }, (card) => {
                      const now = card.loans?.find((x) => x.id === l.id);
                      return t("libRenewed", { title: l.title, date: now ? formatDue(now.due, lang) : "" });
                    })}>
                      <RotateCcw size={14} />{busy === `renew:${l.id}` ? t("sending") : t("libRenew", { n: business.loan_ext_days ?? 7 })}
                    </button>
                    <button className={"btn small " + (returnAsk === l.id ? "lime" : "primary")} disabled={!!busy} onClick={() => {
                      if (returnAsk !== l.id) { setReturnAsk(l.id); return; }
                      setReturnAsk(null);
                      act("return", `return:${l.id}`, { loan: l.id }, () => { back(l.id); return t("libReturned", { title: l.title }); });
                    }}>
                      <Check size={14} />{busy === `return:${l.id}` ? t("sending") : returnAsk === l.id ? t("libReturnAgain") : t("libReturn")}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {holds.length > 0 && (
        <div className="sx-box lib-holds-box">
          <div className="sx-box-head">
            <span className="sx-box-icon" aria-hidden="true"><Bookmark size={18} /></span>
            <strong>{t("holdsOfReader", { n: holds.length })}</strong>
          </div>
          <ul className="lib-loans">
            {holds.map((h) => (
              <li key={h.id} className={"lib-loan " + (h.ready ? "ok" : "")}>
                <div className="lib-loan-text">
                  <strong><span className="lib-no">#{h.number}</span>{h.title}</strong>
                  <small>{h.ready && h.until ? <span className="lib-badge ok">{t("holdReadyUntil", { date: formatDue(h.until, lang, false) })}</span> : t("holdWaiting")}</small>
                </div>
                <div className="lib-loan-actions">
                  {h.ready && (() => { const b = books.find((x) => x.id === h.book); return b ? <button type="button" className="btn primary small" disabled={!!busy} onClick={() => { setPicked(b); setTitle(""); }}><Plus size={14} />{t("holdLendNow")}</button> : null; })()}
                  <button type="button" className="btn soft small" disabled={!!busy} onClick={() => cancelHold(h)}><X size={14} />{t("holdCancel")}</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="lib-family">
        <span className="lib-family-label"><Users size={15} /> {t("familyTitle")}</span>
        {family.map((f) => (
          <button key={f.id} type="button" className="chip" onClick={() => openReader?.(f.id)} disabled={!openReader}>
            {f.name}{f.out ? ` · ${f.out}` : ""}
          </button>
        ))}
        {!kid && <button type="button" className="chip add" onClick={() => setKid({ first: "", last: customer.lastName ?? "", birth: "" })}><Plus size={13} />{t("familyAdd")}</button>}
      </div>
      {kid && (
        <form className="lib-reader-edit lib-kid" onSubmit={addKid}>
          <label><span>{t("readerFirst")}</span><input value={kid.first} maxLength={40} autoFocus onChange={(e) => setKid({ ...kid, first: e.target.value })} /></label>
          <label><span>{t("readerLast")}</span><input value={kid.last} maxLength={40} onChange={(e) => setKid({ ...kid, last: e.target.value })} /></label>
          <label><span>{t("readerBirth")}</span><input type="date" value={kid.birth} max={today} min="1900-01-01" onChange={(e) => setKid({ ...kid, birth: e.target.value })} /></label>
          <small className="form-hint">{t("familyHint")}</small>
          <div className="form-actions">
            <button className="btn primary small" disabled={!!busy || !kid.first.trim() || !kid.last.trim() || !kid.birth}><Check size={14} />{t("familyAddGo")}</button>
            <button type="button" className="btn soft small" onClick={() => setKid(null)}>{t("cancel")}</button>
          </div>
        </form>
      )}

      <h2 className="sx-label">{t("libLendTitle")}</h2>
      {scan && <BookScanner t={t} onClose={() => setScan(false)} onCode={(code) => {
        const b = exact(code);
        if (b) { setPicked(b); setTitle(""); } else { setTitle(code); notify(t("scanNotFound", { code }), true); }
      }} />}
      {override && (
        <div className="lib-override" role="alert">
          <span>{t("overrideAsk")}</span>
          <button type="button" className="btn small danger-soft" disabled={!!busy} onClick={() => { const o = override; setOverride(null); act("lend", o.key + ":force", { ...o.extra, force: true }, () => { setTitle(""); setPicked(null); setDue(addDays(today, loanDays)); return t("libLent", { title: String(o.extra.title ?? picked?.title ?? ""), date: formatDue(String(o.extra.due), lang) }); }); }}>{t("overrideGo")}</button>
        </div>
      )}
      <form className="lib-lend" onSubmit={(e) => { e.preventDefault(); lend(); }}>
        <label className="lib-field">
          <span>{books.length ? t("libBookOrNo") : t("libBook")}</span>
          {picked ? (
            <span className="lib-picked">
              <span className="lib-no">#{picked.number}</span><strong>{picked.title}</strong>
              <button type="button" className="icon-btn" aria-label={t("libPickAnother")} onClick={() => { setPicked(null); setTitle(""); setPending(null); }}><X size={16} /></button>
            </span>
          ) : (
            <span className="lib-input-scan">
              <input value={title} maxLength={TITLE_MAX} autoComplete="off" enterKeyHint="go" placeholder={books.length ? t("libBookOrNoPh") : t("libBookPh")} onChange={(e) => { setTitle(e.target.value); setPending(null); setOverride(null); }} />
              {books.length > 0 && <button type="button" className="icon-btn" aria-label={t("scanBook")} title={t("scanBook")} onClick={() => setScan(true)}><ScanBarcode size={18} /></button>}
            </span>
          )}
        </label>
        {bookMatches.length > 0 && (
          <ul className="lib-picks" aria-label={t("libFromList")}>
            {bookMatches.map((b) => (
              <li key={b.id}>
                {free(b) > 0 || owner ? (
                  <button type="button" className="lib-pick" onClick={() => { setPicked(b); setTitle(""); setPending(null); setOverride(null); }}>
                    <span className="lib-no">#{b.number}</span>
                    <span className="lib-pick-title">{b.title}{b.author && <small className="muted"> · {b.author}</small>}</span>
                    <small className={free(b) > 0 ? "lib-badge ok" : "lib-badge late"}>{free(b) > 0 ? (b.copies > 1 ? t("libCopiesFree", { n: free(b), of: b.copies }) : t("libOnShelf")) : t("libBookIsOut")}</small>
                  </button>
                ) : (
                  <div className="lib-pick off">
                    <span className="lib-no">#{b.number}</span>
                    <span className="lib-pick-title">{b.title}</span>
                    <button type="button" className="btn soft small" disabled={!!busy || holds.some((h) => h.book === b.id) || loans.some((l) => l.number === b.number)} onClick={() => reserve(b)}>{t("holdBtn")}</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {matches.length > 0 && (
          <div className="lib-titles" role="group" aria-label={t("libRecent")}>
            {matches.map((x) => <button key={x} type="button" className="chip" onClick={() => { setTitle(x); setPending(null); }}>{x}</button>)}
          </div>
        )}
        <div className="lib-field">
          <span>{t("libReturnBy")}</span>
          <div className="appt-quick" role="group" aria-label={t("libReturnBy")}>
            {quick.map((d) => (
              <button key={d} type="button" className="chip" aria-pressed={due === addDays(today, d)} onClick={() => { setDue(addDays(today, d)); setPending(null); }}>
                {t("libDays", { n: d })}
              </button>
            ))}
            <input type="date" aria-label={t("libOtherDate")} min={today} value={due} onChange={(e) => { if (e.target.value) { setDue(e.target.value); setPending(null); } }} />
          </div>
          <small className="muted"><CalendarClock size={13} /> <bdi>{formatDue(due, lang)}</bdi></small>
        </div>
        <button className="btn primary big sx-wide" disabled={!!busy || (!picked && !title.trim())}>
          <Plus size={18} />{busy?.startsWith("lend") ? t("sending") : t("libLend")}
        </button>
      </form>
    </div>
  );
}

type DeskLoan = Loan & { customer: string; name: string; phone: string };
type Tab = "loans" | "books" | "readers" | "settings";

export function LibraryDesk({ business, owner, t, lang, call, reload, openReader }: {
  business: LibraryBusiness; owner: boolean; t: T; lang: string; call: Call; reload: () => void;
  /** Opens a reader's card at the station (from the readers list). */
  openReader?: (customerId: string) => void;
}) {
  const [tab, setTab] = useState<Tab>("loans");
  const tabs: [Tab, typeof BookOpen, string][] = [
    ["loans", BookOpen, t("libTabLoans")], ["books", Library, t("libTabBooks")], ["readers", Users, t("libTabReaders")],
    ...(owner ? [["settings", Settings2, t("libTabSettings")]] as [Tab, typeof BookOpen, string][] : []),
  ];
  return (
    <div className="lib-desk">
      <div className="tabs lib-tabs" role="tablist" aria-label={t("libDeskTitle")}>
        {tabs.map(([k, Icon, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}><Icon size={15} /> {label}</button>
        ))}
      </div>
      {tab === "loans" && <LoansOut t={t} lang={lang} call={call} />}
      {tab === "books" && <BooksPanel owner={owner} t={t} lang={lang} call={call} />}
      {tab === "readers" && <ReadersPanel owner={owner} t={t} call={call} openReader={openReader} lang={lang} />}
      {tab === "settings" && owner && <LoanSettings business={business} t={t} call={call} reload={reload} />}
    </div>
  );
}

/** Every book out now: late first, then this week, then later. */
export function LoansOut({ t, lang, call }: { t: T; lang: string; call: Call }) {
  const [loans, setLoans] = useState<DeskLoan[] | null>(null);
  const [q, setQ] = useState("");
  const [today] = useState(todayIL);
  // Once, when the tab opens (the dashboard's `call` is a new function on every render).
  // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on open
  useEffect(() => { call({ action: "loan_list" }).then((r) => setLoans(r ? (r.loans as DeskLoan[]) : [])); }, []);
  const shown = (loans ?? []).filter((l) => !q.trim() || `${l.number ?? ""} ${l.title} ${l.name} ${l.phone}`.toLowerCase().includes(q.trim().toLowerCase()));
  const groups: { key: string; label: string; items: DeskLoan[] }[] = [
    { key: "late", label: t("libGroupLate"), items: shown.filter((l) => daysLeft(l.due, today) < 0) },
    { key: "week", label: t("libGroupWeek"), items: shown.filter((l) => { const d = daysLeft(l.due, today); return d >= 0 && d <= 7; }) },
    { key: "later", label: t("libGroupLater"), items: shown.filter((l) => daysLeft(l.due, today) > 7) },
  ];
  return (
    <section className="panel">
      <div className="panel-head">
        <div><h2><BookOpen size={18} /> {t("libDeskTitle")}</h2><p className="muted">{loans ? t("libDeskCount", { n: loans.length, late: groups[0].items.length }) : t("loading")}</p></div>
      </div>
      <label className="lib-search">
        <Search size={16} aria-hidden="true" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("libSearch")} aria-label={t("libSearch")} />
      </label>
      {loans && !loans.length && <p className="muted">{t("libDeskEmpty")}</p>}
      {groups.filter((g) => g.items.length).map((g) => (
        <div key={g.key} className={"lib-group " + g.key}>
          <h3>{g.label} <span className="muted">({g.items.length})</span></h3>
          <ul className="lib-loans">
            {g.items.map((l) => {
              const badge = dueBadge(l.due, today, t);
              return (
                <li key={l.id} className={"lib-loan " + badge.tone}>
                  <div className="lib-loan-text">
                    <strong>{l.number && <span className="lib-no">#{l.number}</span>}{l.title}</strong>
                    <small>{l.name} · <bdi dir="ltr">{l.phone}</bdi></small>
                  </div>
                  <div className="lib-loan-due">
                    <bdi>{formatDue(l.due, lang)}</bdi>
                    <span className={"lib-badge " + badge.tone}>{badge.text}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

type DeskBook = {
  id: string; number: string; title: string; author: string | null; category: string | null; shelf: string | null; isbn: string | null; copies: number; created: string;
  loans: { loan: string; due: string; customer: string; name: string }[]; out: { loan: string; due: string; customer: string; name: string } | null; holds: number; held: number;
};
type BookForm = { id?: string; number: string; title: string; author: string; category: string; shelf: string; isbn: string; copies: string };
const emptyForm = (number = ""): BookForm => ({ number, title: "", author: "", category: "", shelf: "", isbn: "", copies: "1" });
const SHOW_STEP = 200;
type Extra = "author" | "category" | "shelf" | "isbn" | "copies";
const EXTRAS: Extra[] = ["author", "category", "shelf", "isbn", "copies"];

/** Lines in parts small enough for one request (the API takes up to 20 KB a request). */
function inParts<X>(items: X[], size: (x: X) => number, maxChars = 15_000, maxItems = IMPORT_MAX): X[][] {
  const parts: X[][] = [];
  let cur: X[] = [], total = 0;
  for (const it of items) {
    const n = size(it) + 1;
    if (cur.length && (total + n > maxChars || cur.length >= maxItems)) { parts.push(cur); cur = []; total = 0; }
    cur.push(it); total += n;
  }
  if (cur.length) parts.push(cur);
  return parts;
}

/** Sends books part by part; the totals, or null when the first part failed (what came before stays added). */
async function importParts(call: Call, payload: ({ text: string } | { rows: Record<string, string>[] })[]): Promise<{ added: number; skipped: number; bad: number } | null> {
  const sum = { added: 0, skipped: 0, bad: 0 };
  for (const part of payload) {
    const r = await call({ action: "book_import", ...part });
    if (!r) return sum.added ? sum : null;
    sum.added += r.added as number; sum.skipped += r.skipped as number; sum.bad += r.bad as number;
  }
  return sum;
}

/** The next free number after the highest numeric one ("" when the list has none). */
function nextNumber(books: DeskBook[]): string {
  const nums = books.map((b) => (/^\d+$/.test(b.number) ? Number(b.number) : NaN)).filter((n) => Number.isFinite(n));
  return nums.length ? String(Math.max(...nums) + 1) : "";
}

/** The fields of a book (new or edited): number and title, and the details folded under "more". */
function BookFields({ form, set, t, more, setMore }: { form: BookForm; set: (f: BookForm) => void; t: T; more: boolean; setMore: (v: boolean) => void }) {
  return (
    <>
      <div className="lib-add">
        <label><span>{t("libBookNo")}</span><input value={form.number} maxLength={BOOK_NO_MAX} dir="ltr" autoComplete="off" onChange={(e) => set({ ...form, number: e.target.value })} /></label>
        <label className="lib-add-title"><span>{t("libBookName")}</span><input value={form.title} maxLength={TITLE_MAX} autoComplete="off" onChange={(e) => set({ ...form, title: e.target.value })} placeholder={t("libBookName")} /></label>
        <label className="lib-copies"><span>{t("bookCopies")}</span><input type="number" min={1} max={99} inputMode="numeric" value={form.copies} onChange={(e) => set({ ...form, copies: e.target.value })} /></label>
      </div>
      <button type="button" className="text-btn lib-more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? t("bookLess") : t("bookMore")}</button>
      {more && (
        <div className="lib-more-fields">
          <label><span>{t("bookAuthor")}</span><input value={form.author} maxLength={80} onChange={(e) => set({ ...form, author: e.target.value })} /></label>
          <label><span>{t("bookCategory")}</span><input value={form.category} maxLength={40} list="lib-categories" onChange={(e) => set({ ...form, category: e.target.value })} /></label>
          <label><span>{t("bookShelf")}</span><input value={form.shelf} maxLength={20} onChange={(e) => set({ ...form, shelf: e.target.value })} /></label>
          <label><span>ISBN</span><input value={form.isbn} maxLength={17} dir="ltr" inputMode="numeric" onChange={(e) => set({ ...form, isbn: e.target.value })} /></label>
        </div>
      )}
    </>
  );
}

const formPayload = (f: BookForm) => ({ number: f.number.trim(), title: f.title.trim(), author: f.author, category: f.category, shelf: f.shelf, isbn: f.isbn, copies: Number(f.copies) || 1 });

/** The library's list of books: add, edit, remove, import from Excel, history, and where each copy is now. */
export function BooksPanel({ owner, t, lang, call }: { owner: boolean; t: T; lang: string; call: Call }) {
  const [books, setBooks] = useState<DeskBook[] | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "in" | "out" | "held">("all");
  const [category, setCategory] = useState("");
  const [form, setForm] = useState<BookForm>(emptyForm());
  const [more, setMore] = useState(false);
  const [edit, setEdit] = useState<BookForm | null>(null);
  const [editMore, setEditMore] = useState(true);
  const [delAsk, setDelAsk] = useState<string | null>(null);
  const [history, setHistory] = useState<{ book: DeskBook; loans: { id: string; created: string; due: string; returned: string | null; name: string }[] | null } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  // An Excel or CSV file: its rows, and which columns hold what.
  const [sheet, setSheet] = useState<{ name: string; rows: string[][] } | null>(null);
  const [cols, setCols] = useState<{ header: boolean; number: number; title: number } & Record<Extra, number>>({ header: true, number: 0, title: 1, author: -1, category: -1, shelf: -1, isbn: -1, copies: -1 });
  const [sheetError, setSheetError] = useState("");
  const [note, setNote] = useState("");
  const [show, setShow] = useState(SHOW_STEP);
  const [busy, setBusy] = useState(false);
  const [today] = useState(todayIL);
  async function refresh() {
    const r = await call({ action: "book_list" });
    const list = r ? (r.books as DeskBook[]) : [];
    setBooks(list);
    return list;
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- load once on open
  useEffect(() => { refresh().then((list) => setForm((f) => (f.number ? f : { ...f, number: nextNumber(list) }))); }, []);
  const all = books ?? [];
  const copies = all.reduce((n, b) => n + b.copies, 0);
  const outCopies = all.reduce((n, b) => n + b.loans.length, 0);
  const categories = [...new Set(all.map((b) => b.category).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b));
  const shown = all.filter((b) => {
    if (filter === "in" && b.loans.length >= b.copies) return false;
    if (filter === "out" && !b.loans.length) return false;
    if (filter === "held" && !b.holds) return false;
    if (category && b.category !== category) return false;
    const s = q.trim().toLowerCase();
    return !s || b.number.toLowerCase().startsWith(s) || b.title.toLowerCase().includes(s) || (b.author ?? "").toLowerCase().includes(s)
      || (b.isbn ?? "").toLowerCase().startsWith(s.replace(/[\s-]/g, "")) || b.loans.some((l) => l.name.toLowerCase().includes(s));
  });

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !form.number.trim() || !form.title.trim()) return;
    setBusy(true);
    const r = await call({ action: "book_save", ...formPayload(form) });
    setBusy(false);
    if (!r) return;
    const list = await refresh();
    setNote(t("libBookAdded", { n: form.number.trim(), title: form.title.trim() }));
    // The details often repeat (the same shelf or category): they stay for the next book.
    setForm({ ...emptyForm(nextNumber(list)), category: form.category, shelf: form.shelf, author: "" });
    document.querySelector<HTMLInputElement>(".lib-new input")?.focus();
  }
  async function saveEdit() {
    if (!edit || busy) return;
    setBusy(true);
    const r = await call({ action: "book_save", id: edit.id, ...formPayload(edit) });
    setBusy(false);
    if (r) { setEdit(null); refresh(); }
  }
  async function remove(id: string) {
    if (delAsk !== id) { setDelAsk(id); return; }
    setDelAsk(null);
    const r = await call({ action: "book_delete", id });
    if (r) refresh();
  }
  async function openHistory(b: DeskBook) {
    setHistory({ book: b, loans: null });
    const r = await call({ action: "book_history", id: b.id });
    setHistory({ book: b, loans: r ? (r.loans as { id: string; created: string; due: string; returned: string | null; name: string }[]) : [] });
  }
  async function openFile(file: File | undefined) {
    setSheetError(""); setSheet(null);
    if (!file) return;
    try {
      const rows = await readSheetFile(file);
      if (!rows.length) { setSheetError(t("libFileEmpty")); return; }
      setSheet({ name: file.name, rows });
      const g = guessColumns(rows);
      setCols({ ...g, ...(g.header ? guessExtraColumns(rows[0], [g.number, g.title]) : { author: -1, category: -1, shelf: -1, isbn: -1, copies: -1 }) });
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      setSheetError(t(code === "too_big" ? "libFileTooBig" : code === "old_excel" ? "libFileOldExcel" : "libFileBad"));
    }
  }
  // The file's books as the server takes them, only rows with a number and a title.
  const sheetBooks = useMemo(() => {
    if (!sheet) return [] as Record<string, string>[];
    return sheet.rows.slice(cols.header ? 1 : 0)
      .map((r) => {
        const row: Record<string, string> = { number: cleanBookNo(r[cols.number] ?? ""), title: cleanTitle(r[cols.title] ?? "") };
        for (const k of EXTRAS) if (cols[k] >= 0 && r[cols[k]]) row[k] = r[cols[k]];
        return row;
      })
      .filter((b) => b.number && b.title);
  }, [sheet, cols]);
  const sheetWidth = sheet ? Math.max(...sheet.rows.slice(0, 50).map((r) => r.length), 2) : 0;
  const colName = (i: number) => {
    const letter = i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + i - 26)}`;
    const head = cols.header ? sheet?.rows[0]?.[i] : "";
    return head ? `${letter} · ${head}` : t("libColumn", { c: letter });
  };
  async function importSheet() {
    if (busy || !sheetBooks.length) return;
    setBusy(true);
    const skippedRows = (sheet!.rows.length - (cols.header ? 1 : 0)) - sheetBooks.length;
    const parts = inParts(sheetBooks, (b) => JSON.stringify(b).length).map((rows) => ({ rows }));
    const sum = await importParts(call, parts);
    setBusy(false);
    if (!sum) return;
    const list = await refresh();
    setForm((f) => ({ ...f, number: nextNumber(list) }));
    setSheet(null); setImportOpen(false);
    setNote(t("libImported", { added: sum.added, skipped: sum.skipped, bad: sum.bad + skippedRows }));
  }
  async function runImport() {
    if (busy || !importText.trim()) return;
    setBusy(true);
    const lines = importText.split(/\r?\n/).filter((l) => l.trim());
    const r = await importParts(call, inParts(lines, (l) => l.length).map((part) => ({ text: part.join("\n") })));
    setBusy(false);
    if (!r) return;
    const list = await refresh();
    setForm((f) => ({ ...f, number: nextNumber(list) }));
    setImportText(""); setImportOpen(false);
    setNote(t("libImported", { added: r.added, skipped: r.skipped, bad: r.bad }));
  }
  const colSelect = (key: "number" | "title" | Extra, label: string, optional: boolean) => (
    <label key={key}><span>{label}</span>
      <select value={cols[key]} onChange={(e) => setCols({ ...cols, [key]: Number(e.target.value) })}>
        {optional && <option value={-1}>{t("libColNone")}</option>}
        {Array.from({ length: sheetWidth }, (_, i) => <option key={i} value={i}>{colName(i)}</option>)}
      </select>
    </label>
  );
  const extraLabel: Record<Extra, string> = { author: t("bookAuthor"), category: t("bookCategory"), shelf: t("bookShelf"), isbn: "ISBN", copies: t("bookCopies") };

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2><Library size={18} /> {t("libBooksTitle")}</h2>
          <p className="muted">{books ? t("libBooksCount2", { n: all.length, copies, out: outCopies, shelf: copies - outCopies }) : t("loading")}</p>
        </div>
        {owner && <button type="button" className="btn soft small" aria-expanded={importOpen} onClick={() => setImportOpen(!importOpen)}><Upload size={14} />{t("libImport")}</button>}
      </div>
      <datalist id="lib-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      {importOpen && (
        <div className="lib-import">
          <label className="lib-file">
            <FileSpreadsheet size={22} aria-hidden="true" />
            <span><strong>{t("libFilePick")}</strong><small>{t("libFileHint")}</small></span>
            <input type="file" accept=".xlsx,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          {sheetError && <p className="form-error" role="alert">{sheetError}</p>}
          {sheet && (
            <div className="lib-sheet">
              <p className="form-hint"><strong><bdi>{sheet.name}</bdi></strong> · {t("libFileRows", { n: sheet.rows.length })}</p>
              <div className="lib-sheet-cols">
                {colSelect("number", t("libBookNo"), false)}
                {colSelect("title", t("libBookName"), false)}
                {EXTRAS.map((k) => colSelect(k, extraLabel[k], true))}
                <label className="check"><input type="checkbox" checked={cols.header} onChange={(e) => setCols({ ...cols, header: e.target.checked })} /> {t("libFileHeader")}</label>
              </div>
              <div className="table-wrap">
                <table className="lib-sheet-preview">
                  <thead><tr><th>{t("libBookNo")}</th><th>{t("libBookName")}</th>{EXTRAS.filter((k) => cols[k] >= 0).map((k) => <th key={k}>{extraLabel[k]}</th>)}</tr></thead>
                  <tbody>
                    {sheetBooks.slice(0, 6).map((b, i) => <tr key={i}><td dir="ltr">{b.number}</td><td>{b.title}</td>{EXTRAS.filter((k) => cols[k] >= 0).map((k) => <td key={k}>{b[k] ?? ""}</td>)}</tr>)}
                  </tbody>
                </table>
              </div>
              <p className="form-hint">{t("libFileReady", { n: sheetBooks.length, skip: sheet.rows.length - (cols.header ? 1 : 0) - sheetBooks.length })}</p>
              <div className="form-actions">
                <button type="button" className="btn primary" disabled={busy || !sheetBooks.length} onClick={importSheet}><Upload size={14} />{busy ? t("sending") : t("libFileGo", { n: sheetBooks.length })}</button>
                <button type="button" className="btn soft" onClick={() => setSheet(null)}>{t("cancel")}</button>
              </div>
            </div>
          )}
          {!sheet && <p className="lib-or">{t("libOrPaste")}</p>}
          {!sheet && <p className="form-hint">{t("libImportHint")}</p>}
          {!sheet && <textarea rows={6} dir="auto" value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={"1, הנסיך הקטן\n2, הארי פוטר ואבן החכמים\n3, Matilda"} aria-label={t("libImport")} />}
          {!sheet && (
            <div className="form-actions">
              <button type="button" className="btn primary" disabled={busy || !importText.trim()} onClick={runImport}><Upload size={14} />{busy ? t("sending") : t("libImportGo")}</button>
              <button type="button" className="btn soft" onClick={() => setImportOpen(false)}>{t("cancel")}</button>
            </div>
          )}
        </div>
      )}
      <form className="lib-new" onSubmit={add}>
        <BookFields form={form} set={setForm} t={t} more={more} setMore={setMore} />
        <button className="btn primary" disabled={busy || !form.number.trim() || !form.title.trim()}><BookPlus size={16} />{t("libAddBook")}</button>
      </form>
      {note && <p className="form-hint lib-note" role="status">{note}</p>}
      <div className="lib-filters">
        <label className="lib-search">
          <Search size={16} aria-hidden="true" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setShow(SHOW_STEP); }} placeholder={t("libBooksSearch2")} aria-label={t("libBooksSearch2")} />
        </label>
        {categories.length > 0 && (
          <select className="lib-cat" value={category} aria-label={t("bookCategory")} onChange={(e) => { setCategory(e.target.value); setShow(SHOW_STEP); }}>
            <option value="">{t("bookAllCategories")}</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
        <div className="seg" role="group" aria-label={t("libBooksTitle")}>
          {(["all", "in", "out", "held"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => { setFilter(k); setShow(SHOW_STEP); }}>{t(k === "all" ? "libAll" : k === "in" ? "libOnShelf" : k === "out" ? "libBookIsOut" : "holdsShort")}</button>
          ))}
        </div>
      </div>
      {books && !books.length && <p className="muted">{t("libBooksEmpty")}</p>}
      <ul className="lib-books">
        {shown.slice(0, show).map((b) => {
          const lateLoans = b.loans.filter((l) => daysLeft(l.due, today) < 0);
          const free = b.copies - b.loans.length;
          return (
            <li key={b.id} className={"lib-book" + (lateLoans.length ? " late" : "")}>
              {edit?.id === b.id ? (
                <form className="lib-edit" onSubmit={(e) => { e.preventDefault(); saveEdit(); }}>
                  <BookFields form={edit} set={setEdit} t={t} more={editMore} setMore={setEditMore} />
                  <div className="form-actions">
                    <button className="btn primary small" disabled={busy || !edit.number.trim() || !edit.title.trim()}><Check size={14} />{t("save")}</button>
                    <button type="button" className="btn soft small" onClick={() => setEdit(null)}>{t("cancel")}</button>
                  </div>
                </form>
              ) : (
                <>
                  <span className="lib-no big" dir="ltr">#{b.number}</span>
                  <div className="lib-book-text">
                    <strong>{b.title}</strong>
                    {(b.author || b.category || b.shelf) && <small>{[b.author, b.category, b.shelf ? t("bookShelfN", { s: b.shelf }) : ""].filter(Boolean).join(" · ")}</small>}
                    <span className="lib-book-state">
                      {free > 0 ? <small className="lib-badge ok">{b.copies > 1 ? t("libCopiesFree", { n: free, of: b.copies }) : t("libOnShelf")}</small> : null}
                      {b.loans.slice(0, 3).map((l) => {
                        const late = daysLeft(l.due, today) < 0;
                        return <small key={l.loan} className={late ? "lib-badge late" : "lib-badge soon"}>{t("libWithReader", { name: l.name, date: formatDue(l.due, lang, false) })}{late ? ` · ${t("libLateDays", { n: -daysLeft(l.due, today) })}` : ""}</small>;
                      })}
                      {b.loans.length > 3 && <small className="muted">+{b.loans.length - 3}</small>}
                      {b.holds > 0 && <small className="lib-badge hold"><Bookmark size={11} /> {t("holdsWaitingN", { n: b.holds })}</small>}
                    </span>
                  </div>
                  <div className="lib-book-actions">
                    <button type="button" className="icon-btn" aria-label={t("bookHistory")} title={t("bookHistory")} onClick={() => openHistory(b)}><History size={15} /></button>
                    <button type="button" className="icon-btn" aria-label={t("libEditBook", { n: b.number })} title={t("edit")}
                      onClick={() => setEdit({ id: b.id, number: b.number, title: b.title, author: b.author ?? "", category: b.category ?? "", shelf: b.shelf ?? "", isbn: b.isbn ?? "", copies: String(b.copies) })}><Pencil size={15} /></button>
                    {owner && (
                      <button type="button" className={delAsk === b.id ? "btn small danger-soft" : "icon-btn"} disabled={b.loans.length > 0} title={b.loans.length ? t("err_book_out") : t("libRemoveBook")}
                        aria-label={t("libRemoveBook")} onClick={() => remove(b.id)}>
                        <Trash2 size={15} />{delAsk === b.id ? t("libRemoveAgain") : null}
                      </button>
                    )}
                  </div>
                </>
              )}
              {history?.book.id === b.id && (
                <div className="lib-history">
                  <div className="lib-history-head"><strong>{t("bookHistoryOf", { title: b.title })}</strong><button type="button" className="icon-btn" aria-label={t("close")} onClick={() => setHistory(null)}><X size={15} /></button></div>
                  {!history.loans ? <p className="muted">{t("loading")}</p> : !history.loans.length ? <p className="muted">{t("bookNeverLent")}</p> : (
                    <div className="table-wrap">
                      <table className="lib-history-table">
                        <thead><tr><th>{t("libReaderCol")}</th><th>{t("histLent")}</th><th>{t("histDue")}</th><th>{t("histReturned")}</th></tr></thead>
                        <tbody>
                          {history.loans.map((l) => (
                            <tr key={l.id}><td>{l.name}</td><td>{ilDay(l.created)}</td><td>{formatDue(l.due, lang, false)}</td><td>{l.returned ? ilDay(l.returned) : <span className="lib-badge soon">{t("histStillOut")}</span>}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {shown.length > show && <button type="button" className="btn soft sx-wide" onClick={() => setShow(show + SHOW_STEP)}>{t("libShowMore", { n: shown.length - show })}</button>}
    </section>
  );
}

type Reader = { id: string; name: string; last_name: string | null; birth_date: string | null; phone: string; created: string; parent: string | null; family: string; out: number; late: number; total: number; last_loan: string | null };

/** The readers: details (name, phone, date of birth and age), books now and late; edit details; open at the station. */
export function ReadersPanel({ owner, t, call, openReader, lang = "he" }: { owner: boolean; t: T; call: Call; openReader?: (id: string) => void; lang?: string }) {
  const [history, setHistory] = useState<{ id: string; loans: { id: string; title: string; number: string | null; created: string; due: string; returned: string | null }[] | null } | null>(null);
  const [readers, setReaders] = useState<Reader[] | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "out" | "late">("all");
  const [edit, setEdit] = useState<{ id: string; first: string; last: string; birth: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(SHOW_STEP);
  const [today] = useState(todayIL);
  async function refresh() {
    const r = await call({ action: "reader_list" });
    setReaders(r ? (r.readers as Reader[]) : []);
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- load once on open
  useEffect(() => { refresh(); }, []);
  // A family stays together: the parent, then the children on the parent's phone.
  const sorted = useMemo(() => {
    const list = readers ?? [];
    const byFamily = new Map<string, Reader[]>();
    for (const r of list) byFamily.set(r.family, [...(byFamily.get(r.family) ?? []), r]);
    return list.filter((r) => !r.parent || !list.some((x) => x.id === r.parent)).flatMap((r) => [r, ...(byFamily.get(r.id) ?? []).filter((x) => x.parent)]);
  }, [readers]);
  async function openHistory(r: Reader) {
    if (history?.id === r.id) { setHistory(null); return; }
    setHistory({ id: r.id, loans: null });
    const res = await call({ action: "reader_history", customer: r.id });
    setHistory({ id: r.id, loans: res ? (res.loans as { id: string; title: string; number: string | null; created: string; due: string; returned: string | null }[]) : [] });
  }
  const shown = sorted.filter((r) => {
    if (filter === "out" && !r.out) return false;
    if (filter === "late" && !r.late) return false;
    const s = q.trim().toLowerCase();
    return !s || r.name.toLowerCase().includes(s) || r.phone.replace(/\D/g, "").includes(s.replace(/\D/g, "") || "\u0000");
  });
  const withBooks = (readers ?? []).filter((r) => r.out).length;
  const late = (readers ?? []).filter((r) => r.late).length;
  function startEdit(r: Reader) {
    const last = r.last_name ?? "";
    const first = last && r.name.endsWith(" " + last) ? r.name.slice(0, -last.length - 1) : r.name;
    setEdit({ id: r.id, first, last, birth: r.birth_date ?? "" });
  }
  async function save() {
    if (!edit || busy) return;
    setBusy(true);
    const r = await call({ action: "reader_save", customer: edit.id, firstName: edit.first, lastName: edit.last, birthDate: edit.birth });
    setBusy(false);
    if (r) { setEdit(null); refresh(); }
  }
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2><Users size={18} /> {t("libReadersTitle")}</h2>
          <p className="muted">{readers ? t("libReadersCount", { n: readers.length, out: withBooks, late }) : t("loading")}</p>
        </div>
      </div>
      <div className="lib-filters">
        <label className="lib-search">
          <Search size={16} aria-hidden="true" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setShow(SHOW_STEP); }} placeholder={t("libReadersSearch")} aria-label={t("libReadersSearch")} />
        </label>
        <div className="seg" role="group" aria-label={t("libReadersTitle")}>
          {(["all", "out", "late"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => { setFilter(k); setShow(SHOW_STEP); }}>{t(k === "all" ? "libAll" : k === "out" ? "libWithBooks" : "libGroupLate")}</button>
          ))}
        </div>
      </div>
      {readers && !readers.length && <p className="muted">{t("libReadersEmpty")}</p>}
      <ul className="lib-readers">
        {shown.slice(0, show).map((r) => (
          <li key={r.id} className={"lib-reader" + (r.late ? " late" : "") + (r.parent ? " child" : "")}>
            {edit?.id === r.id ? (
              <form className="lib-reader-edit" onSubmit={(e) => { e.preventDefault(); save(); }}>
                <label><span>{t("readerFirst")}</span><input value={edit.first} maxLength={40} onChange={(e) => setEdit({ ...edit, first: e.target.value })} /></label>
                <label><span>{t("readerLast")}</span><input value={edit.last} maxLength={40} onChange={(e) => setEdit({ ...edit, last: e.target.value })} /></label>
                <label><span>{t("readerBirth")}</span><input type="date" value={edit.birth} max={today} min="1900-01-01" onChange={(e) => setEdit({ ...edit, birth: e.target.value })} /></label>
                <div className="form-actions">
                  <button className="btn primary small" disabled={busy || !edit.first.trim() || !edit.last.trim() || !edit.birth}><Check size={14} />{t("save")}</button>
                  <button type="button" className="btn soft small" onClick={() => setEdit(null)}>{t("cancel")}</button>
                </div>
              </form>
            ) : (
              <>
                <span className="st-avatar" aria-hidden="true">{r.name.charAt(0)}</span>
                <div className="lib-reader-text">
                  <strong>{r.name}{r.parent ? <span className="lib-badge hold">{t("familyChild")}</span> : null}</strong>
                  <small>
                    <bdi dir="ltr">{r.phone}</bdi>
                    {r.birth_date ? <> · {t("readerBornAge", { date: ilDay(`${r.birth_date}T12:00:00Z`), age: ageOn(r.birth_date, today) })}</> : <> · <span className="muted">{t("readerNoBirth")}</span></>}
                  </small>
                </div>
                <div className="lib-reader-stats">
                  <span className={"lib-badge " + (r.late ? "late" : r.out ? "soon" : "ok")}>
                    {r.late ? t("readerLate", { n: r.late, out: r.out }) : r.out ? t("readerOut", { n: r.out }) : t("readerNone")}
                  </span>
                  <small className="muted">{t("readerTotal", { n: r.total })}</small>
                </div>
                <div className="lib-book-actions">
                  <button type="button" className="icon-btn" aria-label={t("readerHistory")} title={t("readerHistory")} aria-expanded={history?.id === r.id} onClick={() => openHistory(r)}><History size={15} /></button>
                  <button type="button" className="icon-btn" aria-label={t("readerEdit", { name: r.name })} title={t("edit")} onClick={() => startEdit(r)}><Pencil size={15} /></button>
                  {openReader && <button type="button" className="btn soft small" onClick={() => openReader(r.id)}><ExternalLink size={14} />{t("readerOpen")}</button>}
                </div>
              </>
            )}
            {history?.id === r.id && (
              <div className="lib-history">
                {!history.loans ? <p className="muted">{t("loading")}</p> : !history.loans.length ? <p className="muted">{t("readerNeverBorrowed")}</p> : (
                  <div className="table-wrap">
                    <table className="lib-history-table">
                      <thead><tr><th>{t("libBookName")}</th><th>{t("histLent")}</th><th>{t("histDue")}</th><th>{t("histReturned")}</th></tr></thead>
                      <tbody>
                        {history.loans.map((l) => (
                          <tr key={l.id}><td>{l.number && <span className="lib-no">#{l.number}</span>}{l.title}</td><td>{ilDay(l.created)}</td><td>{formatDue(l.due, lang, false)}</td><td>{l.returned ? ilDay(l.returned) : <span className="lib-badge soon">{t("histStillOut")}</span>}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {shown.length > show && <button type="button" className="btn soft sx-wide" onClick={() => setShow(show + SHOW_STEP)}>{t("libShowMore", { n: shown.length - show })}</button>}
      {!owner && <p className="form-hint">{t("readerStaffPhone")}</p>}
    </section>
  );
}

export function LoanSettings({ business, t, call, reload }: { business: LibraryBusiness; t: T; call: Call; reload: () => void }) {
  const [days, setDays] = useState(String(business.loan_days ?? 14));
  const [extDays, setExtDays] = useState(String(business.loan_ext_days ?? 7));
  const [maxExt, setMaxExt] = useState(String(business.loan_max_ext ?? 2));
  const [remind, setRemind] = useState<LoanRemind>(() => parseRemind(business.loan_remind ?? null));
  const [maxBooks, setMaxBooks] = useState(String(business.loan_max_books ?? 0));
  const [blockLate, setBlockLate] = useState(!!business.loan_block_late);
  const [holdDays, setHoldDays] = useState(String(business.hold_days ?? 3));
  const [saved, setSaved] = useState(false);
  const change = <K extends keyof LoanRemind>(k: K, v: Partial<LoanRemind[K]>) => { setRemind({ ...remind, [k]: { ...remind[k], ...v } }); setSaved(false); };
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const r = await call({ action: "set_loans", days: Number(days), extDays: Number(extDays), maxExt: Number(maxExt), remind });
    const rules = r && await call({ action: "lib_rules", maxBooks: Number(maxBooks), blockLate, holdDays: Number(holdDays) });
    if (r && rules) { setSaved(true); reload(); }
  }
  const timeSelect = (value: string, onChange: (v: string) => void, label: string) => (
    <select value={value} aria-label={label} onChange={(e) => onChange(e.target.value)} dir="ltr">
      {REMIND_TIMES.map((x) => <option key={x} value={x}>{x}</option>)}
    </select>
  );
  return (
    <form className="settings-grid lib-settings-grid" onSubmit={save}>
      <section className="panel">
        <h2><Settings2 size={18} /> {t("libSettings")}</h2>
        <div className="lib-settings">
          <label><span>{t("libSetDays")}</span><input type="number" min={1} max={120} inputMode="numeric" value={days} onChange={(e) => { setDays(e.target.value); setSaved(false); }} /></label>
          <label><span>{t("libSetExtDays")}</span><input type="number" min={1} max={60} inputMode="numeric" value={extDays} onChange={(e) => { setExtDays(e.target.value); setSaved(false); }} /></label>
          <label><span>{t("libSetMaxExt")}</span><input type="number" min={0} max={10} inputMode="numeric" value={maxExt} onChange={(e) => { setMaxExt(e.target.value); setSaved(false); }} /></label>
          <small className="form-hint">{t("libSetHint", { ext: Number(extDays) || 0, max: Number(maxExt) || 0 })}</small>
        </div>
      </section>
      <section className="panel">
        <h2><BookOpen size={18} /> {t("rulesTitle")}</h2>
        <div className="lib-settings">
          <label><span>{t("rulesMaxBooks")}</span><input type="number" min={0} max={50} inputMode="numeric" value={maxBooks} onChange={(e) => { setMaxBooks(e.target.value); setSaved(false); }} /></label>
          <small className="form-hint">{t("rulesMaxHint")}</small>
          <label className="check"><input type="checkbox" checked={blockLate} onChange={(e) => { setBlockLate(e.target.checked); setSaved(false); }} /> {t("rulesBlockLate")}</label>
          <label><span>{t("rulesHoldDays")}</span><input type="number" min={1} max={30} inputMode="numeric" value={holdDays} onChange={(e) => { setHoldDays(e.target.value); setSaved(false); }} /></label>
          <small className="form-hint">{t("rulesHint")}</small>
        </div>
      </section>
      <section className="panel">
        <h2><Bell size={18} /> {t("libRemindTitle")}</h2>
        <p className="form-hint">{t("libRemindIntro")}</p>
        <div className="lib-remind">
          <div className={"lib-remind-row" + (remind.w.on ? "" : " off")}>
            <label className="check"><input type="checkbox" checked={remind.w.on} onChange={(e) => change("w", { on: e.target.checked })} /> {t("libRemindEarly")}</label>
            <span className="lib-remind-when">
              <select value={remind.w.days} aria-label={t("libRemindDays")} disabled={!remind.w.on} onChange={(e) => change("w", { days: Number(e.target.value) })}>
                {Array.from({ length: REMIND_DAYS_MAX - REMIND_DAYS_MIN + 1 }, (_, i) => i + REMIND_DAYS_MIN).map((d) => <option key={d} value={d}>{t("libRemindDaysN", { n: d })}</option>)}
              </select>
              <span>{t("libRemindAt")}</span>
              {timeSelect(remind.w.time, (v) => change("w", { time: v }), t("libRemindTime"))}
            </span>
          </div>
          <div className={"lib-remind-row" + (remind.d1.on ? "" : " off")}>
            <label className="check"><input type="checkbox" checked={remind.d1.on} onChange={(e) => change("d1", { on: e.target.checked })} /> {t("libRemindDayBefore")}</label>
            <span className="lib-remind-when"><span>{t("libRemindAt")}</span>{timeSelect(remind.d1.time, (v) => change("d1", { time: v }), t("libRemindTime"))}</span>
          </div>
          <div className={"lib-remind-row" + (remind.d0.on ? "" : " off")}>
            <label className="check"><input type="checkbox" checked={remind.d0.on} onChange={(e) => change("d0", { on: e.target.checked })} /> {t("libRemindDay")}</label>
            <span className="lib-remind-when"><span>{t("libRemindAt")}</span>{timeSelect(remind.d0.time, (v) => change("d0", { time: v }), t("libRemindTime"))}</span>
          </div>
        </div>
        <small className="form-hint">{t("libRemindHint")}</small>
      </section>
      <div className="lib-settings-save"><button className="btn primary">{saved ? t("saved") : t("save")}</button></div>
    </form>
  );
}
