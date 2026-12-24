import { getD1 } from "../../../db";
import { formatPhone } from "../../../lib/phone";
import { requireAdminPage, shortDateTime } from "../../../lib/server/admin";
import { SOURCE_LABEL, funnel, leadFilters, listLeads, stageOf, type LeadRow } from "../../../lib/server/leads";
import { KIND_LABEL, PROGRAM_LABEL, STAGES, STAGE_LABEL, STATUSES, STATUS_LABEL, TILES, type LeadStatus } from "../../../lib/leads";
import { AdminHeader } from "../admin-header";
import { LeadNotes, LeadStatusSelect } from "./lead-row";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false }, title: "Perkly · מרכז הפניות" };

/** An ISO time this many days back (outside render, which must stay pure). */
function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

const TONE: Record<string, string> = { paid: "ok", business: "mid", account: "mid", contact_form: "mid" };
const LANG: Record<string, string> = { he: "עברית", ar: "ערבית", en: "אנגלית" };

function CardDetails({ r }: { r: LeadRow }) {
  let card: Record<string, string | number> = {};
  try { card = r.card ? JSON.parse(r.card) : {}; } catch {}
  const parts = [
    card.reward ? `הטבה: ${card.reward}` : null,
    card.target ? `${card.target} חותמות` : null,
    card.pct ? `${card.pct}% החזר` : null,
    card.palette ? `צבעים: ${card.palette}` : null,
  ].filter(Boolean);
  return parts.length ? <p className="muted lead-card">העיצוב שבחר/ה: {parts.join(" · ")}</p> : null;
}

