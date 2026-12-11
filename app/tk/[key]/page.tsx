import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { getD1 } from "../../../db";
import { appleConfig } from "../../../lib/server/apple-wallet";
import { walletConfig } from "../../../lib/server/google-wallet";
import { ticketByKey } from "../../../lib/server/evently";
import { evWords, money, seatText, whenText } from "../../../lib/evently";
import { QrImage } from "../../../components/qr";
import "../../evently/evently.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Evently", robots: { index: false }, referrer: "no-referrer", icons: { icon: "/evently/mark.png", apple: "/evently/apple-touch-icon.png" } };

const T = {
  he: { apple: "הוספה ל־Apple Wallet", google: "הוספה ל־Google Wallet", walletWhy: "בארנק של הטלפון הכרטיס עולה לבד לפני האירוע, ומגיעים אליו העדכונים.", missing: "הכרטיס לא נמצא", missingText: "ייתכן שהקישור לא מלא. אפשר לפנות למארגן.", latest: "הודעה מהמארגן", order: "להזמנה ולפרטי התשלום", enteredAt: "נכנס ב־" },
  ar: { apple: "إضافة إلى Apple Wallet", google: "إضافة إلى Google Wallet", walletWhy: "في محفظة الهاتف تظهر التذكرة وحدها قبل الفعالية، وتصلها التحديثات.", missing: "لم يتم العثور على التذكرة", missingText: "ربما الرابط غير كامل. يمكن التوجه إلى المنظّم.", latest: "رسالة من المنظّم", order: "إلى الطلب وتفاصيل الدفع", enteredAt: "دخل في " },
  en: { apple: "Add to Apple Wallet", google: "Add to Google Wallet", walletWhy: "In your phone's wallet the ticket shows up by itself before the event, and updates arrive there.", missing: "Ticket not found", missingText: "The link may be incomplete. Please contact the organizer.", latest: "Message from the organizer", order: "Order and payment details", enteredAt: "Checked in at " },
} as const;

// One ticket: the event, the seat, the holder, the code the door scans (once the order is paid), and the wallet.
export default async function TicketPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const db = getD1();
  const card = await ticketByKey(db, key);
  if (!card) {
    return (
      <main className="evp evp-missing" dir="rtl" lang="he">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
        <img src="/evently/logo-960.png" alt="Evently" width={180} height={57} />
        <h1>{T.he.missing}</h1>
        <p>{T.he.missingText}</p>
      </main>
    );
  }
  const lang = card.lang === "ar" ? "ar" : card.lang === "en" ? "en" : "he";
  const t = T[lang];
  const w = evWords(lang);
  const e = card.event;
  const now = new Date();
  const msg = await db.prepare("SELECT c.lib_msg, c.lib_msg_at FROM customers c JOIN evt_tickets k ON k.customer = c.id WHERE k.id = ?").bind(card.ticket.id).first<{ lib_msg: string | null; lib_msg_at: string | null }>();
  const recent = msg?.lib_msg && msg.lib_msg_at && now.getTime() - Date.parse(msg.lib_msg_at) < 14 * 86_400_000 ? msg.lib_msg : null;
  const ua = (await headers()).get("user-agent") ?? "";
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR/i.test(ua));
  const apple = appleConfig(env) !== null;
  const google = walletConfig(env) !== null;
  const k = encodeURIComponent(key);
  const valid = card.ticket.status === "valid" && e.status !== "canceled";
  const state = card.ticket.status === "canceled" ? (e.status === "canceled" ? w.eventCanceled : w.canceled) : card.ticket.status === "reserved" ? w.reserved : card.ticket.entered ? w.used : w.valid;
  const fmt = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang === "ar" ? "ar" : "he-IL", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="evp" dir={lang === "en" ? "ltr" : "rtl"} lang={lang} style={{ ["--evp-accent" as string]: card.section.color }}>
      <header className="evp-top">
        <span className="evp-org">{card.business.name}</span>
        {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
        <img src="/evently/logo-960.png" alt="Evently" width={96} height={30} />
      </header>
      <main className="evp-main evp-narrow">
        <article className={`evt-ticket is-${valid ? "valid" : "off"}`} aria-label={`${w.ticket} ${card.ticket.number}`}>
          <div className="evt-head">
            <span className="evt-state">{state}</span>
            <h1>{e.title}</h1>
            <p>{whenText(e, lang)}</p>
          </div>
          <dl className="evt-facts">
            <div className="evt-wide"><dt>{card.seat ? card.section.name : w.ticket}</dt><dd>{card.seat ? `${w.row} ${card.seat.row_label} · ${w.seat} ${card.seat.seat_no}` : card.section.name}</dd></div>
            <div><dt>{w.holder}</dt><dd>{card.ticket.holder}</dd></div>
            <div><dt>{w.number}</dt><dd className="evp-num">{card.ticket.number}</dd></div>
            {e.doors && <div><dt>{w.doors}</dt><dd className="evp-num">{e.doors}</dd></div>}
            {(e.venue || e.address) && <div className="evt-wide"><dt>{w.where}</dt><dd>{[e.venue, e.address].filter(Boolean).join(", ")}</dd></div>}
          </dl>
          <div className="evt-code">
            {valid ? (
              <>
                <QrImage text={"perkly:" + card.ticket.scan_code} size={200} label={`${w.showAtDoor} · ${card.ticket.number}`} />
                <small>{card.ticket.entered ? t.enteredAt + fmt.format(new Date(card.ticket.entered)) : w.showAtDoor}</small>
              </>
            ) : card.ticket.status === "reserved" ? <p className="evp-due">{w.notValidYet}</p> : null}
          </div>
        </article>
        {recent && <section className="evp-msg" aria-label={t.latest}><span>{t.latest}</span><p>{recent}</p></section>}
        {card.ticket.status !== "canceled" && (
          <div className="evp-acts">
            {apple && (isIOS || !google) && <a className="evp-btn" href={`/api/wallet/apple/${k}`}>{t.apple}</a>}
            {google && !isIOS && <a className="evp-btn" href={`/api/wallet/google/${k}`} target="_blank" rel="noreferrer">{t.google}</a>}
            {(apple || google) && <p className="evp-muted">{t.walletWhy}</p>}
          </div>
        )}
        <p className="evp-muted">{seatText(lang, card.section.name, card.seat)} · {money(card.section.price, lang)} · {w.order} <span className="evp-num">{card.order.ref}</span></p>
        {card.ticket.status === "reserved" && <p><a className="evp-link" href={`/o/${encodeURIComponent(card.order.key)}`}>{t.order}</a></p>}
      </main>
    </div>
  );
}
