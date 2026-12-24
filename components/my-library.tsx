"use client";

// "My Library" (/library): the screens a library has beyond the reader's card at the desk. The home page with
// today's numbers, reservations, a quick return by scanning a book, the reports, and stock-taking.

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, BarChart3, BookOpen, Bookmark, Check, ClipboardCheck, Download, Library, ListChecks, Plus, RotateCcw, ScanBarcode, Search, Undo2, UserPlus, Users, X,
} from "lucide-react";
import { BookScanner } from "./book-scanner";
import { daysLeft, formatDue, ilDay, israelDate } from "../lib/library";
import { quickRange, toCsv, type Quick } from "../lib/activity-report";

type T = (key: string, vars?: Record<string, string | number>) => string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each action answers with its own shape
type Call = (b: Record<string, unknown>) => Promise<any>;

function todayIL(): string {
  return israelDate(new Date());
}

/** Saves a CSV from the page (Excel opens it in Hebrew and Arabic). */
function saveCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Report = {
  from: string; to: string;
  totals: { loans: number; readers: number; returns: number; joined: number; out: number; late_now: number; books: number };
  books: { number: string; title: string; n: number }[];
  readers: { id: string; name: string; birth_date: string | null; n: number }[];
  categories: { category: string; n: number }[];
  months: { month: string; n: number }[];
  late: { id: string; title: string; number: string | null; due: string; customer: string; name: string; phone: string }[];
};

