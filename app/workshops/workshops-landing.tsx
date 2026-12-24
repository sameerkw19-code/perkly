"use client";
// The Perkly Workshops product page (/workshops for visitors): what a participant's card shows, attendance, payments,
// reminders and messages to a group, the price, and a short form that saves the business as a lead (source 'workshops').
// The same look as the SMS and Travel pages.
import { useEffect, useRef, useState } from "react";
import "../landing/landing.css";
import "../sms/sms.css";
import { Icon } from "../landing/visuals";
import { WHATSAPP_DISPLAY, waLink } from "../landing/content";
import { normalizePhone } from "../../lib/phone";
import { post } from "../../lib/api";

type Field = "contact" | "business" | "phone" | "email";

// The example group is made up, to show what a participant sees. Everything shown exists in Perkly Workshops.
const STEPS = [
  { icon: "plus", title: "בונים קבוצה", text: "שם, ימים קבועים ושעה, תאריך התחלה וסיום או מספר מפגשים. המפגשים נכנסים ללוח לבד." },
  { icon: "users", title: "רושמים משתתפים", text: "שם, הורה, טלפון ואימייל. כל משתתף מקבל כרטיס לארנק של הטלפון, בלי אפליקציה." },
  { icon: "check", title: "מסמנים נוכחות", text: "ברשימה לכל מפגש, או בסריקה של הכרטיס בכניסה. ההורה רואה בכרטיס כמה מפגשים היו וכמה נשארו." },
];

const CARD = [
  { icon: "calendar", title: "המפגש הבא", text: "יום, תאריך ושעה. באייפון הכרטיס עולה למסך הנעילה לקראת המפגש." },
  { icon: "check", title: "נוכחות", text: "כמה מפגשים היו, בכמה המשתתף נכח, וכמה מפגשים נשארו בקורס." },
  { icon: "percent", title: "התשלום הבא", text: "תאריך התשלום בכרטיס, ותזכורת להורה יום לפני. אחרי תשלום, לחיצה אחת מזיזה אותו בחודש." },
  { icon: "message", title: "הודעות לקבוצה", text: "מפגש בוטל? חדר אחר? הודעה לכל הקבוצה מגיעה לכרטיס כהתראה, ובאימייל אם רוצים." },
];

const TIMELINE = [
  { when: "יום לפני, 18:00", text: "נועם, תזכורת: מחר ג׳ודו לילדים ב־17:00." },
  { when: "שעתיים לפני", text: "ג׳ודו לילדים מתחיל בעוד שעתיים, ב־17:00." },
  { when: "יום לפני התשלום", text: "תזכורת: מחר (1.1) מועד התשלום הבא." },
];

const FAQ = [
  { q: "ההורים צריכים להוריד אפליקציה?", a: "לא. הם מקבלים קישור בוואטסאפ או במייל, ומוסיפים את הכרטיס ל־Apple Wallet באייפון או ל־Google Wallet באנדרואיד. אפשר גם לפתוח אותו בדפדפן." },
  { q: "מי רושם את המשתתפים?", a: "אתם. בונים קבוצה ומוסיפים משתתפים, וכל אחד מקבל כרטיס משלו. אחים יכולים להיות עם אותו טלפון של הורה." },
  { q: "איך מסמנים נוכחות?", a: "פותחים את המפגש של היום ומסמנים נוכח או לא הגיע לכל משתתף, או ״כולם נוכחים״ בלחיצה. אפשר גם לסרוק את הכרטיס בכניסה." },
  { q: "גובים דרך Perkly?", a: "לא. אתם גובים כמו היום. Perkly מראה בכרטיס את תאריך התשלום הבא ומזכירה להורה יום לפני." },
  { q: "מפגש בוטל או זז, מה עושים?", a: "מבטלים אותו בלוח, וכל הקבוצה מקבלת הודעה בכרטיס. אפשר גם להוסיף מפגש נוסף בתאריך אחר." },
];

