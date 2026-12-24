import { getD1 } from "../../../db";
import { orderByKey } from "../../../lib/server/evently";
import { evWords, money, seatText, whenText } from "../../../lib/evently";
import "../../evently/evently.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Evently", robots: { index: false }, referrer: "no-referrer", icons: { icon: "/evently/mark.png", apple: "/evently/apple-touch-icon.png" } };

const T = {
  he: { status: "מצב ההזמנה", tickets: "הכרטיסים", each: "לכל כרטיס קישור משלו: אפשר להעביר אותו למי שמגיע איתך.", until: "עד", missing: "ההזמנה לא נמצאה", missingText: "ייתכן שהקישור לא מלא. אפשר לפנות למארגן.", expiredText: "לא התקבל תשלום בזמן, והמקומות חזרו למכירה. אפשר להזמין שוב מדף האירוע.", canceledText: "ההזמנה בוטלה.", backToEvent: "לדף האירוע", keep: "שמרו את הקישור לדף הזה: הוא ההזמנה שלכם." },
  ar: { status: "حالة الطلب", tickets: "التذاكر", each: "لكل تذكرة رابط خاص: يمكن إرساله لمن يأتي معك.", until: "حتى", missing: "لم يتم العثور على الطلب", missingText: "ربما الرابط غير كامل. يمكن التوجه إلى المنظّم.", expiredText: "لم يصل الدفع في الوقت، وعادت المقاعد للبيع. يمكن الطلب مجدداً من صفحة الفعالية.", canceledText: "أُلغي الطلب.", backToEvent: "إلى صفحة الفعالية", keep: "احفظوا رابط هذه الصفحة: إنها طلبكم." },
  en: { status: "Order status", tickets: "Tickets", each: "Each ticket has its own link: send it to whoever comes with you.", until: "by", missing: "Order not found", missingText: "The link may be incomplete. Please contact the organizer.", expiredText: "No payment came in time, and the seats went back on sale. You can order again from the event page.", canceledText: "The order was canceled.", backToEvent: "Event page", keep: "Keep the link to this page: it's your order." },
} as const;

// The buyer's order: its state, how to pay and by when, and a link to each ticket.
export default async function OrderPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const data = await orderByKey(getD1(), key, new Date());
  if (!data) {
    return (
      <main className="evp evp-missing" dir="rtl" lang="he">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
        <img src="/evently/logo-960.png" alt="Evently" width={180} height={57} />
        <h1>{T.he.missing}</h1>
        <p>{T.he.missingText}</p>
      </main>
    );
  }
  const lang = data.lang === "ar" ? "ar" : data.lang === "en" ? "en" : "he";
  const t = T[lang];
  const w = evWords(lang);
  const { order, event, business, tickets } = data;
  const fmt = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang === "ar" ? "ar" : "he-IL", { timeZone: "Asia/Jerusalem", weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  const live = order.status === "reserved" || order.status === "paid";
  return (
    <div className="evp" dir={lang === "en" ? "ltr" : "rtl"} lang={lang} style={{ ["--evp-accent" as string]: business.color }}>
      <header className="evp-top">
        <span className="evp-org">{business.name}</span>
        {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
        <img src="/evently/logo-960.png" alt="Evently" width={96} height={30} />
      </header>
      <main className="evp-main evp-narrow">
        <section className={`evp-state is-${order.status}`} aria-labelledby="evo-title">
          <p className="evp-muted">{w.order} <b className="evp-num">{order.ref}</b></p>
          <h1 id="evo-title">{order.status === "paid" ? w.paidTitle : order.status === "reserved" ? w.reservedTitle : order.status === "expired" ? w.expired : w.canceled}</h1>
          <p className="evp-event"><b>{event.title}</b> · {whenText(event, lang)}{event.venue ? ` · ${event.venue}` : ""}</p>
          {order.status === "reserved" && (
            <>
              {order.hold_until && <p className="evp-due">{w.payBy.replace("{d}", fmt.format(new Date(order.hold_until)))}</p>}
              <div className="evp-pay"><h2>{w.howToPay}</h2><p>{event.pay_note || w.notValidYet}</p><p className="evp-pay-sum"><span>{w.total}</span><b className="evp-num">{money(order.total, lang)}</b></p><p className="evp-muted">{w.order}: <b className="evp-num">{order.ref}</b></p></div>
            </>
          )}
          {order.status === "expired" && <p>{t.expiredText}</p>}
          {order.status === "canceled" && <p>{t.canceledText}</p>}
        </section>
        {live && (
          <section className="evp-tickets" aria-labelledby="evo-tickets">
            <h2 id="evo-tickets">{t.tickets} ({tickets.length})</h2>
            <p className="evp-muted">{t.each}</p>
            <ul>
              {tickets.map((tk) => (
                <li key={tk.id}>
                  <span><b>{seatText(lang, tk.section_name, tk.row_label ? { row_label: tk.row_label, seat_no: tk.seat_no ?? 0 } : null)}</b><small>{w.number} <span className="evp-num">{tk.number}</span> · {tk.status === "valid" ? w.valid : w.reserved}</small></span>
                  {tk.key && <a className="evp-btn-soft" href={`/tk/${encodeURIComponent(tk.key)}`}>{w.openTicket}</a>}
                </li>
              ))}
            </ul>
            <p className="evp-muted">{t.keep}</p>
          </section>
        )}
        <p><a className="evp-link" href={`/e/${encodeURIComponent(event.public_key)}`}>{t.backToEvent}</a></p>
      </main>
    </div>
  );
}
