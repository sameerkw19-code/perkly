import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { getD1 } from "../../../db";
import { appleConfig } from "../../../lib/server/apple-wallet";
import { walletConfig } from "../../../lib/server/google-wallet";
import { liveDesign } from "../../../lib/server/designs";
import { cardByKey, cardDepDate, cardDepTime, currentFlight } from "../../../lib/server/travel";
import { crmWords } from "../../../lib/travel-crm";
import { currentLeg, legs, showDate, travelWords, type Leg } from "../../../lib/travel";
import "./trip.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Perkly Travel", referrer: "no-referrer", robots: { index: false }, icons: { icon: "/travel/mark.png", apple: "/travel/apple-touch-icon.png" } };

const T = {
  he: { apple: "הוספה ל־Apple Wallet", google: "הוספה ל־Google Wallet", pdf: "כרטיסייה ופרטי הנסיעה (PDF)", call: "התקשרו לסוכנות", walletWhy: "בארנק של הטלפון הכרטיס עולה לבד לפני הטיסה, ומגיעות אליו התזכורות.", notFound: "הכרטיס לא נמצא", notFoundText: "ייתכן שהקישור לא מלא, או שהנסיעה הוסרה. אפשר לפנות לסוכנות.", latest: "הודעה מהסוכנות", note: "זה כרטיס הנסיעה מהסוכנות, לא כרטיס העלייה למטוס. את כרטיס העלייה מנפיקה חברת התעופה.", noTime: "השעה תעודכן" },
  ar: { apple: "إضافة إلى Apple Wallet", google: "إضافة إلى Google Wallet", pdf: "التذاكر وتفاصيل الرحلة (PDF)", call: "اتصلوا بالوكالة", walletWhy: "في محفظة الهاتف تظهر البطاقة وحدها قبل الرحلة، وتصلها التذكيرات.", notFound: "لم يتم العثور على البطاقة", notFoundText: "ربما الرابط غير كامل، أو أُزيلت الرحلة. يمكن التوجه إلى الوكالة.", latest: "رسالة من الوكالة", note: "هذه بطاقة الرحلة من الوكالة، وليست بطاقة الصعود إلى الطائرة. بطاقة الصعود تصدرها شركة الطيران.", noTime: "سيتم تحديث الساعة" },
  en: { apple: "Add to Apple Wallet", google: "Add to Google Wallet", pdf: "Tickets and trip details (PDF)", call: "Call the agency", walletWhy: "In your phone's wallet the card shows up by itself before the flight, and the reminders arrive there.", notFound: "Card not found", notFoundText: "The link may be incomplete, or the trip was removed. Please contact the agency.", latest: "Message from the agency", note: "This is the agency's trip card, not a boarding pass. The airline issues the boarding pass.", noTime: "Time to be confirmed" },
} as const;