export default function WorkshopsLanding({ signedIn }: { signedIn: boolean }) {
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
    if (!business) next.business = "נא למלא את שם החוג או הסטודיו";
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
    const r = await post<{ id: string }>("/api/lead", { source: "workshops", requestId: requestId.current, contact, business, phone, email: email || undefined, marketing: f.get("marketing") === "on", lang: "he" });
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
  const waHelp = waLink("היי, אשמח לשמוע על Perkly Workshops לחוגים שלנו.");

  return (
    <div className="lp sms tvl wsl" lang="he" dir="rtl" ref={root}>
      <a href="#main" className="lp-skip">דלגו לתוכן</a>
      <header className="sms-header">
        <div className="sms-wrap sms-header-row">
          {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
          <a href="/workshops" className="tvl-logo wsl-logo"><img src="/workshops/logo-960.png" alt="Perkly Workshops" width={132} height={40} /></a>
          <nav className="tvl-nav" aria-label="Perkly Workshops">
            <a href={signedIn ? "/workshops" : "/workshops/login"} className="tvl-login">כניסה לעסקים</a>
            <a href="#contact" className="sms-headlink" onClick={toForm}>השאירו פרטים</a>
          </nav>
        </div>
      </header>

      <main id="main">
        <section className="sms-hero" aria-labelledby="wsl-title">
          <div className="sms-wrap sms-hero-grid">
            <div className="sms-hero-text">
              <span className="sms-pill">לחוגים, סדנאות וצהרונים</span>
              <h1 id="wsl-title">כל משתתף מקבל<br /><span>כרטיס חוג בארנק.</span></h1>
              <p className="sms-lead">המפגש הבא, נוכחות, כמה מפגשים נשארו ומתי התשלום הבא, בכרטיס בטלפון של ההורה. התזכורות יוצאות לבד, ואתם שולחים הודעה לקבוצה בלחיצה.</p>
              <div className="sms-acts">
                <a href="#contact" className="sms-btn" onClick={toForm}>השאירו פרטים ונחזור אליכם<Icon name="arrowLeft" size={20} stroke={2.4} /></a>
                <a href="#how" className="sms-minor">איך זה עובד?</a>
              </div>
              <ul className="sms-points">
                <li><Icon name="check" size={16} stroke={3} />Apple Wallet ו־Google Wallet</li>
                <li><Icon name="check" size={16} stroke={3} />נוכחות בכל מפגש</li>
                <li><Icon name="check" size={16} stroke={3} />תזכורת לפני מפגש ולפני תשלום</li>
                <li><Icon name="check" size={16} stroke={3} />הודעות לקבוצה</li>
              </ul>
            </div>
            <div className="sms-visual wsl-visual" role="img" aria-label="המחשה: כרטיס של חוג ג׳ודו בארנק של הטלפון">
              <div className="sms-float sms-float-a" aria-hidden="true"><Icon name="calendar" size={18} /><b>מחר ג׳ודו ב־17:00</b><small>תזכורת לפני המפגש</small></div>
              <div className="sms-float sms-float-b" aria-hidden="true"><Icon name="percent" size={18} /><b>התשלום הבא 1.1</b><small>תזכורת יום לפני</small></div>
              <div className="sms-phone" aria-hidden="true">
                <span className="sms-notch" />
                <div className="sms-screen">
                  <p className="sms-screen-top">Wallet</p>
                  <div className="wsl-pass">
                    <div className="tvl-pass-top"><b>מועדון ג׳ודו הדר</b><span>ג׳ודו לילדים</span></div>
                    <div className="wsl-pass-next"><span>המפגש הבא</span><b>יום ג׳ 16.12 · 17:00</b></div>
                    <div className="tvl-pass-row"><span>נוכחות<br /><b>8 מתוך 9</b></span><span>נשארו<br /><b>5 מפגשים</b></span></div>
                    <div className="tvl-pass-row"><span>משתתף<br /><b>נועם</b></span><span>תשלום הבא<br /><b dir="ltr">1.1</b></span></div>
                  </div>
                  <div className="sms-qr"><Icon name="qr" size={46} /><span>סריקה בכניסה</span></div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="sms-section" aria-labelledby="how-title">
          <div className="sms-wrap">
            <div className="sms-head sms-reveal">
              <span className="sms-eyebrow">פשוט להתחיל</span>
              <h2 id="how-title">שלושה צעדים, והקבוצה מסודרת.</h2>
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
              <h2 id="card-title">ההורה יודע הכול, בלי לשאול.</h2>
              <p>כרטיס לכל משתתף עם השם שלו. ההורה רואה בטלפון מתי המפגש הבא, מה הנוכחות ומתי משלמים.</p>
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
              <span className="sms-eyebrow">תזכורות והודעות</span>
              <h2 id="rem-title">מגדירים פעם אחת. יוצא לכל מפגש.</h2>
              <p>התזכורת לפני מפגש מגיעה לכרטיס כהתראה בטלפון, ובאימייל אם תרצו. קובעים את הנוסח ואת הזמן: יום לפני בשעה מסוימת, או כמה שעות לפני.</p>
              <p>מפגש בוטל? מבטלים בלוח, וכל הקבוצה מקבלת הודעה.</p>
            </div>
            <ol className="tvl-timeline sms-reveal" aria-label="דוגמה לתזכורות">
              {TIMELINE.map((r) => (
                <li key={r.when}><b>{r.when}</b><p>{r.text}</p></li>
              ))}
              <li className="tvl-group"><b>הודעה לקבוצת ג׳ודו לילדים</b><p>המפגש של יום ג׳ עובר לאולם הגדול. נתראה!</p></li>
            </ol>
          </div>
        </section>

        <section className="sms-section wsl-price-section" aria-labelledby="price-title">
          <div className="sms-wrap">
            <div className="wsl-price sms-reveal">
              <span className="sms-eyebrow">מחיר</span>
              <h2 id="price-title"><b>100 ₪</b> לחודש</h2>
              <p>בשנה הראשונה, בהתחייבות לשנה. קבוצות, משתתפים, נוכחות, תזכורות והודעות, בלי הגבלה.</p>
              <a href="#contact" className="sms-btn" onClick={toForm}>רוצים להתחיל? השאירו פרטים</a>
            </div>
          </div>
        </section>

        <section id="contact" className="sms-section sms-contact" aria-labelledby="contact-title">
          <div className="sms-wrap sms-contact-grid">
            <div className="sms-contact-text sms-reveal">
              <span className="sms-eyebrow">נעים להכיר</span>
              <h2 id="contact-title">בואו נראה את זה אצלכם.</h2>
              <p>השאירו שם, שם החוג או הסטודיו וטלפון. נחזור אליכם, נבנה איתכם את הקבוצה הראשונה ונענה על כל שאלה.</p>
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
                <h3>קבלו הדגמה לחוג שלכם</h3>
                <label className="su-field">שם מלא<input name="contact" required maxLength={80} autoComplete="name" {...aria("contact")} />{err("contact")}</label>
                <label className="su-field">שם החוג או הסטודיו<input name="business" required maxLength={80} autoComplete="organization" {...aria("business")} />{err("business")}</label>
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
        <span>Perkly Workshops · מבית Perkly</span>
        <a href="/">perkly.shop</a>
        <a href="/privacy">מדיניות הפרטיות</a>
        <a href="/terms">תנאי השימוש</a>
      </footer>
    </div>
  );
}
