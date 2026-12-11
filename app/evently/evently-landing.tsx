"use client";
// The Evently product page (/evently for visitors): events with ticket sections and a numbered hall map, the public
// sale page, the ticket in the wallet, the door, the price, and a short form that saves the organizer as a lead
// (source 'evently'). The same look as the SMS, Travel and Workshops pages.
import { useEffect, useRef, useState } from "react";
import "../landing/landing.css";
import "../sms/sms.css";
import { Icon } from "../landing/visuals";
import { WHATSAPP_DISPLAY, waLink } from "../landing/content";
import { normalizePhone } from "../../lib/phone";
import { post } from "../../lib/api";

type Field = "contact" | "business" | "phone" | "email";

// The example event is made up, to show what a buyer sees. Everything shown exists in Evently's first version:
// no card payments yet (the organizer marks an order paid), and no commission.
const STEPS = [
  { icon: "plus", title: "בונים אירוע", text: "שם, תאריך, שעה ומקום, ואזורי כרטיסים: עמידה עם כמות, או מקומות ממוספרים בשורות. אפשר להעלות תמונה של האולם כרקע." },
  { icon: "users", title: "משתפים את דף המכירה", text: "קישור וקוד QR לדף האירוע. הקהל בוחר כיסא על המפה או כמות, ממלא שם וטלפון, והמקומות נשמרים." },
  { icon: "check", title: "מסמנים ״שולם״ וסורקים בכניסה", text: "כשהכסף מגיע (ביט, העברה, מזומן), מסמנים את ההזמנה כשולמה. כל כרטיס נכנס לארנק, ונסרק פעם אחת בדלת." },
];

const CARD = [
  { icon: "calendar", title: "האירוע והתאריך", text: "שם האירוע, יום ושעה, פתיחת דלתות והמקום. באייפון הכרטיס עולה למסך הנעילה לקראת האירוע." },
  { icon: "qr", title: "המקום והקוד", text: "גוש, שורה וכיסא, או אזור עמידה, ומספר כרטיס. הקוד לכניסה מופיע רק אחרי שההזמנה שולמה." },
  { icon: "check", title: "כניסה אחת", text: "סורקים במצלמה של הטלפון בכניסה. כרטיס שכבר נכנס, שלא שולם או של אירוע אחר, לא עובר." },
  { icon: "message", title: "עדכונים מהמארגן", text: "ההזמנה שולמה? האירוע בוטל? הקונה מקבל התראה בכרטיס בארנק, ובאימייל אם השאיר." },
];

const TIMELINE = [
  { when: "שמירת מקומות", text: "שורה C, כיסאות 7 ו־8 נשמרו. יש לשלם עד מחר ב־21:00, אחרת המקומות ישתחררו." },
  { when: "המארגן מסמן ״שולם״", text: "ההזמנה שולמה. נתראה בערב סטנדאפ, יום ה׳ 24.12 · 21:00." },
  { when: "בכניסה", text: "✓ כרטיס 1042 · שורה C כיסא 7 · נכנס" },
];

const FAQ = [
  { q: "הקהל צריך להוריד אפליקציה?", a: "לא. הקונה פותח את דף האירוע, בוחר מקום ומקבל קישור להזמנה. את הכרטיס מוסיפים ל־Apple Wallet באייפון או ל־Google Wallet באנדרואיד, או מציגים אותו בדפדפן." },
  { q: "איך מקבלים את הכסף?", a: "בגרסה הזו Evently לא סולקת אשראי. אתם כותבים איך משלמים (ביט, העברה, בקופה), והקונה רואה את זה אחרי שמירת המקומות. כשהכסף מגיע, מסמנים ״שולם״ והכרטיסים נכנסים לתוקף. אין עמלה על כרטיס." },
  { q: "מה קורה אם לא שילמו?", a: "המקומות שמורים לזמן שאתם קובעים (למשל 48 שעות). אחרי זה הם חוזרים למכירה לבד. כרטיס שלא שולם לא עובר בכניסה." },
  { q: "אפשר מקומות ממוספרים?", a: "כן. בונים גושים עם מספר שורות וכיסאות בכל שורה, ממקמים אותם על המפה, ואפשר לשים מתחת תמונה של האולם. אפשר גם לשמור כיסאות בצד (לאורחים או לטכני)." },
  { q: "איך סורקים בכניסה?", a: "פותחים את מסך הכניסה בטלפון של מי שעומד בדלת, וסורקים במצלמה. אפשר גם להקליד מספר כרטיס. שני טלפונים בדלת לא יכניסו את אותו כרטיס פעמיים." },
  { q: "אפשר למכור גם בטלפון או בקופה?", a: "כן. מהמסך של המארגן מוסיפים הזמנה בשם הקונה, בוחרים מקומות ומסמנים ששולם." },
];

