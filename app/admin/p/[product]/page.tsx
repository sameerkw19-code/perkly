import { notFound } from "next/navigation";
import { AdminHeader } from "../../admin-header";
import { getD1 } from "../../../../db";
import { STATUS_LABEL, adminStatus, requireAdminPage, shortDate, shortDateTime } from "../../../../lib/server/admin";
import { PRODUCTS, deskHref, isProduct, isSuiteProduct, type ProductKey } from "../../../../lib/products";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false }, title: "Perkly · מוצרים" };

// One product in the control center: every library, travel agency, events club, clinic or vet, with its numbers and a way in.
// "כניסה לממשק" opens the product's own screens as Perkly (the pages check the platform admin), "ניהול" the admin page.
// As on every admin page, customer names and phone numbers are never shown.

type Row = {
  id: string; name: string; created: string; archived: string | null; suspended: string | null; comp_until: string | null;
  status: string | null; owner_email: string | null; customers: number; last_activity: string | null;
  a: number; b: number; c: number; lib_until: string | null; lib_frozen: string | null;
};

/** Three numbers per business, different for each product, with their column names. The dates come from `p` (see the query). */
const NUMBERS: Record<ProductKey, { cols: [string, string, string]; sql: string }> = {
  library: {
    cols: ["ספרים", "בהשאלה", "באיחור"],
    sql: `(SELECT COUNT(*) FROM books k WHERE k.business = b.id AND k.archived IS NULL) AS a,
          (SELECT COUNT(*) FROM loans l WHERE l.business = b.id AND l.returned IS NULL) AS b,
          (SELECT COUNT(*) FROM loans l WHERE l.business = b.id AND l.returned IS NULL AND l.due < (SELECT today FROM p)) AS c,
          (SELECT MAX(l.created) FROM loans l WHERE l.business = b.id) AS last_activity`,
  },
  travel: {
    cols: ["נסיעות קרובות", "נסיעות שנוצרו ב־30 יום", "נוסעים בנסיעות קרובות"],
    sql: `(SELECT COUNT(*) FROM trips t WHERE t.business = b.id AND t.archived IS NULL AND COALESCE(t.ret_date, t.out_date) >= (SELECT today FROM p)) AS a,
          (SELECT COUNT(*) FROM trips t WHERE t.business = b.id AND t.created >= (SELECT since30 FROM p)) AS b,
          (SELECT COUNT(*) FROM customers c JOIN trips t ON t.id = c.trip WHERE c.business = b.id AND c.archived IS NULL AND t.archived IS NULL AND COALESCE(t.ret_date, t.out_date) >= (SELECT today FROM p)) AS c,
          (SELECT MAX(t.updated) FROM trips t WHERE t.business = b.id) AS last_activity`,
  },
  workshops: {
    cols: ["קבוצות", "מפגשים ב־30 יום", "תשלומים שעברו"],
    sql: `(SELECT COUNT(*) FROM ws_groups g WHERE g.business = b.id AND g.archived IS NULL) AS a,
          (SELECT COUNT(*) FROM ws_sessions s3 WHERE s3.business = b.id AND s3.canceled IS NULL AND s3.starts_at >= (SELECT since30 FROM p) AND s3.starts_at <= (SELECT now_iso FROM p)) AS b,
          (SELECT COUNT(*) FROM customers c WHERE c.business = b.id AND c.archived IS NULL AND c.due_date IS NOT NULL AND c.due_date < (SELECT today FROM p)) AS c,
          (SELECT MAX(a.created) FROM ws_attendance a WHERE a.business = b.id) AS last_activity`,
  },
  evently: {
    cols: ["אירועים קרובים", "כרטיסים ששולמו ב־30 יום", "הזמנות שממתינות לתשלום"],
    sql: `(SELECT COUNT(*) FROM evt_events v WHERE v.business = b.id AND v.archived IS NULL AND v.status IN ('draft', 'on_sale', 'closed') AND v.starts_at >= (SELECT now_iso FROM p)) AS a,
          (SELECT COUNT(*) FROM evt_tickets t JOIN evt_orders o ON o.id = t.order_id WHERE t.business = b.id AND t.status = 'valid' AND o.paid_at >= (SELECT since30 FROM p)) AS b,
          (SELECT COUNT(*) FROM evt_orders o WHERE o.business = b.id AND o.status = 'reserved') AS c,
          (SELECT MAX(o.created) FROM evt_orders o WHERE o.business = b.id) AS last_activity`,
  },
  clinic: {
    cols: ["תורים ב־7 הימים הקרובים", "הזמנות אונליין ב־30 יום", "בקשות ביקורת ב־30 יום"],
    sql: `(SELECT COUNT(*) FROM customers c WHERE c.business = b.id AND c.archived IS NULL AND c.appt_at >= (SELECT now_iso FROM p) AND c.appt_at < (SELECT in7 FROM p)) AS a,
          (SELECT COUNT(*) FROM bookings k WHERE k.business = b.id AND k.source = 'online' AND k.created >= (SELECT since30 FROM p)) AS b,
          (SELECT COUNT(*) FROM customers c WHERE c.business = b.id AND c.review_at >= (SELECT since30 FROM p)) AS c,
          (SELECT MAX(k.created) FROM bookings k WHERE k.business = b.id) AS last_activity`,
  },
  vet: {
    cols: ["חיות", "חיסונים וטיפולים שעבר מועדם", "תורים ב־7 הימים הקרובים"],
    sql: `(SELECT COUNT(*) FROM pets t WHERE t.business = b.id AND t.archived IS NULL) AS a,
          (SELECT COUNT(*) FROM pet_care k JOIN pets t ON t.id = k.pet WHERE k.business = b.id AND k.archived IS NULL AND t.archived IS NULL AND k.next < (SELECT today FROM p)) AS b,
          (SELECT COUNT(*) FROM pets t WHERE t.business = b.id AND t.archived IS NULL AND t.appt_at >= (SELECT now_iso FROM p) AND t.appt_at < (SELECT in7 FROM p)) AS c,
          (SELECT MAX(l.created) FROM pet_care_log l JOIN pets t ON t.id = l.pet WHERE t.business = b.id) AS last_activity`,
  },
  events: {
    cols: ["אירועים קרובים", "הזמנות מאושרות ב־30 יום", "ממתינים לתשלום"],
    sql: `(SELECT COUNT(*) FROM ev_shows s2 WHERE s2.business = b.id AND s2.canceled IS NULL AND s2.starts_at >= (SELECT now_iso FROM p)) AS a,
          (SELECT COUNT(*) FROM ev_bookings e WHERE e.business = b.id AND e.status = 'confirmed' AND e.created >= (SELECT since30 FROM p)) AS b,
          (SELECT COUNT(*) FROM ev_bookings e WHERE e.business = b.id AND e.status = 'unpaid') AS c,
          (SELECT MAX(e.created) FROM ev_bookings e WHERE e.business = b.id) AS last_activity`,
  },
};

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

