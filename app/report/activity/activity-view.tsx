"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Download, Search, Users, UserRound, ListOrdered } from "lucide-react";
import { Brand } from "../../../components/brand";
import { errorText, useLang } from "../../../lib/i18n";
import { formatMoney } from "../../../lib/cashback";
import { kindKey, quickRange, toCsv, type Quick } from "../../../lib/activity-report";
import { israelDate } from "../../../lib/library";

type Staff = { actor: string; name: string; role: string | null; stamps: number; redeems: number; adjusts: number; purchases: number; sales: number; customers: number; actions: number; first: string; last: string };
type Customer = { id: string; name: string; phone: string; now_stamps: number; target: number; stamps: number; redeems: number; actions: number; sales: number; last: string; workers: string | null };
type Row = { created: string; kind: string; delta: number; amount: number | null; note: string | null; customer: string; customer_name: string; phone: string; actor: string; actor_name: string; branch: string | null };
type Data = {
  business: { id: string; name: string; program: string; currency: string }; businesses: { id: string; name: string }[];
  from: string; to: string; staff: Staff[]; customers: Customer[]; rows: Row[]; truncated: boolean;
};
type Tab = "staff" | "customers" | "all";
type Pick = { kind: "actor" | "customer"; id: string; name: string } | null;

const TZ = "Asia/Jerusalem";

/** Today in Israel; read in handlers and effects only (never during render). */
function todayIL(): string {
  return israelDate(new Date());
}

