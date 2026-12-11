"use client";
// The buyer's side of an event: pick seats on the map or a number of standing places, leave a name and a phone,
// agree to the terms, and reserve. The order page (/o/<key>) then says how to pay and holds the tickets.
import { useMemo, useRef, useState } from "react";
import { post } from "../../../lib/api";
import { evWords, money } from "../../../lib/evently";
import { EventMap, type MapSeat, type MapSection } from "../../../components/evently-map";

type Lang = "he" | "ar" | "en";
type State = "on_sale" | "draft" | "closed" | "canceled" | "over";
type Ev = { title: string; subtitle: string | null; venue: string | null; address: string | null; about: string | null; when: string; doors: string | null; max: number; hold: number };

const T = {
  he: { sections: "כרטיסים", pickOnMap: "בוחרים כיסא במפה", left: (n: number) => (n ? `נשארו ${n}` : "אזל"), less: "פחות", more: "עוד", yourPick: "הבחירה שלך", none: "עוד לא נבחרו כרטיסים.", remove: "הסרה",
    details: "הפרטים שלך", namePh: "השם שיופיע על הכרטיסים", phoneHint: "לשאלות על ההזמנה", hold: (h: number) => `המקומות נשמרים ל־${h} שעות עד שהתשלום מאושר.`, terms: "תנאי השימוש", privacy: "מדיניות הפרטיות",
    agree: "קראתי ואני מסכים/ה ל", and: " ול", about: "על האירוע", errors: { seat_taken: "אחד המקומות נתפס הרגע. סימנו מחדש מה פנוי, בחרו שוב.", sold_out: "לא נשארו מספיק מקומות באזור הזה.", too_many: "יותר מדי כרטיסים בהזמנה אחת.", bad_buyer: "בדקו את השם, הטלפון והאימייל, וסמנו את ההסכמה לתנאים.", not_on_sale: "המכירה לא פתוחה.", closed: "המכירה נסגרה.", canceled: "האירוע בוטל.", over: "האירוע כבר התקיים.", rate_limited: "יותר מדי הזמנות מהחיבור הזה. נסו שוב מאוחר יותר.", network: "אין חיבור. נסו שוב: לא תיווצר הזמנה כפולה.", generic: "משהו השתבש. נסו שוב." } as Record<string, string>,
    by: "מאורגן על ידי", poweredBy: "כרטיסים ב־Evently" },
  ar: { sections: "التذاكر", pickOnMap: "اختاروا مقعداً على الخريطة", left: (n: number) => (n ? `متبقٍ ${n}` : "نفدت"), less: "أقل", more: "أكثر", yourPick: "اختيارك", none: "لم تُختر تذاكر بعد.", remove: "إزالة",
    details: "تفاصيلك", namePh: "الاسم الذي يظهر على التذاكر", phoneHint: "للأسئلة عن الطلب", hold: (h: number) => `تُحجز المقاعد ${h} ساعة حتى يُؤكَّد الدفع.`, terms: "شروط الاستخدام", privacy: "سياسة الخصوصية",
    agree: "قرأت وأوافق على ", and: " و", about: "عن الفعالية", errors: { seat_taken: "أحد المقاعد حُجز للتو. حدّثنا المتاح، اختاروا مجدداً.", sold_out: "لم يبقَ ما يكفي من الأماكن في هذا القسم.", too_many: "تذاكر كثيرة في طلب واحد.", bad_buyer: "تحققوا من الاسم والهاتف والبريد، ووافقوا على الشروط.", not_on_sale: "البيع غير مفتوح.", closed: "انتهى البيع.", canceled: "أُلغيت الفعالية.", over: "انتهت الفعالية.", rate_limited: "طلبات كثيرة من هذا الاتصال. حاولوا لاحقاً.", network: "لا اتصال. حاولوا مجدداً: لن يُنشأ طلب مكرر.", generic: "حدث خطأ. حاولوا مجدداً." } as Record<string, string>,
    by: "من تنظيم", poweredBy: "تذاكر عبر Evently" },
  en: { sections: "Tickets", pickOnMap: "Pick a seat on the map", left: (n: number) => (n ? `${n} left` : "Sold out"), less: "Fewer", more: "More", yourPick: "Your pick", none: "No tickets chosen yet.", remove: "Remove",
    details: "Your details", namePh: "The name on the tickets", phoneHint: "For questions about the order", hold: (h: number) => `Seats are held for ${h} hours until the payment is confirmed.`, terms: "terms of use", privacy: "privacy policy",
    agree: "I have read and agree to the ", and: " and the ", about: "About the event", errors: { seat_taken: "One of the seats was just taken. We've updated what's free; please pick again.", sold_out: "Not enough places left in this section.", too_many: "Too many tickets in one order.", bad_buyer: "Check the name, phone and email, and tick the terms.", not_on_sale: "Tickets aren't on sale.", closed: "Sales are closed.", canceled: "The event is canceled.", over: "The event has taken place.", rate_limited: "Too many orders from this connection. Try again later.", network: "No connection. Try again: no double order will be made.", generic: "Something went wrong. Try again." } as Record<string, string>,
    by: "Organized by", poweredBy: "Tickets by Evently" },
} as const;