/** The passenger's trip page: the card, the wallet buttons, the PDF and the agency's phone. Also the QR on the pass. */
export default async function TripPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const db = getD1();
  const card = await cardByKey(db, key);
  if (!card) {
    return (
      <main className="trp trp-missing" dir="rtl">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
        <img src="/travel/logo-960.png" alt="Perkly Travel" width={220} height={32} />
        <h1>{T.he.notFound}</h1>
        <p>{T.he.notFoundText}</p>
      </main>
    );
  }
  const lang = card.lang === "ar" ? "ar" : card.lang === "en" ? "en" : "he";
  const t = T[lang];
  const w = travelWords(lang);
  const dir = lang === "en" ? "ltr" : "rtl";
  const design = await liveDesign(db, card.agency);
  const trip = card.trip;
  const now = new Date();
  const leg = currentLeg(trip, now);
  const [out, ret] = legs(trip);
  const msg = await db.prepare("SELECT lib_msg, lib_msg_at FROM customers WHERE id = ?").bind(card.passenger.id).first<{ lib_msg: string | null; lib_msg_at: string | null }>();
  const recent = msg?.lib_msg && msg.lib_msg_at && now.getTime() - Date.parse(msg.lib_msg_at) < 14 * 86_400_000 ? msg.lib_msg : null;
  const ua = (await headers()).get("user-agent") ?? "";
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR/i.test(ua));
  const apple = appleConfig(env) !== null;
  const google = walletConfig(env) !== null;
  const k = encodeURIComponent(key);
  const flightRow = (l: Leg) => (
    <div className="trp-leg" key={l.kind}>
      <span className="trp-leg-kind">{l.kind === "out" ? w.out : w.ret}</span>
      <div className="trp-route" dir="ltr">
        <b>{l.from ?? "✈"}</b><span className="trp-plane" aria-hidden="true">✈</span><b>{l.to ?? trip.dest}</b>
      </div>
      <dl className="trp-facts">
        <div><dt>{w.date}</dt><dd className="trp-num">{showDate(l.date)}</dd></div>
        <div><dt>{w.time}</dt><dd className="trp-num">{l.time ?? t.noTime}</dd></div>
        <div><dt>{w.flight}</dt><dd className="trp-num">{l.flight ?? "—"}</dd></div>
      </dl>
    </div>
  );
  return (
    <main className="trp" dir={dir} lang={lang} style={{ ["--trp-bg" as string]: design.colors.bg, ["--trp-fg" as string]: design.colors.fg }}>
      <header className="trp-top">
        <strong>{card.agency.name}</strong>
        {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
        <img src="/travel/logo-960.png" alt="Perkly Travel" width={130} height={19} />
      </header>
      <article className="trp-ticket" aria-label={`${w.trip}: ${trip.dest}`}>
        <div className="trp-head">
          <span>{w.trip}</span>
          <h1>{trip.dest}</h1>
          <p>{w.passenger}: <b>{card.passenger.name}</b></p>
        </div>
        <div className="trp-body">
          {flightRow(leg)}
          {card.flights.length > 0 && (() => {
            const crm = crmWords(lang);
            const cur = currentFlight(card.flights, now);
            return (
              <ul className="trp-flights" aria-label={crm.flightStatus}>
                {card.flights.map((f) => (
                  <li key={f.id} className={`trp-fl is-${f.status}${cur?.id === f.id ? " is-current" : ""}`}>
                    <span className="trp-num"><b>{f.ident}</b> {f.from_code && f.to_code ? `${f.from_code} → ${f.to_code}` : ""}</span>
                    <span className="trp-num">{showDate(cardDepDate(f))}{cardDepTime(f) ? ` · ${cardDepTime(f)}` : ""}{f.dep_est && f.dep_sched && f.dep_est !== f.dep_sched && !f.dep_act ? <s> {f.dep_sched.slice(11, 16)}</s> : null}</span>
                    <span className="trp-fl-status">{crm.status[f.status] ?? ""}{f.dep_terminal ? ` · ${crm.terminal} ${f.dep_terminal}` : ""}{f.dep_gate ? ` · ${crm.gate} ${f.dep_gate}` : ""}</span>
                  </li>
                ))}
              </ul>
            );
          })()}
          {ret && leg.kind === "out" && <div className="trp-next"><span>{w.ret}</span><b className="trp-num">{showDate(ret.date)}{ret.time ? ` · ${ret.time}` : ""}{ret.flight ? ` · ${ret.flight}` : ""}</b></div>}
          {leg.kind === "ret" && <div className="trp-next"><span>{w.out}</span><b className="trp-num">{showDate(out.date)}{out.flight ? ` · ${out.flight}` : ""}</b></div>}
          {trip.hotel && <div className="trp-next"><span>{w.hotel}</span><b>{trip.hotel}</b></div>}
        </div>
      </article>
      {recent && <section className="trp-msg" aria-label={t.latest}><span>{t.latest}</span><p>{recent}</p></section>}
      <div className="trp-acts">
        {apple && (isIOS || !google) && <a className="trp-btn trp-btn-dark" href={`/api/wallet/apple/${k}`}>{t.apple}</a>}
        {google && !isIOS && <a className="trp-btn trp-btn-dark" href={`/api/wallet/google/${k}`} target="_blank" rel="noreferrer">{t.google}</a>}
        {(apple || google) && <p className="trp-hint">{t.walletWhy}</p>}
        {trip.file && <a className="trp-btn" href={`/t/${k}/file`} target="_blank" rel="noreferrer">{t.pdf}</a>}
        {card.agency.travel_phone && <a className="trp-btn trp-btn-ghost" href={`tel:${card.agency.travel_phone.replace(/[^\d+]/g, "")}`}>{t.call} · <span className="trp-num">{card.agency.travel_phone}</span></a>}
      </div>
      {trip.notes && <p className="trp-notes">{trip.notes}</p>}
      <p className="trp-small">{t.note}</p>
    </main>
  );
}