/** Saves a file from the page (Excel opens a CSV with a BOM in Hebrew and Arabic). */
function saveCsv(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ActivityView() {
  const { lang, t, dir } = useLang();
  const [business, setBusiness] = useState("");
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("staff");
  const [pick, setPick] = useState<Pick>(null);
  const [detail, setDetail] = useState<{ rows: Row[]; truncated: boolean } | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the browser after hydration (the server can't see it)
    setBusiness(q.get("b") ?? "");
    setRange(quickRange("month", todayIL()));
  }, []);

  const url = useCallback(
    (extra = "") => `/api/report/activity?business=${encodeURIComponent(business)}&from=${range?.from ?? ""}&to=${range?.to ?? ""}${extra}`,
    [business, range],
  );

  const load = useCallback(async () => {
    if (!range) return;
    setError(""); setBusy(true);
    const r = await fetch(url(), { credentials: "same-origin" }).catch(() => null);
    const body = (r ? await r.json().catch(() => ({})) : {}) as { code?: string };
    setBusy(false);
    if (!r || !r.ok) return setError(errorText(lang, body.code));
    setData(body as Data);
    setPick(null); setDetail(null);
  }, [url, range, lang]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loading the report when the business or dates change
  useEffect(() => { load(); }, [load]);

  async function open(p: NonNullable<Pick>) {
    setPick(p); setDetail(null);
    const r = await fetch(url(`&${p.kind}=${encodeURIComponent(p.id)}`), { credentials: "same-origin" }).catch(() => null);
    const body = (r ? await r.json().catch(() => ({})) : {}) as Data & { code?: string };
    if (!r || !r.ok) return setError(errorText(lang, body.code));
    setDetail({ rows: body.rows, truncated: body.truncated });
  }

  const locale = lang === "en" ? "en-GB" : lang === "ar" ? "ar" : "he-IL";
  const day = (iso: string) => new Intl.DateTimeFormat(locale, { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
  const time = (iso: string) => new Intl.DateTimeFormat(locale, { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
  const cash = data?.business.program === "cashback";
  const money = (n: number) => formatMoney(n, data?.business.currency === "USD" ? "USD" : "ILS", lang);
  const who = (name: string | null | undefined) => name || t("acUnknown");
  /** The action's label and its number (stamps added, or the amount), kept apart so the sign stays put in RTL. */
  const actionParts = (r: Row): [string, string] => {
    const key = kindKey(r.kind);
    const label = key ? t(key) : r.kind;
    if (r.kind === "stamp" || r.kind === "referral" || r.kind === "adjust" || r.kind === "balance_adjust") return [label, r.delta > 0 ? `+${r.delta}` : String(r.delta)];
    if (r.amount && (r.kind === "earn" || r.kind === "spend" || r.kind === "load" || r.kind === "gift")) return [label, money(r.amount)];
    if (r.kind === "gift") return [label, `+${r.delta}`];
    return [label, ""];
  };
  const action = (r: Row) => actionParts(r).filter(Boolean).join(" ");

  const customers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!data || !q) return data?.customers ?? [];
    return data.customers.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q));
  }, [data, query]);

  function quick(kind: Quick) {
    setRange(quickRange(kind, todayIL()));
  }

  function csv() {
    if (!data) return;
    const stamp = `${data.from}_${data.to}`;
    const rowsCsv = (rows: Row[]) => toCsv([
      [t("acDate"), t("acTime"), t("acAction"), t("acCustomer"), t("acPhone"), t("acWorker"), t("acBranch"), t("acNote")],
      ...rows.map((r) => [day(r.created), time(r.created), action(r), r.customer_name, r.phone, who(r.actor_name), r.branch ?? "", r.note ?? ""]),
    ]);
    if (pick && detail) return saveCsv(`perkly-${pick.kind}-${stamp}.csv`, rowsCsv(detail.rows));
    if (tab === "all") return saveCsv(`perkly-actions-${stamp}.csv`, rowsCsv(data.rows));
    if (tab === "staff") {
      return saveCsv(`perkly-staff-${stamp}.csv`, toCsv([
        [t("acWorker"), t("acStamps"), t("acRedeems"), ...(cash ? [t("acPurchases"), t("acSales")] : []), t("acCustomers"), t("acActions"), t("acLast")],
        ...data.staff.map((s) => [who(s.name), s.stamps, s.redeems, ...(cash ? [s.purchases, money(s.sales)] : []), s.customers, s.actions, `${day(s.last)} ${time(s.last)}`]),
      ]));
    }
    saveCsv(`perkly-customers-${stamp}.csv`, toCsv([
      [t("acCustomer"), t("acPhone"), t("acStamps"), t("acRedeems"), ...(cash ? [t("acSales")] : []), t("acActions"), t("acApprovedBy"), t("acLast"), t("acNowStamps")],
      ...customers.map((c) => [c.name, c.phone, c.stamps, c.redeems, ...(cash ? [money(c.sales)] : []), c.actions, c.workers ?? "", `${day(c.last)} ${time(c.last)}`, c.now_stamps]),
    ]));
  }

  const detailTable = (rows: Row[], show: "customer" | "worker" | "both") => (
    <div className="table-wrap">
      <table className="act-table">
        <thead>
          <tr>
            <th>{t("acDate")}</th><th>{t("acTime")}</th><th>{t("acAction")}</th>
            {show !== "worker" && <th>{t("acWorker")}</th>}
            {show !== "customer" && <th>{t("acCustomer")}</th>}
            <th>{t("acBranch")}</th><th>{t("acNote")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td data-label={t("acDate")}><strong>{day(r.created)}</strong></td>
              <td data-label={t("acTime")}><bdi>{time(r.created)}</bdi></td>
              <td data-label={t("acAction")}>{(() => { const [label, n] = actionParts(r); return <>{label}{n && <> <span dir="ltr">{n}</span></>}</>; })()}</td>
              {show !== "worker" && <td data-label={t("acWorker")}>{who(r.actor_name)}</td>}
              {show !== "customer" && <td data-label={t("acCustomer")}><bdi>{r.customer_name}</bdi> <span className="muted" dir="ltr">{r.phone}</span></td>}
              <td data-label={t("acBranch")}>{r.branch ?? ""}</td>
              <td data-label={t("acNote")}>{r.note && r.kind !== "appt" ? <bdi>{r.note}</bdi> : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="special-page act-page" dir={dir} lang={lang}>
      <header className="auth-top">
        <Brand href="/" />
        <a className="btn soft small" href={data ? `/report?b=${encodeURIComponent(data.business.id)}` : "/report"}><ArrowRight size={14} />{t("rpOpen")}</a>
      </header>
      <main id="main" className="special-main act-main">
        <div className="page-head">
          <div>
            <h1><ListOrdered size={26} /> {t("acTitle")}</h1>
            <p className="muted">{t("acIntro")}</p>
          </div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {range && (
          <section className="panel act-filters">
            {data && data.businesses.length > 1 && (
              <label className="special-biz">
                <span>{t("spBusiness")}</span>
                <select value={data.business.id} onChange={(e) => setBusiness(e.target.value)}>
                  {data.businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
            )}
            <div className="act-dates">
              <label><span>{t("acFrom")}</span><input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} /></label>
              <label><span>{t("acTo")}</span><input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} /></label>
            </div>
            <div className="seg">
              {([["today", "acToday"], ["week", "acWeek"], ["month", "acMonth"], ["last_month", "acLastMonth"]] as [Quick, string][]).map(([k, label]) => (
                <button key={k} type="button" onClick={() => quick(k)}>{t(label)}</button>
              ))}
            </div>
          </section>
        )}
        {data && (
          <section className="panel act-panel" aria-busy={busy}>
            <div className="act-head">
              <h2>{data.business.name} · <bdi>{day(`${data.from}T12:00:00Z`)}</bdi> – <bdi>{day(`${data.to}T12:00:00Z`)}</bdi></h2>
              <button type="button" className="btn soft small" onClick={csv}><Download size={14} />{t("acCsv")}</button>
            </div>
            {!pick && (
              <div className="tabs act-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={tab === "staff"} onClick={() => setTab("staff")}><Users size={14} /> {t("acByStaff")}</button>
                <button type="button" role="tab" aria-selected={tab === "customers"} onClick={() => setTab("customers")}><UserRound size={14} /> {t("acByCustomer")}</button>
                <button type="button" role="tab" aria-selected={tab === "all"} onClick={() => setTab("all")}><ListOrdered size={14} /> {t("acAllActions")}</button>
              </div>
            )}

            {pick ? (
              <>
                <div className="act-head">
                  <h3>{t("acDetailOf", { name: pick.name })}</h3>
                  <button type="button" className="btn soft small" onClick={() => { setPick(null); setDetail(null); }}><ArrowRight size={14} />{t("acBackList")}</button>
                </div>
                {!detail ? <p className="muted">…</p> : detail.rows.length === 0 ? <p className="muted">{t("acEmpty")}</p> : detailTable(detail.rows, pick.kind === "actor" ? "worker" : "customer")}
                {detail?.truncated && <p className="form-hint">{t("acTruncated", { n: detail.rows.length })}</p>}
              </>
            ) : data.rows.length === 0 ? (
              <p className="muted act-empty">{t("acEmpty")}</p>
            ) : tab === "staff" ? (
              <>
                <p className="form-hint">{t("acClickHint")}</p>
                <div className="table-wrap">
                  <table className="act-table">
                    <thead>
                      <tr>
                        <th>{t("acWorker")}</th><th>{t("acStamps")}</th><th>{t("acRedeems")}</th>
                        {cash && <><th>{t("acPurchases")}</th><th>{t("acSales")}</th></>}
                        <th>{t("acCustomers")}</th><th>{t("acActions")}</th><th>{t("acLast")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.staff.map((s) => (
                        <tr key={s.actor} className="act-row" tabIndex={0} onClick={() => open({ kind: "actor", id: s.actor, name: who(s.name) })} onKeyDown={(e) => { if (e.key === "Enter") open({ kind: "actor", id: s.actor, name: who(s.name) }); }}>
                          <td data-label={t("acWorker")}><strong>{who(s.name)}</strong></td>
                          <td data-label={t("acStamps")}>{s.stamps}</td>
                          <td data-label={t("acRedeems")}>{s.redeems}</td>
                          {cash && <><td data-label={t("acPurchases")}>{s.purchases}</td><td data-label={t("acSales")}>{money(s.sales)}</td></>}
                          <td data-label={t("acCustomers")}>{s.customers}</td>
                          <td data-label={t("acActions")}>{s.actions}</td>
                          <td data-label={t("acLast")}><bdi>{day(s.last)} {time(s.last)}</bdi></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : tab === "customers" ? (
              <>
                <div className="search act-search"><Search size={14} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("acSearch")} aria-label={t("acSearch")} /></div>
                <p className="form-hint">{t("acClickHint")}</p>
                <div className="table-wrap">
                  <table className="act-table">
                    <thead>
                      <tr>
                        <th>{t("acCustomer")}</th><th>{t("acPhone")}</th><th>{t("acStamps")}</th><th>{t("acRedeems")}</th>
                        {cash && <th>{t("acSales")}</th>}
                        <th>{t("acActions")}</th><th>{t("acApprovedBy")}</th><th>{t("acLast")}</th><th>{t("acNowStamps")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customers.map((c) => (
                        <tr key={c.id} className="act-row" tabIndex={0} onClick={() => open({ kind: "customer", id: c.id, name: c.name })} onKeyDown={(e) => { if (e.key === "Enter") open({ kind: "customer", id: c.id, name: c.name }); }}>
                          <td data-label={t("acCustomer")}><strong><bdi>{c.name}</bdi></strong></td>
                          <td data-label={t("acPhone")}><span dir="ltr">{c.phone}</span></td>
                          <td data-label={t("acStamps")}>{c.stamps}</td>
                          <td data-label={t("acRedeems")}>{c.redeems}</td>
                          {cash && <td data-label={t("acSales")}>{money(c.sales)}</td>}
                          <td data-label={t("acActions")}>{c.actions}</td>
                          <td data-label={t("acApprovedBy")} className="act-wrap">{(c.workers ?? "").split(",").filter(Boolean).join(", ")}</td>
                          <td data-label={t("acLast")}><bdi>{day(c.last)} {time(c.last)}</bdi></td>
                          <td data-label={t("acNowStamps")}>{c.now_stamps}/{c.target}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <>
                {detailTable(data.rows, "both")}
                {data.truncated && <p className="form-hint">{t("acTruncated", { n: data.rows.length })}</p>}
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