/** The library's home: today's numbers and the shortcuts to the desk. */
export function LibraryHome({ t, lang, call, go, newReader, openReader }: {
  t: T; lang: string; call: Call;
  go: (view: string) => void; newReader: () => void; openReader: (id: string) => void;
}) {
  const [r, setR] = useState<Report | null>(null);
  const [holds, setHolds] = useState<{ ready: string | null }[]>([]);
  const [today] = useState(todayIL);
  useEffect(() => {
    const m = quickRange("month", todayIL());
    call({ action: "lib_report", ...m }).then((x: Report | null) => x && setR(x));
    call({ action: "hold_list" }).then((x: { holds: { ready: string | null }[] } | null) => x && setHolds(x.holds));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on open
  }, []);
  const ready = holds.filter((h) => h.ready).length;
  const tiles: [string, number | string, string, string][] = r ? [
    [t("homeOut"), r.totals.out, "lib_loans", ""],
    [t("homeLate"), r.totals.late_now, "lib_loans", r.totals.late_now ? "bad" : ""],
    [t("homeHoldsReady"), ready, "lib_holds", ready ? "good" : ""],
    [t("homeHoldsWaiting"), holds.length - ready, "lib_holds", ""],
    [t("homeLoansMonth"), r.totals.loans, "lib_reports", ""],
    [t("homeReadersMonth"), r.totals.readers, "lib_reports", ""],
    [t("homeJoinedMonth"), r.totals.joined, "lib_readers", ""],
    [t("homeBooks"), r.totals.books, "lib_books", ""],
  ] : [];
  return (
    <div className="mylib-home">
      <div className="mylib-actions">
        <button type="button" className="btn primary big" onClick={() => go("station")}><ScanBarcode size={20} />{t("homeDesk")}</button>
        <button type="button" className="btn soft big" onClick={() => go("lib_return")}><Undo2 size={20} />{t("homeQuickReturn")}</button>
        <button type="button" className="btn soft big" onClick={newReader}><UserPlus size={20} />{t("readerNew")}</button>
      </div>
      <section className="stats mylib-tiles">
        {!r && <p className="muted">{t("loading")}</p>}
        {tiles.map(([label, n, view, tone]) => (
          <button key={label} type="button" className={"stat mylib-tile " + tone} onClick={() => go(view)}>
            <span className="stat-label">{label}</span><strong>{n}</strong>
          </button>
        ))}
      </section>
      {r && r.late.length > 0 && (
        <section className="panel">
          <h2><AlertTriangle size={18} /> {t("homeLateList", { n: r.late.length })}</h2>
          <ul className="lib-loans">
            {r.late.slice(0, 8).map((l) => (
              <li key={l.id} className="lib-loan late">
                <div className="lib-loan-text">
                  <strong>{l.number && <span className="lib-no">#{l.number}</span>}{l.title}</strong>
                  <small>{l.name} · <bdi dir="ltr">{l.phone}</bdi></small>
                </div>
                <div className="lib-loan-due">
                  <bdi>{formatDue(l.due, lang, false)}</bdi>
                  <span className="lib-badge late">{t("libLateDays", { n: -daysLeft(l.due, today) })}</span>
                  <button type="button" className="btn soft small" onClick={() => openReader(l.customer)}>{t("readerOpen")}</button>
                </div>
              </li>
            ))}
          </ul>
          {r.late.length > 8 && <button type="button" className="text-btn" onClick={() => go("lib_loans")}>{t("homeAllLate")}</button>}
        </section>
      )}
    </div>
  );
}

type HoldRow = { id: string; created: string; ready: string | null; until: string | null; book: string; number: string; title: string; customer: string; name: string; place: number };

/** Every reservation: books back and waiting for their reader first, then the line for books still out. */
export function HoldsPanel({ t, lang, call, openReader }: { t: T; lang: string; call: Call; openReader: (id: string) => void }) {
  const [holds, setHolds] = useState<HoldRow[] | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const load = async () => { const r = await call({ action: "hold_list" }); setHolds(r ? (r.holds as HoldRow[]) : []); };
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- load once on open
  useEffect(() => { load(); }, []);
  async function cancel(id: string) {
    if (ask !== id) { setAsk(id); return; }
    setAsk(null);
    if (await call({ action: "hold_cancel", id })) load();
  }
  const shown = (holds ?? []).filter((h) => !q.trim() || `${h.number} ${h.title} ${h.name}`.toLowerCase().includes(q.trim().toLowerCase()));
  const ready = shown.filter((h) => h.ready);
  const waiting = shown.filter((h) => !h.ready);
  const row = (h: HoldRow) => (
    <li key={h.id} className={"lib-loan " + (h.ready ? "ok" : "")}>
      <div className="lib-loan-text">
        <strong><span className="lib-no">#{h.number}</span>{h.title}</strong>
        <small>{h.name} · {h.ready && h.until ? t("holdReadyUntil", { date: formatDue(h.until, lang, false) }) : t("holdPlace", { n: h.place, date: ilDay(h.created) })}</small>
      </div>
      <div className="lib-loan-actions">
        <button type="button" className="btn soft small" onClick={() => openReader(h.customer)}>{t("readerOpen")}</button>
        <button type="button" className={"btn small " + (ask === h.id ? "danger-soft" : "soft")} onClick={() => cancel(h.id)}><X size={14} />{ask === h.id ? t("holdCancelAgain") : t("holdCancel")}</button>
      </div>
    </li>
  );
  return (
    <section className="panel">
      <div className="panel-head"><div><h2><Bookmark size={18} /> {t("holdsTitle")}</h2><p className="muted">{holds ? t("holdsCount", { ready: ready.length, waiting: waiting.length }) : t("loading")}</p></div></div>
      <p className="form-hint">{t("holdsIntro")}</p>
      <label className="lib-search"><Search size={16} aria-hidden="true" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("libSearch")} aria-label={t("libSearch")} /></label>
      {holds && !holds.length && <p className="muted">{t("holdsEmpty")}</p>}
      {ready.length > 0 && <div className="lib-group"><h3>{t("holdsReadyGroup")} <span className="muted">({ready.length})</span></h3><ul className="lib-loans">{ready.map(row)}</ul></div>}
      {waiting.length > 0 && <div className="lib-group"><h3>{t("holdsWaitingGroup")} <span className="muted">({waiting.length})</span></h3><ul className="lib-loans">{waiting.map(row)}</ul></div>}
    </section>
  );
}

type Found = { book: { id: string; number: string; title: string; author: string | null; shelf: string | null; copies: number }; loans: { id: string; due: string; created: string; customer: string; name: string }[] };