export default function EventSale({ lang, state, eventKey, business, event, picture, sections: initSections, seats: initSeats, stage }: {
  lang: Lang; state: State; eventKey: string; business: { name: string; color: string }; event: Ev; picture: string | null;
  sections: MapSection[]; seats: MapSeat[]; stage: string;
}) {
  const t = T[lang];
  const w = evWords(lang);
  const dir = lang === "en" ? "ltr" : "rtl";
  const [sections, setSections] = useState(initSections);
  const [seats, setSeats] = useState(initSeats);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef<string | null>(null);
  const open = state === "on_sale";
  const bySection = useMemo(() => Object.fromEntries(sections.map((s) => [s.id, s])), [sections]);
  const count = picked.size + Object.values(qty).reduce((a, b) => a + b, 0);
  const total = [...picked].reduce((sum, id) => sum + (bySection[seats.find((s) => s.id === id)?.section ?? ""]?.price ?? 0), 0)
    + Object.entries(qty).reduce((sum, [id, n]) => sum + (bySection[id]?.price ?? 0) * n, 0);
  const hasSeats = sections.some((s) => s.kind === "seats");
  const changed = () => { requestId.current = null; setError(""); };

  function toggleSeat(seat: MapSeat) {
    if (!open) return;
    const next = new Set(picked);
    if (next.has(seat.id)) next.delete(seat.id);
    else {
      if (count >= event.max) { setError(w.maxReached.replace("{n}", String(event.max))); return; }
      next.add(seat.id);
    }
    setPicked(next);
    changed();
  }
  function setGa(sec: MapSection, n: number) {
    const others = count - (qty[sec.id] ?? 0);
    const cap = Math.min(sec.left ?? 0, event.max - others);
    if (n > cap) { if (n > event.max - others) setError(w.maxReached.replace("{n}", String(event.max))); return; }
    setQty({ ...qty, [sec.id]: Math.max(0, n) });
    changed();
  }

  async function refresh() {
    const r = await fetch(`/api/evently/public?key=${encodeURIComponent(eventKey)}`);
    if (!r.ok) return;
    const d = await r.json() as { sections: MapSection[]; seats: { id: string; section: string; row_label: string; seat_no: number; ri: number; si: number; free: boolean }[] };
    setSections(d.sections);
    const fresh: MapSeat[] = d.seats.map((s) => ({ id: s.id, section: s.section, row_label: s.row_label, seat_no: s.seat_no, ri: s.ri, si: s.si, state: s.free ? "free" : "taken" }));
    setSeats(fresh);
    setPicked(new Set([...picked].filter((id) => fresh.find((s) => s.id === id)?.state === "free")));
    setQty(Object.fromEntries(Object.entries(qty).map(([id, n]) => [id, Math.min(n, d.sections.find((s) => s.id === id)?.left ?? 0)])));
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !count) return;
    const f = new FormData(e.currentTarget);
    const buyer = { name: String(f.get("name") ?? ""), phone: String(f.get("phone") ?? ""), email: String(f.get("email") ?? ""), consent_terms: f.get("terms") === "on", consent_marketing: f.get("marketing") === "on" };
    if (!buyer.consent_terms) { setError(t.errors.bad_buyer); return; }
    setBusy(true);
    setError("");
    // One id per attempt: pressing again after a lost answer gives the same order, not a second one.
    requestId.current ??= crypto.randomUUID().replace(/-/g, "");
    const items = [
      ...[...picked].map((id) => ({ section: seats.find((s) => s.id === id)!.section, seat: id })),
      ...Object.entries(qty).filter(([, n]) => n > 0).map(([section, n]) => ({ section, qty: n })),
    ];
    const r = await post<{ key: string }>("/api/evently/public", { key: eventKey, request: requestId.current, buyer, items });
    if (r.ok) { window.location.href = `/o/${encodeURIComponent(r.data.key)}`; return; }
    setBusy(false);
    if (!r.network) requestId.current = null;
    setError(t.errors[r.network ? "network" : r.code] ?? t.errors.generic);
    if (r.code === "seat_taken" || r.code === "sold_out") await refresh();
  }

  const closedText = state === "canceled" ? w.eventCanceled : state === "over" ? w.over : state === "closed" ? w.closed : state === "draft" ? w.notOnSale : "";
  const pickedSeats = [...picked].map((id) => seats.find((s) => s.id === id)!).filter(Boolean);

  return (
    <div className="evp" dir={dir} lang={lang} style={{ ["--evp-accent" as string]: business.color }}>
      <header className="evp-top">
        <span className="evp-org">{business.name}</span>
        {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
        <img src="/evently/logo-960.png" alt="Evently" width={96} height={30} />
      </header>
      <main className="evp-main">
        <section className="evp-hero" aria-labelledby="evp-title">
          <h1 id="evp-title">{event.title}</h1>
          {event.subtitle && <p className="evp-sub">{event.subtitle}</p>}
          <dl className="evp-facts">
            <div><dt>{w.when}</dt><dd>{event.when}</dd></div>
            {(event.venue || event.address) && <div><dt>{w.where}</dt><dd>{[event.venue, event.address].filter(Boolean).join(", ")}</dd></div>}
            {event.doors && <div><dt>{w.doors}</dt><dd className="evp-num">{event.doors}</dd></div>}
          </dl>
        </section>
        {closedText && <p className="evp-closed" role="status">{closedText}</p>}
        <div className="evp-cols">
          <div className="evp-pick">
            {hasSeats || picture ? (
              <section aria-label={w.map}>
                <EventMap sections={sections} seats={seats} picture={picture} lang={lang} picked={picked} mode="buy" stage={stage} onSeat={open ? (s) => toggleSeat(s) : undefined} />
              </section>
            ) : null}
            <section className="evp-sections" aria-labelledby="evp-sections-title">
              <h2 id="evp-sections-title">{t.sections}</h2>
              <ul>
                {sections.map((s) => (
                  <li key={s.id} style={{ ["--sec" as string]: s.color }}>
                    <span className="evp-sec-dot" aria-hidden="true" />
                    <span className="evp-sec-name"><b>{s.name}</b><small>{money(s.price, lang)} · {s.kind === "ga" ? t.left(s.left ?? 0) : (s.left ?? 0) ? t.pickOnMap : w.soldOut}</small></span>
                    {s.kind === "ga" && open && (s.left ?? 0) > 0 && (
                      <span className="evp-qty" role="group" aria-label={`${w.qty}: ${s.name}`}>
                        <button type="button" onClick={() => setGa(s, (qty[s.id] ?? 0) - 1)} disabled={!qty[s.id]} aria-label={`${t.less}: ${s.name}`}>−</button>
                        <output aria-live="polite">{qty[s.id] ?? 0}</output>
                        <button type="button" onClick={() => setGa(s, (qty[s.id] ?? 0) + 1)} aria-label={`${t.more}: ${s.name}`}>+</button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            {event.about && <section className="evp-about"><h2>{t.about}</h2><p>{event.about}</p></section>}
          </div>
          {open && (
            <form className="evp-order" onSubmit={submit} aria-labelledby="evp-order-title">
              <h2 id="evp-order-title">{t.yourPick}</h2>
              {!count ? <p className="evp-muted">{t.none}</p> : (
                <ul className="evp-chosen">
                  {pickedSeats.map((s) => (
                    <li key={s.id}><span>{bySection[s.section]?.name} · {w.row} {s.row_label} · {w.seat} {s.seat_no}</span><span className="evp-num">{money(bySection[s.section]?.price ?? 0, lang)}</span>
                      <button type="button" className="evp-x" onClick={() => toggleSeat(s)} aria-label={`${t.remove}: ${w.row} ${s.row_label} ${w.seat} ${s.seat_no}`}>×</button></li>
                  ))}
                  {Object.entries(qty).filter(([, n]) => n > 0).map(([id, n]) => (
                    <li key={id}><span>{bySection[id]?.name} × {n}</span><span className="evp-num">{money((bySection[id]?.price ?? 0) * n, lang)}</span>
                      <button type="button" className="evp-x" onClick={() => setGa(bySection[id], 0)} aria-label={`${t.remove}: ${bySection[id]?.name}`}>×</button></li>
                  ))}
                </ul>
              )}
              <p className="evp-total"><span>{w.total}</span><b className="evp-num">{money(total, lang)}</b></p>
              <fieldset className="evp-fs">
                <legend>{t.details}</legend>
                <label>{w.name}<input name="name" required minLength={2} maxLength={60} autoComplete="name" placeholder={t.namePh} /></label>
                <label>{w.phone}<input name="phone" type="tel" required inputMode="tel" autoComplete="tel" dir="ltr" maxLength={20} placeholder="050-1234567" aria-describedby="evp-phone-hint" /><small id="evp-phone-hint">{t.phoneHint}</small></label>
                <label>{w.email}<input name="email" type="email" inputMode="email" autoComplete="email" dir="ltr" maxLength={120} /></label>
                <label className="evp-check"><input type="checkbox" name="terms" required /><span>{t.agree}<a href="/terms" target="_blank" rel="noopener">{t.terms}</a>{t.and}<a href="/privacy" target="_blank" rel="noopener">{t.privacy}</a></span></label>
                <label className="evp-check"><input type="checkbox" name="marketing" /><span>{w.marketing}</span></label>
              </fieldset>
              {total > 0 && <p className="evp-muted">{t.hold(event.hold)}</p>}
              {error && <p className="evp-error" role="alert">{error}</p>}
              <button className="evp-btn" disabled={busy || !count} aria-busy={busy}>{busy ? w.reserving : w.reserve}{count ? ` · ${count} ${count === 1 ? w.ticket : w.tickets}` : ""}</button>
            </form>
          )}
        </div>
      </main>
      <footer className="evp-foot"><span>{t.by} {business.name}</span><span>{t.poweredBy}</span><a href="/privacy">{t.privacy}</a><a href="/terms">{t.terms}</a></footer>
    </div>
  );
}
