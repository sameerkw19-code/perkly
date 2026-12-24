"use client";
// The Perkly Travel product page (/travel for visitors): what an agency sends each passenger, the reminders, messages to
// a group, and a short form that saves the agency as a lead (source 'travel'). The same look as the SMS page.
import { useEffect, useRef, useState } from "react";
import "../landing/landing.css";
import "../sms/sms.css";
import { Icon } from "../landing/visuals";
import { WHATSAPP_DISPLAY, waLink } from "../landing/content";
import { normalizePhone } from "../../lib/phone";
import { post } from "../../lib/api";

type Field = "contact" | "business" | "phone" | "email";

// Example trip: made up, to show what a passenger sees. Everything shown exists in Perkly Travel.
const STEPS = [
  { icon: "plus", title: "מזינים נסיעה ונוסעים", text: "יעד, טיסות, תאריכים, מלון ושמות הנוסעים. מצרפים את ה־PDF של הכרטיסייה." },
  { icon: "smartphone", title: "כל נוסע מקבל כרטיס", text: "קישור אישי במייל או בוואטסאפ. מוסיפים לארנק של הטלפון באייפון ובאנדרואיד, בלי אפליקציה." },
  { icon: "calendar", title: "התזכורות יוצאות לבד", text: "שבוע לפני, יום לפני, שלוש שעות לפני הטיסה ולפני החזרה. אתם קובעים מה ומתי." },
];

const REMINDERS = [
  { when: "שבוע לפני", text: "נועה, בעוד שבוע טסים לרומא. כדאי לבדוק שהדרכון בתוקף." },
  { when: "יום לפני", text: "מחר טסים: טיסה LY 385 ב־06:15. כדאי לעשות צ׳ק־אין." },
  { when: "3 שעות לפני", text: "הטיסה בעוד 3 שעות. נסיעה טובה!" },
  { when: "יום לפני החזרה", text: "מחר חוזרים: טיסה LY 386 ב־18:40." },
];

const CARD = [
  { icon: "ticket", title: "הטיסה והתאריכים", text: "משדה לשדה, מספר טיסה, תאריך ושעה, וגם הטיסה חזור." },
  { icon: "store", title: "המלון והפרטים", text: "המלון, הערות לנוסעים והטלפון של הסוכנות בגב הכרטיס." },
  { icon: "book", title: "קובץ הכרטיסייה", text: "קישור פרטי ל־PDF: כרטיסים, העברות, ביטוח. ה־QR בכרטיס פותח אותו." },
  { icon: "lock", title: "על מסך הנעילה", text: "באייפון הכרטיס עולה לבד לקראת הטיסה, ומתעדכן כשאתם משנים שעה או טיסה." },
];

const FAQ = [
  { q: "זה כרטיס העלייה למטוס?", a: "לא. זה כרטיס הנסיעה מהסוכנות: הטיסה, התאריכים, המלון והקבצים במקום אחד. את כרטיס העלייה למטוס מנפיקה חברת התעופה." },
  { q: "הנוסעים צריכים להוריד אפליקציה?", a: "לא. הם מקבלים קישור, ומוסיפים את הכרטיס ל־Apple Wallet באייפון או ל־Google Wallet באנדרואיד. אפשר גם לפתוח אותו בדפדפן." },
  { q: "איך שולחים הודעה לקבוצה?", a: "בוחרים טיסה, תאריך המראה, תאריך חזרה או יעד (או את כולם), כותבים הודעה ושולחים. היא מגיעה לכרטיס כהתראה, ובאימייל אם בוחרים." },
  { q: "מה עם פרטיות?", a: "לא שומרים מספרי דרכון. קובץ הכרטיסייה נמחק 30 יום אחרי סוף הנסיעה, והקישור לכל נוסע אישי." },
  { q: "כמה זה עולה?", a: "100 ₪ לחודש בשנה הראשונה, בהתחייבות לשנה. השאירו פרטים ונחזור אליכם עם כל השאר." },
];