/** A library's access comes from its contract, not a subscription. */
function libraryAccess(r: Row, today: string): { label: string; tone: string } {
  if (r.suspended) return { label: "מושהית", tone: "suspended" };
  if (r.lib_frozen) return { label: "מוקפאת", tone: "past_due" };
  if (r.lib_until && r.lib_until.slice(0, 10) >= today) return { label: `חוזה עד ${shortDate(r.lib_until)}`, tone: "active" };
  if (r.lib_until) return { label: `החוזה נגמר ${shortDate(r.lib_until)}`, tone: "past_due" };
  return { label: "בלי חוזה", tone: "none" };
}

export default async function AdminProductPage({ params, searchParams }: { params: Promise<{ product: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const { product } = await params;
  if (!isProduct(product)) notFound();
  const p = PRODUCTS[product];
  const showArchived = one((await searchParams).archived) === "1";

  const now = new Date();
  const nowIso = now.toISOString();
  // Dates in trips and loans are Israel calendar days ("2026-12-20").
  const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
  const since30 = new Date(now.getTime() - 30 * 86_400_000).toISOString();

  const n = NUMBERS[product];
  const res = await getD1()
    .prepare(
      `WITH p AS (SELECT ?2 AS today, ?3 AS since30, ?4 AS now_iso, ?5 AS in7)
       SELECT b.id, b.name, b.created, b.archived, b.suspended, b.comp_until, b.lib_until, b.lib_frozen, s.status, u.email AS owner_email,
         (SELECT COUNT(*) FROM customers c WHERE c.business = b.id AND c.archived IS NULL) AS customers,
         ${n.sql}
       FROM businesses b
       LEFT JOIN subscriptions s ON s.business = b.id
       LEFT JOIN users u ON u.id = b.owner
       WHERE ${isSuiteProduct(product) ? "b.suite" : "b.program"} = ?1
       ORDER BY b.archived IS NOT NULL, b.created DESC LIMIT 500`,
    )
    .bind(product, today, since30, nowIso, new Date(now.getTime() + 7 * 86_400_000).toISOString())
    .all<Row>();
  const everything = res.results;
  const open = everything.filter((r) => !r.archived);
  const closed = everything.length - open.length;
  const rows = showArchived ? everything.filter((r) => r.archived) : open;
  const sum = (k: "a" | "b" | "c" | "customers") => open.reduce((t, r) => t + (r[k] ?? 0), 0);

  return (
    <div className="admin" dir="rtl">
      <AdminHeader active={`/admin/p/${product}`} />
      <main id="main" tabIndex={-1}>
        <div className="page-head">
          <div>
            <h1>{p.name}</h1>
            <p className="muted">{p.line}</p>
          </div>
          <div className="head-actions">
            {p.login && <a className="btn soft" href={p.login}>דף הכניסה של המוצר</a>}
            <a className="btn primary" href={`/admin/new?program=${product}`}>＋ {p.newLabel}</a>
          </div>
        </div>

        <section className="stats admin-stats">
          <div className="stat"><span className="stat-label">{p.plural}</span><strong>{open.length}</strong><small>{closed ? `${closed} סגורים` : "פעילים"}</small></div>
          <div className="stat"><span className="stat-label">{n.cols[0]}</span><strong>{sum("a")}</strong><small>בכל ה{p.plural}</small></div>
          <div className="stat"><span className="stat-label">{n.cols[1]}</span><strong>{sum("b")}</strong><small>&nbsp;</small></div>
          <div className="stat"><span className="stat-label">{n.cols[2]}</span><strong>{sum("c")}</strong><small>&nbsp;</small></div>
        </section>

        <section className="panel">
          <div className="section-head">
            <h2>{showArchived ? "סגורים" : "כולם"}</h2>
            <p>{rows.length} {showArchived ? "סגורים" : "פעילים"}</p>
          </div>
          {closed > 0 && (
            <div className="admin-chips" role="group" aria-label="סינון">
              <a href="?" className="admin-chip" aria-pressed={!showArchived}>פעילים <b>{open.length}</b></a>
              <a href="?archived=1" className="admin-chip st-none" aria-pressed={showArchived}>סגורים <b>{closed}</b></a>
            </div>
          )}
          <div className="table-wrap">
            <table className="admin-table">
              <thead>
                <tr><th>{p.unit}</th><th>גישה</th><th>{p.people}</th><th>{n.cols[0]}</th><th>{n.cols[1]}</th><th>{n.cols[2]}</th><th>פעילות אחרונה</th><th>נוצר</th><th><span className="sr-only">פעולות</span></th></tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const st = adminStatus(r, nowIso);
                  const access = r.archived ? { label: "סגור", tone: "none" } : product === "library" ? libraryAccess(r, today) : { label: STATUS_LABEL[st], tone: st };
                  return (
                    <tr key={r.id}>
                      <td>
                        <a href={`/admin/b/${r.id}`}><strong>{r.name}</strong></a>
                        <small dir="ltr" className="admin-email admin-sub">{r.owner_email ?? "—"}</small>
                      </td>
                      <td><span className={"admin-chip small st-" + access.tone}>{access.label}</span></td>
                      <td>{r.customers}</td>
                      <td>{r.a}</td>
                      <td>{r.b}</td>
                      <td>{r.c}</td>
                      <td>{r.last_activity ? shortDateTime(r.last_activity) : <span className="muted">אין</span>}</td>
                      <td>{shortDate(r.created)}</td>
                      <td className="admin-row-actions">
                        {!r.archived && <a className="btn primary small" href={deskHref(product, r.id)}>כניסה לממשק</a>}
                        <a className="btn soft small" href={`/admin/b/${r.id}`}>ניהול</a>
                      </td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={9} className="muted">{showArchived ? "אין סגורים." : `עוד אין כאן אף ${p.unit}.`}</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="form-hint">״כניסה לממשק״ פותח את המסכים של המוצר עצמו, כמו שה{p.unit} רואה אותם. שינוי שעושים שם משנה את הנתונים האמיתיים של ה{p.unit}.</p>
        </section>
      </main>
    </div>
  );
}