/** A book comes back: scan or type its number (or ISBN), and return it from whoever has it. */
export function QuickReturn({ t, lang, call, notify }: { t: T; lang: string; call: Call; notify: (s: string, bad?: boolean) => void }) {
  const [code, setCode] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [scan, setScan] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ title: string; name: string; held?: string }[]>([]);
  const [today] = useState(todayIL);
  async function find(value: string) {
    const v = value.trim();
    if (!v) return;
    setBusy(true);
    const r = await call({ action: "book_find", code: v });
    setBusy(false);
    if (!r) { setFound(null); return; }
    setFound(r as Found);
    // One copy out: it comes back with one more tap (no guessing between readers).
  }
  async function giveBack(l: Found["loans"][number]) {
    if (!found || busy) return;
    setBusy(true);
    const r = await call({ action: "return", customer: l.customer, loan: l.id, requestId: crypto.randomUUID() });
    setBusy(false);
    if (!r) return;
    const held = r.held as { name: string; until: string } | undefined;
    setDone([{ title: found.book.title, name: l.name, held: held ? t("returnHeldFor", { name: held.name, date: formatDue(held.until, lang, false) }) : undefined }, ...done].slice(0, 20));
    notify(held ? t("returnHeldFor", { name: held.name, date: formatDue(held.until, lang, false) }) : t("libReturned", { title: found.book.title }));
    setFound(null); setCode("");
    document.querySelector<HTMLInputElement>(".quick-return input")?.focus();
  }
  return (
    <section className="panel quick-return">
      <h2><Undo2 size={18} /> {t("quickReturnTitle")}</h2>
      <p className="form-hint">{t("quickReturnHint")}</p>
      <form className="lib-input-scan" onSubmit={(e) => { e.preventDefault(); find(code); }}>
        <input value={code} autoFocus enterKeyHint="search" placeholder={t("quickReturnPh")} aria-label={t("quickReturnPh")} onChange={(e) => { setCode(e.target.value); setFound(null); }} />
        <button type="button" className="icon-btn" aria-label={t("scanBook")} onClick={() => setScan(true)}><ScanBarcode size={18} /></button>
        <button className="btn primary" disabled={busy || !code.trim()}><Search size={16} />{t("quickReturnFind")}</button>
      </form>
      {scan && <BookScanner t={t} onClose={() => setScan(false)} onCode={(c) => { setCode(c); find(c); }} />}
      {found && (
        <div className="sx-box">
          <div className="sx-box-head"><span className="lib-no big">#{found.book.number}</span><strong>{found.book.title}</strong></div>
          {!found.loans.length ? <p className="muted">{t("quickReturnNotOut")}</p> : (
            <ul className="lib-loans">
              {found.loans.map((l) => {
                const late = daysLeft(l.due, today) < 0;
                return (
                  <li key={l.id} className={"lib-loan " + (late ? "late" : "")}>
                    <div className="lib-loan-text"><strong>{l.name}</strong><small>{t("libReturnBy")} {formatDue(l.due, lang, false)}{late ? ` · ${t("libLateDays", { n: -daysLeft(l.due, today) })}` : ""}</small></div>
                    <button type="button" className="btn primary" disabled={busy} onClick={() => giveBack(l)}><Check size={16} />{t("libReturn")}</button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {done.length > 0 && (
        <div className="lib-group">
          <h3>{t("quickReturnDone")}</h3>
          <ul className="quick-done">{done.map((d, i) => <li key={i}><Check size={14} /> {d.title} · {d.name}{d.held ? <> · <strong>{d.held}</strong></> : null}</li>)}</ul>
        </div>
      )}
    </section>
  );
}

/** Reports for any dates: loans, readers, the most lent books and active readers, categories, and books late now. */
export function LibraryReports({ t, lang, call, openReader }: { t: T; lang: string; call: Call; openReader: (id: string) => void }) {
  const [range, setRange] = useState(() => quickRange("month", todayIL()));
  const [r, setR] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [today] = useState(todayIL);
  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading the report for the dates picked
    setBusy(true);
    call({ action: "lib_report", ...range }).then((x: Report | null) => { if (live) { setR(x); setBusy(false); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when the dates change
  }, [range.from, range.to]);
  const max = Math.max(1, ...(r?.months ?? []).map((m) => m.n));
  const csv = () => {
    if (!r) return;
    saveCsv(`library-${r.from}_${r.to}.csv`, [
      [t("repMostBooks")], [t("libBookNo"), t("libBookName"), t("repLoans")], ...r.books.map((b) => [b.number, b.title, b.n]), [],
      [t("repActiveReaders")], [t("libReaderCol"), t("repLoans")], ...r.readers.map((x) => [x.name, x.n]), [],
      [t("repCategories")], [t("bookCategory"), t("repLoans")], ...r.categories.map((c) => [c.category || t("repNoCategory"), c.n]), [],
      [t("repLateNow")], [t("libBookNo"), t("libBookName"), t("libReaderCol"), t("acPhone"), t("histDue")], ...r.late.map((l) => [l.number ?? "", l.title, l.name, l.phone, l.due]),
    ]);
  };
  return (
    <div className="mylib-reports">
      <section className="panel act-filters">
        <div className="act-dates">
          <label><span>{t("acFrom")}</span><input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} /></label>
          <label><span>{t("acTo")}</span><input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} /></label>
        </div>
        <div className="seg">
          {([["today", "acToday"], ["week", "acWeek"], ["month", "acMonth"], ["last_month", "acLastMonth"]] as [Quick, string][]).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setRange(quickRange(k, todayIL()))}>{t(label)}</button>
          ))}
        </div>
        <button type="button" className="btn soft small" disabled={!r} onClick={csv}><Download size={14} />{t("acCsv")}</button>
      </section>
      {r && (
        <div aria-busy={busy}>
          <section className="stats mylib-tiles">
            <div className="stat"><span className="stat-label">{t("repLoans")}</span><strong>{r.totals.loans}</strong></div>
            <div className="stat"><span className="stat-label">{t("repReturns")}</span><strong>{r.totals.returns}</strong></div>
            <div className="stat"><span className="stat-label">{t("repReaders")}</span><strong>{r.totals.readers}</strong></div>
            <div className="stat"><span className="stat-label">{t("repJoined")}</span><strong>{r.totals.joined}</strong></div>
            <div className="stat"><span className="stat-label">{t("homeOut")}</span><strong>{r.totals.out}</strong></div>
            <div className="stat"><span className="stat-label">{t("homeLate")}</span><strong className={r.totals.late_now ? "bad" : ""}>{r.totals.late_now}</strong></div>
          </section>
          {r.months.length > 1 && (
            <section className="panel">
              <h2><BarChart3 size={18} /> {t("repByMonth")}</h2>
              <div className="mylib-bars" role="list">
                {r.months.map((m) => (
                  <div key={m.month} className="mylib-bar" role="listitem" aria-label={`${m.month}: ${m.n}`}>
                    <span className="mylib-bar-fill" style={{ height: `${Math.round((m.n / max) * 100)}%` }} />
                    <strong>{m.n}</strong><small dir="ltr">{m.month.slice(5)}/{m.month.slice(2, 4)}</small>
                  </div>
                ))}
              </div>
            </section>
          )}
          <div className="mylib-grid">
            <section className="panel">
              <h2><BookOpen size={18} /> {t("repMostBooks")}</h2>
              {!r.books.length ? <p className="muted">{t("acEmpty")}</p> : (
                <ol className="mylib-rank">{r.books.map((b, i) => <li key={i}><span>{b.number && <span className="lib-no">#{b.number}</span>}{b.title}</span><strong>{b.n}</strong></li>)}</ol>
              )}
            </section>
            <section className="panel">
              <h2><Users size={18} /> {t("repActiveReaders")}</h2>
              {!r.readers.length ? <p className="muted">{t("acEmpty")}</p> : (
                <ol className="mylib-rank">{r.readers.map((x) => <li key={x.id}><button type="button" className="text-btn" onClick={() => openReader(x.id)}>{x.name}</button><strong>{x.n}</strong></li>)}</ol>
              )}
            </section>
            <section className="panel">
              <h2><Library size={18} /> {t("repCategories")}</h2>
              {!r.categories.length ? <p className="muted">{t("acEmpty")}</p> : (
                <ol className="mylib-rank">{r.categories.map((c) => <li key={c.category}><span>{c.category || t("repNoCategory")}</span><strong>{c.n}</strong></li>)}</ol>
              )}
            </section>
          </div>
          <section className="panel">
            <h2><AlertTriangle size={18} /> {t("repLateNow")} <span className="muted">({r.late.length})</span></h2>
            {!r.late.length ? <p className="muted">{t("repNoLate")}</p> : (
              <div className="table-wrap">
                <table className="act-table">
                  <thead><tr><th>{t("libBookName")}</th><th>{t("libReaderCol")}</th><th>{t("acPhone")}</th><th>{t("histDue")}</th><th>{t("repDaysLate")}</th></tr></thead>
                  <tbody>
                    {r.late.map((l) => (
                      <tr key={l.id} className="act-row" tabIndex={0} onClick={() => openReader(l.customer)} onKeyDown={(e) => { if (e.key === "Enter") openReader(l.customer); }}>
                        <td data-label={t("libBookName")}>{l.number && <span className="lib-no">#{l.number}</span>}{l.title}</td>
                        <td data-label={t("libReaderCol")}>{l.name}</td>
                        <td data-label={t("acPhone")}><bdi dir="ltr">{l.phone}</bdi></td>
                        <td data-label={t("histDue")}>{formatDue(l.due, lang, false)}</td>
                        <td data-label={t("repDaysLate")}><span className="lib-badge late">{-daysLeft(l.due, today)}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

type StockBook = { id: string; number: string; title: string; shelf: string | null; category: string | null; copies: number; out: number };
type StockResult = { id: string; finished: string | null; total: number; seen: number; missing: StockBook[]; outButSeen: StockBook[] };

/** Stock-taking: scan every book on the shelves; what was not seen (and is not out) is missing. */
export function StockPanel({ t, call, owner }: { t: T; call: Call; owner: boolean }) {
  const [counts, setCounts] = useState<{ id: string; started: string; finished: string | null; seen: number }[] | null>(null);
  const [current, setCurrent] = useState<StockResult | null>(null);
  const [code, setCode] = useState("");
  const [scan, setScan] = useState(false);
  const [feed, setFeed] = useState<{ text: string; tone: "ok" | "again" | "warn" | "bad" }[]>([]);
  const [shelf, setShelf] = useState("");
  const [finishAsk, setFinishAsk] = useState(false);
  async function loadList() {
    const r = await call({ action: "stock_list" });
    const list = r ? (r.counts as { id: string; started: string; finished: string | null; seen: number }[]) : [];
    setCounts(list);
    const open = list.find((c) => !c.finished);
    if (open) setCurrent(await call({ action: "stock_status", count: open.id }));
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- load once on open
  useEffect(() => { loadList(); }, []);
  async function start() {
    const r = await call({ action: "stock_start" });
    if (r) setCurrent(await call({ action: "stock_status", count: r.id }));
  }
  async function seen(value: string) {
    const v = value.trim();
    if (!v || !current) return;
    setCode("");
    const r = await call({ action: "stock_seen", count: current.id, code: v });
    if (!r) { setFeed([{ text: t("stockUnknown", { code: v }), tone: "bad" as const }, ...feed].slice(0, 30)); return; }
    const b = r.book as { number: string; title: string };
    const tone = r.again ? "again" : r.out ? "warn" : "ok";
    setFeed([{ text: `#${b.number} ${b.title}${r.again ? ` · ${t("stockAgain")}` : r.out ? ` · ${t("stockMarkedOut")}` : ""}`, tone: tone as "ok" | "again" | "warn" }, ...feed].slice(0, 30));
    if (!r.again) setCurrent({ ...current, seen: current.seen + 1 });
  }
  async function refresh() { if (current) setCurrent(await call({ action: "stock_status", count: current.id })); }
  async function finish() {
    if (!current) return;
    if (!finishAsk) { setFinishAsk(true); return; }
    setFinishAsk(false);
    const r = await call({ action: "stock_finish", count: current.id });
    if (r) { setCurrent(r); loadList(); }
  }
  const shelves = useMemo(() => [...new Set((current?.missing ?? []).map((b) => b.shelf ?? ""))].sort(), [current]);
  const missing = (current?.missing ?? []).filter((b) => !shelf || (b.shelf ?? "") === shelf);
  return (
    <section className="panel stock">
      <div className="panel-head">
        <div><h2><ClipboardCheck size={18} /> {t("stockTitle")}</h2><p className="muted">{t("stockIntro")}</p></div>
        {!current && <button type="button" className="btn primary" onClick={start}><Plus size={16} />{t("stockStart")}</button>}
      </div>
      {current && (
        <>
          <div className="stock-progress">
            <strong>{t("stockSeen", { seen: current.seen, total: current.total })}</strong>
            <span className="stock-bar"><span style={{ width: `${current.total ? Math.round((current.seen / current.total) * 100) : 0}%` }} /></span>
            {current.finished && <span className="lib-badge ok">{t("stockFinishedOn", { date: ilDay(current.finished) })}</span>}
          </div>
          {!current.finished && (
            <>
              <form className="lib-input-scan" onSubmit={(e) => { e.preventDefault(); seen(code); }}>
                <input value={code} autoFocus enterKeyHint="next" placeholder={t("stockPh")} aria-label={t("stockPh")} onChange={(e) => setCode(e.target.value)} />
                <button type="button" className="icon-btn" aria-label={t("scanBook")} onClick={() => setScan(!scan)}><ScanBarcode size={18} /></button>
                <button className="btn primary" disabled={!code.trim()}><Check size={16} />{t("stockMark")}</button>
              </form>
              {scan && <BookScanner t={t} keepOpen onClose={() => setScan(false)} onCode={seen} />}
              {feed.length > 0 && <ul className="stock-feed">{feed.map((f, i) => <li key={i} className={f.tone}>{f.text}</li>)}</ul>}
              <div className="form-actions">
                <button type="button" className="btn soft" onClick={refresh}><RotateCcw size={14} />{t("stockShowMissing")}</button>
                {owner && <button type="button" className={"btn " + (finishAsk ? "lime" : "soft")} onClick={finish}><ListChecks size={14} />{finishAsk ? t("stockFinishAgain") : t("stockFinish")}</button>}
              </div>
            </>
          )}
          <div className="lib-group">
            <h3>{t("stockMissing", { n: current.missing.length })}</h3>
            {shelves.length > 1 && (
              <select value={shelf} aria-label={t("bookShelf")} onChange={(e) => setShelf(e.target.value)}>
                <option value="">{t("stockAllShelves")}</option>
                {shelves.map((s) => <option key={s} value={s}>{s || t("stockNoShelf")}</option>)}
              </select>
            )}
            {!missing.length ? <p className="muted">{t("stockNoneMissing")}</p> : (
              <ul className="lib-books compact">{missing.slice(0, 500).map((b) => <li key={b.id} className="lib-book"><span className="lib-no big" dir="ltr">#{b.number}</span><div className="lib-book-text"><strong>{b.title}</strong><small>{[b.shelf ? t("bookShelfN", { s: b.shelf }) : "", b.category].filter(Boolean).join(" · ")}</small></div></li>)}</ul>
            )}
          </div>
          {current.outButSeen.length > 0 && (
            <div className="lib-group">
              <h3>{t("stockOutButSeen", { n: current.outButSeen.length })}</h3>
              <p className="form-hint">{t("stockOutButSeenHint")}</p>
              <ul className="lib-books compact">{current.outButSeen.map((b) => <li key={b.id} className="lib-book"><span className="lib-no big" dir="ltr">#{b.number}</span><div className="lib-book-text"><strong>{b.title}</strong></div></li>)}</ul>
            </div>
          )}
          {current.finished && <button type="button" className="btn primary" onClick={() => setCurrent(null)}><Plus size={16} />{t("stockNew")}</button>}
        </>
      )}
      {counts && counts.filter((c) => c.finished).length > 0 && (
        <div className="lib-group">
          <h3>{t("stockPast")}</h3>
          <ul className="stock-past">{counts.filter((c) => c.finished).map((c) => <li key={c.id}>{ilDay(c.started)} · {t("stockSeenN", { n: c.seen })} <button type="button" className="text-btn" onClick={async () => setCurrent(await call({ action: "stock_status", count: c.id }))}>{t("stockOpen")}</button></li>)}</ul>
        </div>
      )}
    </section>
  );
}