export default function TravelLanding({ signedIn }: { signedIn: boolean }) {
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
    if (!business) next.business = "נא למלא את שם הסוכנות";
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
    const r = await post<{ id: string }>("/api/lead", { source: "travel", requestId: requestId.current, contact, business, phone, email: email || undefined, marketing: f.get("marketing") === "on", lang: "he" });
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setError(r.code === "rate_limited" ? "נשלחו יותר מדי פניות מהחיבור הזה. נסו שוב בעוד שעה, או כתבו לנו בוואטסאפ." : "לא הצלחנו לשמור את הפרטים. בדקו את החיבור ונסו שוב, או כתבו לנו בוואטסאפ. מה שמילאתם נשאר בטופס.");
      return;
    }
    setSaved(contact.split(" ")[0]);
  }

  const err = (k: Field) => (errs[k] ? <span id={`tvl-${k}-err`} className="su-err">{errs[k]}</span> : null);
  const aria = (k: Field) => ({ "aria-invalid": errs[k] ? true : undefined, "aria-describedby": errs[k] ? `tvl-${k}-err` : undefined });
  const waHelp = waLink("היי, אשמח לשמוע על Perkly Travel לסוכנות שלנו.");

  return (
    <div className="lp sms tvl" lang="he" dir="rtl" ref={root}>
      <a href="#main" className="lp-skip">דלגו לתוכן</a>
      <header className="sms-header">
        <div className="sms-wrap sms-header-row">
          {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
          <a href="/travel" className="tvl-logo"><img src="/travel/logo-960.png" alt="Perkly Travel" width={200} height={29} /></a>
          <nav className="tvl-nav" aria-label="Perkly Travel">
            <a href={signedIn ? "/travel" : "/travel/login"} className="tvl-login">כניסה לסוכנויות</a>
            <a href="#contact" className="sms-headlink" onClick={toForm}>השאירו פרטים</a>
          </nav>
        </div>
      </header>

      <main id="main">
        <section className="sms-hero" aria-labelledby="tvl-title">
          <div className="sms-wrap sms-hero-grid">
            <div className="sms-hero-text">
              <span className="sms-pill">לסוכנויות נסיעות</span>
              <h1 id="tvl-title">כל נוסע מקבל<br /><span>כרטיס נסיעה בארנק.</span></h1>
              <p className="sms-lead">מכרתם טיסה או חבילה? כל נוסע מקבל כרטיס לארנק של הטלפון: הטיסה, התאריכים, המלון והקובץ של הכרטיסייה. התזכורות יוצאות לבד, ואתם שולחים הודעה לכל טיסה בלחיצה.</p>
              <div className="sms-acts">
                <a href="#contact" className="sms-btn" onClick={toForm}>השאירו פרטים ונחזור אליכם<Icon name="arrowLeft" size={20} stroke={2.4} /></a>
                <a href="#how" className="sms-minor">איך זה עובד?</a>
              </div>
              <ul className="sms-points">
                <li><Icon name="check" size={16} stroke={3} />Apple Wallet ו־Google Wallet</li>
                <li><Icon name="check" size={16} stroke={3} />כרטיס לכל נוסע במשפחה</li>
                <li><Icon name="check" size={16} stroke={3} />תזכורות מתוזמנות</li>
                <li><Icon name="check" size={16} stroke={3} />הודעות לפי טיסה, תאריך או יעד</li>
              </ul>
            </div>
            <div className="sms-visual tvl-visual" role="img" aria-label="המחשה: כרטיס נסיעה לרומא בארנק של הטלפון">
              <div className="sms-float sms-float-a" aria-hidden="true"><Icon name="calendar" size={18} /><b>מחר טסים לרומא</b><small>טיסה LY 385 ב־06:15</small></div>
              <div className="sms-float sms-float-b" aria-hidden="true"><Icon name="book" size={18} /><b>קובץ הכרטיסייה</b><small>PDF בלחיצה מהכרטיס</small></div>
              <div className="sms-phone" aria-hidden="true">
                <span className="sms-notch" />
                <div className="sms-screen">
                  <p className="sms-screen-top">Wallet</p>
                  <div className="tvl-pass">
                    <div className="tvl-pass-top"><b>סוכנות שמש</b><span>טיסה הלוך<br /><b dir="ltr">20.12 · 06:15</b></span></div>
                    <div className="tvl-pass-route" dir="ltr"><b>TLV</b><i>✈</i><b>FCO</b></div>
                    <div className="tvl-pass-row"><span>נוסעת<br /><b>נועה לוי</b></span><span>טיסה<br /><b dir="ltr">LY 385</b></span></div>
                    <div className="tvl-pass-row"><span>חזור<br /><b dir="ltr">27.12 · 18:40</b></span><span>מלון<br /><b>Roma Centro</b></span></div>
                  </div>
                  <div className="sms-qr"><Icon name="qr" size={46} /><span>כרטיסייה ופרטים</span></div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="sms-section" aria-labelledby="how-title">
          <div className="sms-wrap">
            <div className="sms-head sms-reveal">
              <span className="sms-eyebrow">פשוט להתחיל</span>
              <h2 id="how-title">שלושה צעדים, והנוסעים מסודרים.</h2>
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
              <h2 id="card-title">כל הנסיעה, בכרטיס אחד בטלפון.</h2>
              <p>כרטיס בסגנון כרטיס טיסה, לכל נוסע עם השם שלו. בלי לחפש מיילים ובלי לשאול את הסוכנות שוב.</p>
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
              <h2 id="rem-title">מגדירים פעם אחת. יוצא לכל נסיעה.</h2>
              <p>התזכורות מגיעות לכרטיס כהתראה בטלפון, ובאימייל אם תרצו. קובעים את הנוסח ואת הזמן: ימים לפני ההמראה או החזרה, או שעות לפני הטיסה.</p>
              <p>ויש עדכון לכמה נוסעים? בוחרים טיסה, תאריך המראה, תאריך חזרה או יעד, ושולחים הודעה רק להם.</p>
            </div>
            <ol className="tvl-timeline sms-reveal" aria-label="דוגמה לתזכורות">
              {REMINDERS.map((r) => (
                <li key={r.when}><b>{r.when}</b><p>{r.text}</p></li>
              ))}
              <li className="tvl-group"><b>הודעה לטיסה LY 385</b><p>הטיסה מחר יוצאת מטרמינל 3. נתראה בשדה!</p></li>
            </ol>
          </div>
        </section>

        <section id="contact" className="sms-section sms-contact" aria-labelledby="contact-title">
          <div className="sms-wrap sms-contact-grid">
            <div className="sms-contact-text sms-reveal">
              <span className="sms-eyebrow">נעים להכיר</span>
              <h2 id="contact-title">בואו נראה את זה אצלכם.</h2>
              <p>השאירו שם, סוכנות וטלפון. נחזור אליכם, נבנה איתכם את הנסיעה הראשונה ונענה על כל שאלה.</p>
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
                <h3>קבלו הדגמה לסוכנות</h3>
                <label className="su-field">שם מלא<input name="contact" required maxLength={80} autoComplete="name" {...aria("contact")} />{err("contact")}</label>
                <label className="su-field">שם הסוכנות<input name="business" required maxLength={80} autoComplete="organization" {...aria("business")} />{err("business")}</label>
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
        <span>Perkly Travel · מבית Perkly</span>
        <a href="/">perkly.shop</a>
        <a href="/privacy">מדיניות הפרטיות</a>
        <a href="/terms">תנאי השימוש</a>
      </footer>
    </div>
  );
}