export default function EventlyLanding({ signedIn }: { signedIn: boolean }) {
  const [errs, setErrs] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const thanks = useRef<HTMLHeadingElement>(null);
  const sending = useRef(false);
  const requestId = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || !("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.classList.add("sms-motion");
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
    }, { threshold: 0.08 });
    el.querySelectorAll(".sms-reveal").forEach((i) => io.observe(i));
    return () => io.disconnect();
  }, []);

  useEffect(() => { if (saved) thanks.current?.focus(); }, [saved]);

  function toForm(e: React.MouseEvent) {
    e.preventDefault();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("contact")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    window.setTimeout(() => form.current?.querySelector<HTMLInputElement>("input[name=contact]")?.focus({ preventScroll: true }), reduce ? 0 : 450);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending.current) return;
    const f = new FormData(e.currentTarget);
    const contact = String(f.get("contact") ?? "").trim();
    const business = String(f.get("business") ?? "").trim();
    const phone = String(f.get("phone") ?? "").trim();
    const email = String(f.get("email") ?? "").trim();
    const next: Partial<Record<Field, string>> = {};
    if (!contact) next.contact = "נא למלא שם מלא";
    if (!business) next.business = "נא למלא את שם ההפקה או המקום";
    if (!phone) next.phone = "נא למלא מספר טלפון";
    else if (!normalizePhone(phone)) next.phone = "מספר הטלפון לא נראה תקין. למשל: 050-1234567";
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = "כתובת האימייל לא נראית תקינה";
    setErrs(next);
    setError("");
    const first = (["contact", "business", "phone", "email"] as Field[]).find((k) => next[k]);
    if (first) { form.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus(); return; }
    sending.current = true;
    setBusy(true);
    requestId.current ??= crypto.randomUUID();
    const r = await post<{ id: string }>("/api/lead", { source: "evently", requestId: requestId.current, contact, business, phone, email: email || undefined, marketing: f.get("marketing") === "on", lang: "he" });
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setError(r.code === "rate_limited" ? "נשלחו יותר מדי פניות מהחיבור הזה. נסו שוב בעוד שעה, או כתבו לנו בוואטסאפ." : "לא הצלחנו לשמור את הפרטים. בדקו את החיבור ונסו שוב, או כתבו לנו בוואטסאפ. מה שמילאתם נשאר בטופס.");
      return;
    }
    setSaved(contact.split(" ")[0]);
  }

  const err = (k: Field) => (errs[k] ? <span id={`wsl-${k}-err`} className="su-err">{errs[k]}</span> : null);
  const aria = (k: Field) => ({ "aria-invalid": errs[k] ? true : undefined, "aria-describedby": errs[k] ? `wsl-${k}-err` : undefined });
  const waHelp = waLink("היי, אשמח לשמוע על Evently לאירועים שלנו.");

  return (
    <div className="lp sms tvl wsl evl" lang="he" dir="rtl" ref={root}>
      <a href="#main" className="lp-skip">דלגו לתוכן</a>
      <header className="sms-header">
        <div className="sms-wrap sms-header-row">
          {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
          <a href="/evently" className="tvl-logo evl-logo"><img src="/evently/logo-960.png" alt="Evently" width={128} height={40} /></a>
          <nav className="tvl-nav" aria-label="Evently">
            <a href={signedIn ? "/evently" : "/evently/login"} className="tvl-login">כניסה למארגנים</a>
            <a href="#contact" className="sms-headlink" onClick={toForm}>השאירו פרטים</a>
          </nav>
        </div>
      </header>

      <main id="main">
        <section className="sms-hero" aria-labelledby="wsl-title">
          <div className="sms-wrap sms-hero-grid">
            <div className="sms-hero-text">
              <span className="sms-pill">למסיבות, הופעות, סטנדאפ וכנסים</span>
              <h1 id="wsl-title">מוכרים כרטיסים.<br /><span>הקהל מקבל אותם בארנק.</span></h1>
              <p className="sms-lead">דף אירוע עם מפת האולם ומקומות ממוספרים, או כרטיסי עמידה. הקהל בוחר מקום ושומר, אתם מסמנים ״שולם״, וכל כרטיס נכנס לארנק של הטלפון ונסרק פעם אחת בכניסה.</p>
              <div className="sms-acts">
                <a href="#contact" className="sms-btn" onClick={toForm}>השאירו פרטים ונחזור אליכם<Icon name="arrowLeft" size={20} stroke={2.4} /></a>
                <a href="#how" className="sms-minor">איך זה עובד?</a>
              </div>
              <ul className="sms-points">
                <li><Icon name="check" size={16} stroke={3} />מפת אולם ומקומות ממוספרים</li>
                <li><Icon name="check" size={16} stroke={3} />Apple Wallet ו־Google Wallet</li>
                <li><Icon name="check" size={16} stroke={3} />סריקה בכניסה, פעם אחת</li>
                <li><Icon name="check" size={16} stroke={3} />בלי עמלה על כרטיס</li>
              </ul>
            </div>
            <div className="sms-visual wsl-visual" role="img" aria-label="המחשה: כרטיס לערב סטנדאפ בארנק של הטלפון">
              <div className="sms-float sms-float-a" aria-hidden="true"><Icon name="check" size={18} /><b>ההזמנה שולמה</b><small>הכרטיס בתוקף</small></div>
              <div className="sms-float sms-float-b" aria-hidden="true"><Icon name="qr" size={18} /><b>נכנס · כרטיס 1042</b><small>סריקה בכניסה</small></div>
              <div className="sms-phone" aria-hidden="true">
                <span className="sms-notch" />
                <div className="sms-screen">
                  <p className="sms-screen-top">Wallet</p>
                  <div className="wsl-pass">
                    <div className="tvl-pass-top"><b>הפקות הבמה</b><span>יום ה׳ 24.12 · 21:00</span></div>
                    <div className="wsl-pass-next"><span>אירוע</span><b>ערב סטנדאפ</b></div>
                    <div className="tvl-pass-row"><span>אולם<br /><b>שורה C · כיסא 7</b></span><span>מספר כרטיס<br /><b dir="ltr">1042</b></span></div>
                    <div className="tvl-pass-row"><span>שם<br /><b>דנה כהן</b></span><span>פתיחת דלתות<br /><b dir="ltr">20:15</b></span></div>
                  </div>
                  <div className="sms-qr"><Icon name="qr" size={46} /><span>הקוד לכניסה</span></div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="sms-section" aria-labelledby="how-title">
          <div className="sms-wrap">
            <div className="sms-head sms-reveal">
              <span className="sms-eyebrow">פשוט להתחיל</span>
              <h2 id="how-title">שלושה צעדים, והאירוע במכירה.</h2>
            </div>
            <ol className="sms-steps">
              {STEPS.map((s, i) => (
                <li key={s.title} className={`sms-step sms-step-${i + 1} sms-reveal`}>
                  <span className="sms-step-icon" aria-hidden="true"><Icon name={s.icon} size={22} /></span>
                  <span className="sms-step-num" aria-hidden="true">{i + 1}</span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="sms-section sms-help" aria-labelledby="card-title">
          <div className="sms-wrap">
            <div className="sms-head sms-reveal">
              <span className="sms-eyebrow">מה בכרטיס</span>
              <h2 id="card-title">כרטיס אמיתי בארנק, לכל אחד מהקהל.</h2>
              <p>כל כרטיס בהזמנה עומד בפני עצמו: אפשר להעביר אותו לחבר, והוא נסרק פעם אחת.</p>
            </div>
            <ul className="sms-help-grid tvl-grid4">
              {CARD.map((c, i) => (
                <li key={c.title} className={`sms-help-card ${["sms-help-sign", "sms-help-msg", "sms-help-content", "sms-help-sign"][i]} sms-reveal`}>
                  <span className="sms-help-icon" aria-hidden="true"><Icon name={c.icon} size={24} /></span>
                  <h3>{c.title}</h3>
                  <p>{c.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="sms-section" aria-labelledby="rem-title">
          <div className="sms-wrap tvl-split">
            <div className="sms-head sms-reveal">
              <span className="sms-eyebrow">מהשמירה ועד הדלת</span>
              <h2 id="rem-title">כל שלב מגיע לכרטיס.</h2>
              <p>הקונה שומר מקומות ורואה איך משלמים ועד מתי. כשאתם מסמנים ״שולם״, הכרטיס בארנק מתעדכן והקוד לכניסה מופיע.</p>
              <p>לא שילמו בזמן? המקומות חוזרים למכירה לבד. ביטלתם אירוע? כל הקונים מקבלים הודעה בכרטיס.</p>
            </div>
            <ol className="tvl-timeline sms-reveal" aria-label="דוגמה: מהשמירה ועד הכניסה">
              {TIMELINE.map((r) => (
                <li key={r.when}><b>{r.when}</b><p>{r.text}</p></li>
              ))}
              <li className="tvl-group"><b>ייצוא הקהל</b><p>רשימת כל הכרטיסים, המקומות והכניסות, בקובץ שנפתח באקסל.</p></li>
            </ol>
          </div>
        </section>

        <section className="sms-section wsl-price-section" aria-labelledby="price-title">
          <div className="sms-wrap">
            <div className="wsl-price sms-reveal">
              <span className="sms-eyebrow">מחיר</span>
              <h2 id="price-title"><b>100 ₪</b> לחודש</h2>
              <p>בשנה הראשונה, בהתחייבות לשנה. אירועים, מפות אולם, הזמנות, כרטיסים בארנק וסריקה בכניסה. בלי עמלה על כרטיס.</p>
              <a href="#contact" className="sms-btn" onClick={toForm}>רוצים להתחיל? השאירו פרטים</a>
            </div>
          </div>
        </section>

        <section id="contact" className="sms-section sms-contact" aria-labelledby="contact-title">
          <div className="sms-wrap sms-contact-grid">
            <div className="sms-contact-text sms-reveal">
              <span className="sms-eyebrow">נעים להכיר</span>
              <h2 id="contact-title">בואו נראה את זה אצלכם.</h2>
              <p>השאירו שם, שם ההפקה או המקום וטלפון. נחזור אליכם, נבנה איתכם את האירוע הראשון ונענה על כל שאלה.</p>
              <p className="sms-wa">מעדיפים לכתוב? <a href={waHelp} target="_blank" rel="noopener noreferrer"><Icon name="message" size={18} />וואטסאפ <bdi>{WHATSAPP_DISPLAY}</bdi></a></p>
            </div>
            {saved ? (
              <div className="sms-form sms-done" role="status">
                <span className="sms-done-icon" aria-hidden="true"><Icon name="check" size={30} stroke={3} /></span>
                <h3 ref={thanks} tabIndex={-1}>תודה, {saved}! הפרטים התקבלו.</h3>
                <p>נחזור אליכם בהקדם. אפשר גם לכתוב לנו בוואטסאפ.</p>
                <a className="sms-btn-ghost" href={waHelp} target="_blank" rel="noopener noreferrer"><Icon name="message" size={18} />לכתוב לנו בוואטסאפ</a>
              </div>
            ) : (
              <form ref={form} className="sms-form sms-reveal" onSubmit={submit} noValidate>
                <h3>קבלו הדגמה לאירוע שלכם</h3>
                <label className="su-field">שם מלא<input name="contact" required maxLength={80} autoComplete="name" {...aria("contact")} />{err("contact")}</label>
                <label className="su-field">שם ההפקה או המקום<input name="business" required maxLength={80} autoComplete="organization" {...aria("business")} />{err("business")}</label>
                <label className="su-field">טלפון<input name="phone" type="tel" required maxLength={20} autoComplete="tel" inputMode="tel" dir="ltr" placeholder="050-1234567" {...aria("phone")} />{err("phone")}</label>
                <label className="su-field"><span>אימייל <span className="su-opt">(לא חובה)</span></span><input name="email" type="email" maxLength={200} autoComplete="email" inputMode="email" dir="ltr" {...aria("email")} />{err("email")}</label>
                <label className="su-check"><input type="checkbox" name="marketing" /><span>אשמח לקבל מ־Perkly עדכונים והצעות (לא חובה)</span></label>
                <p className="su-opt">נשתמש בפרטים כדי ליצור איתכם קשר בנוגע לפנייה שלכם. <a href="/privacy" target="_blank" rel="noopener">מדיניות הפרטיות</a></p>
                {error && <p className="su-summary" role="alert">{error} <a href={waHelp} target="_blank" rel="noopener noreferrer">לוואטסאפ</a></p>}
                <button className="sms-btn sms-btn-wide" disabled={busy} aria-busy={busy}>{busy ? "שולחים…" : "שליחת פרטים"}</button>
              </form>
            )}
          </div>
        </section>

        <section className="sms-section sms-faq" aria-labelledby="faq-title">
          <div className="sms-wrap sms-faq-wrap">
            <h2 id="faq-title" className="sms-reveal">שאלות נפוצות</h2>
            {FAQ.map((f) => (
              <details key={f.q} className="sms-reveal">
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className="sms-footer">
        <span>Evently · מבית Perkly</span>
        <a href="/">perkly.shop</a>
        <a href="/privacy">מדיניות הפרטיות</a>
        <a href="/terms">תנאי השימוש</a>
      </footer>
    </div>
  );
}