// The lead center: every sign-up (/start) from its first step, and every "talk to us" request (/contact).
// Platform admins only (checked on the server, like every admin page).
export default async function AdminLeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const db = getD1();
  const f = leadFilters(await searchParams);
  const [rows, fun] = await Promise.all([listLeads(db, f), funnel(db, daysAgo(30))]);
  const filtered = Object.values(f).some(Boolean);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
  const csvHref = `/api/admin/leads?format=csv${qs.toString() ? "&" + qs.toString() : ""}`;
  const day = daysAgo(1);
  const open = rows.filter((r) => r.source !== "contact" && !r.business_id).length;

  return (
    <div className="admin" dir="rtl">
      <AdminHeader active="/admin/leads" />
      <main id="main" tabIndex={-1}>
        <h1>מרכז הפניות</h1>
        <p className="muted">
          כל מי שהתחיל להירשם ב־perkly.shop/start או השאיר פרטים בדף הקמפיין perkly.shop/sms נשמר כבר בצעד הראשון (שם, עסק וטלפון), ורואים כאן עד איפה הגיע.
          גם הפניות מהטופס &quot;דברו איתנו&quot; כאן. הסטטוס וההערות הם שלכם, למעקב.
        </p>

        <section className="panel lead-funnel" aria-labelledby="funnel-title">
          <h2 id="funnel-title">30 הימים האחרונים: עד איפה הגיעו</h2>
          <ol>
            {fun.steps.map((s) => (
              <li key={s.key}>
                <a href={`/admin/leads?source=start&stage=${s.key}`}><b>{s.n}</b><span>{s.label}</span></a>
              </li>
            ))}
          </ol>
          <p className="muted">
            {fun.total} לידים מההרשמה ומקמפיין ה־SMS · <a href="/admin/leads?stage=help">{fun.help} ביקשו שנעזור</a> ·{" "}
            <a href="/admin/leads?stage=open">כל מי שלא סיים</a>. מספר בכל שלב: מי שהגיע אליו או רחוק יותר.
          </p>
        </section>

        <form className="panel lead-filters" method="get" action="/admin/leads" role="search">
          <label className="lead-q">חיפוש
            <input name="q" type="search" defaultValue={f.q} placeholder="שם, עסק, טלפון, אימייל או הערה" dir="auto" />
          </label>
          <label>מקור
            <select name="source" defaultValue={f.source}>
              <option value="">הכל</option><option value="start">הרשמה</option><option value="sms">קמפיין SMS</option><option value="travel">Perkly Travel</option><option value="workshops">Perkly Workshops</option><option value="evently">Evently</option><option value="clinic">Perkly Clinic</option><option value="vet">Perkly Vet</option><option value="contact">דברו איתנו</option>
            </select>
          </label>
          <label>שלב
            <select name="stage" defaultValue={f.stage}>
              <option value="">הכל</option>
              <option value="open">לא סיימו</option>
              {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
              <option value="paid">{STAGE_LABEL.paid}</option>
              <option value="help">ביקשו עזרה</option>
            </select>
          </label>
          <label>סטטוס
            <select name="status" defaultValue={f.status}>
              <option value="">הכל</option>
              {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s as LeadStatus]}</option>)}
            </select>
          </label>
          <label>תחום
            <select name="kind" defaultValue={f.kind}>
              <option value="">הכל</option>
              {TILES.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </label>
          <label>מתאריך<input name="from" type="date" defaultValue={f.from} dir="ltr" /></label>
          <label>עד תאריך<input name="to" type="date" defaultValue={f.to} dir="ltr" /></label>
          <span className="lead-filter-actions">
            <button className="btn primary small">סינון</button>
            {filtered && <a className="btn soft small" href="/admin/leads">ניקוי</a>}
            <a className="btn soft small" href={csvHref} download>ייצוא CSV</a>
          </span>
        </form>

        <p className="muted" role="status">
          {rows.length} {filtered ? "תוצאות" : "פניות"}{rows.length >= 500 ? " (500 האחרונות; צמצמו בסינון)" : ""}
          {open ? ` · ${open} הרשמות שלא הסתיימו` : ""}
        </p>
        <div className="panel table-wrap">
          {rows.length === 0 ? <p className="muted">{filtered ? "אין פניות שמתאימות לסינון." : "עוד אין פניות."}</p> : (
            <table className="lead-table">
              <thead>
                <tr><th>עודכן</th><th>שם ועסק</th><th>טלפון</th><th>תחום וכרטיס</th><th>שלב</th><th>סטטוס</th><th>פרטים</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const st = stageOf(r);
                  const fresh = r.status === "new" && r.created >= day;
                  const wa = r.phone.replace("+", "");
                  return (
                    <tr key={r.id} className={fresh ? "lead-fresh" : undefined}>
                      <td>
                        {shortDateTime(r.updated ?? r.created)}
                        {r.updated && r.updated !== r.created && <small className="muted lead-sub">נוצר {shortDateTime(r.created)}</small>}
                      </td>
                      <td dir="auto">
                        <strong>{r.contact}</strong>
                        {fresh && <span className="chip lead-new">חדש</span>}
                        {r.source === "sms" && <span className="chip lead-sms">SMS</span>}
                        {r.source === "travel" && <span className="chip lead-sms">Travel</span>}
                        {r.source === "workshops" && <span className="chip lead-sms">Workshops</span>}
                        {r.source === "evently" && <span className="chip lead-sms">Evently</span>}
                        {r.source === "clinic" && <span className="chip lead-sms">Clinic</span>}
                        {r.source === "vet" && <span className="chip lead-sms">Vet</span>}
                        <small className="lead-sub">{r.business_id ? <a href={`/admin/b/${r.business_id}`}>{r.biz_name ?? r.business}</a> : r.business}</small>
                        {r.email && <small className="lead-sub" dir="ltr">{r.email}</small>}
                      </td>
                      <td>
                        <a href={`tel:${r.phone}`} dir="ltr">{formatPhone(r.phone)}</a>
                        <small className="lead-sub"><a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">וואטסאפ</a></small>
                      </td>
                      <td>
                        {r.kind ? KIND_LABEL[r.kind] ?? r.kind : "—"}
                        {(r.program || r.city) && <small className="lead-sub">{[r.program ? PROGRAM_LABEL[r.program] ?? r.program : null, r.city].filter(Boolean).join(" · ")}</small>}
                      </td>
                      <td>
                        <span className={"chip lead-" + (TONE[st.key] ?? "late")}>{st.text}</span>
                        {r.help_at && <span className="chip lead-help">ביקש עזרה</span>}
                      </td>
                      <td><LeadStatusSelect id={r.id} status={r.status} label={`הסטטוס של ${r.contact}`} /></td>
                      <td className="admin-wrap">
                        <details>
                          <summary>{r.notes ? "הערות ופרטים" : "פרטים"}</summary>
                          <p className="muted">
                            {SOURCE_LABEL[r.source] ?? r.source} · {LANG[r.lang] ?? r.lang} · דיוור: {r.consent_marketing ? `מאשר/ת${r.consent_at ? " מ־" + shortDateTime(r.consent_at) : ""}` : "לא"}
                            {r.help_at ? ` · ביקש עזרה ${shortDateTime(r.help_at)}` : ""}{r.kit ? " · רוצה ערכה" : ""}
                          </p>
                          <CardDetails r={r} />
                          {r.note && <p dir="auto">פנייה: {r.note}</p>}
                          <LeadNotes id={r.id} notes={r.notes} />
                        </details>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </main>
    </div>
  );
}
