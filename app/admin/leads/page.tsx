import { getD1 } from "../../../db";
import { formatPhone } from "../../../lib/phone";
import { requireAdminPage, shortDateTime } from "../../../lib/server/admin";
import { AdminHeader } from "../admin-header";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false }, title: "Perkly · פניות" };

const KIND: Record<string, string> = {
  cafe: "בית קפה", barber: "מספרה", food: "מסעדה או פיצרייה", icecream: "גלידרייה", studio: "סטודיו או חדר כושר", bar: "בר", other: "אחר",
};

type Lead = {
  created: string; business: string; contact: string; phone: string; email: string | null; kind: string | null;
  city: string | null; kit: number; note: string | null; lang: string; consent_marketing: number;
};

// Requests from the public "talk to us" form (/contact). These are business contacts, not customers of a business.
/** An ISO time this many days back (outside render, which must stay pure). */
function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

export default async function AdminLeadsPage() {
  await requireAdminPage();
  const db = getD1();
  const leads = await db
    .prepare("SELECT created, business, contact, phone, email, kind, city, kit, note, lang, consent_marketing FROM leads WHERE source = 'contact' ORDER BY created DESC LIMIT 300")
    .all<Lead>();
  const rows = leads.results;
  // Sign-ups (/start): the contact details come first, so a sign-up that stopped half-way can still be followed up.
  const started = (await db
    .prepare(
      `SELECT l.created, l.updated, l.business, l.contact, l.phone, l.lang, l.business_id, b.name AS biz_name, s.status AS sub
       FROM leads l LEFT JOIN businesses b ON b.id = l.business_id LEFT JOIN subscriptions s ON s.business = l.business_id
       WHERE l.source = 'start' ORDER BY l.created DESC LIMIT 300`,
    )
    .all<{ created: string; updated: string | null; business: string; contact: string; phone: string; lang: string; business_id: string | null; biz_name: string | null; sub: string | null }>()).results;
  const stage = (r: (typeof started)[number]) =>
    !r.business_id ? { text: "רק פרטים, לא סיים", tone: "late" } : r.sub === "active" || r.sub === "trialing" ? { text: "פתח עסק ושילם", tone: "ok" } : { text: "פתח עסק, בלי תשלום", tone: "mid" };
  const week = daysAgo(7);

  return (
    <div className="admin" dir="rtl">
      <AdminHeader active="/admin/leads" />
      <main id="main" tabIndex={-1}>
        <h1>פניות והרשמות</h1>
        <p className="muted">
          {rows.length} פניות מהטופס ב־perkly.shop/contact, {rows.filter((l) => l.created >= week).length} מהן בשבוע האחרון.
          אחרי השיחה, שלחו לעסק את הקישור לפתיחת חשבון: perkly.shop/start.
        </p>
        <h2>התחילו הרשמה</h2>
        <p className="muted">
          כל מי שהתחיל לפתוח חשבון ב־perkly.shop/start. הצעד הראשון הוא שם, טלפון ושם העסק, ולכן אפשר לחזור גם למי שלא סיים.
          {" "}{started.filter((r) => !r.business_id).length} לא סיימו.
        </p>
        <div className="panel table-wrap">
          {started.length === 0 ? <p className="muted">עוד אין הרשמות.</p> : (
            <table>
              <thead><tr><th>התחיל</th><th>שם</th><th>טלפון</th><th>עסק</th><th>איפה עצר</th></tr></thead>
              <tbody>
                {started.map((r, i) => {
                  const st = stage(r);
                  return (
                    <tr key={i}>
                      <td>{shortDateTime(r.created)}</td>
                      <td dir="auto"><strong>{r.contact}</strong></td>
                      <td><a href={`https://wa.me/${r.phone.replace("+", "")}`} target="_blank" rel="noopener noreferrer" dir="ltr">{formatPhone(r.phone)}</a></td>
                      <td dir="auto">{r.business_id ? <a href={`/admin/b/${r.business_id}`}>{r.biz_name ?? r.business}</a> : r.business}</td>
                      <td><span className={"chip lead-" + st.tone}>{st.text}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <h2>פניות &quot;דברו איתנו&quot;</h2>
        <div className="panel table-wrap">
          {rows.length === 0 ? (
            <p className="muted">אין פניות עדיין.</p>
          ) : (
            <table>
              <thead>
                <tr><th>התקבלה</th><th>עסק</th><th>איש קשר</th><th>טלפון</th><th>אימייל</th><th>סוג ועיר</th><th>ערכה</th><th>שפה</th><th>דיוור</th><th>הערה</th></tr>
              </thead>
              <tbody>
                {rows.map((l, i) => (
                  <tr key={i}>
                    <td>{shortDateTime(l.created)}</td>
                    <td><strong dir="auto">{l.business}</strong></td>
                    <td dir="auto">{l.contact}</td>
                    <td><a href={`https://wa.me/${l.phone.replace("+", "")}`} target="_blank" rel="noopener noreferrer" dir="ltr">{formatPhone(l.phone)}</a></td>
                    <td dir="ltr">{l.email ?? "—"}</td>
                    <td dir="auto">{[l.kind ? KIND[l.kind] ?? l.kind : null, l.city].filter(Boolean).join(" · ") || "—"}</td>
                    <td>{l.kit ? "כן" : "—"}</td>
                    <td>{l.lang === "ar" ? "ערבית" : l.lang === "en" ? "אנגלית" : "עברית"}</td>
                    <td>{l.consent_marketing ? "מאשר" : "לא"}</td>
                    <td className="admin-wrap" dir="auto">{l.note ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </main>
    </div>
  );
}
