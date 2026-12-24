"use client";
// The SMS campaign page: Perkly as a customer club with digital cards, six card types to try, and a short form that saves
// a lead on the server before it says thank you. After that, the visitor can continue into sign-up with the same lead.
import { useEffect, useRef, useState } from "react";
import "../landing/landing.css";
import "./sms.css";
import { Logo } from "../landing/landing-client";
import { Icon } from "../landing/visuals";
import { WHATSAPP_DISPLAY, waLink } from "../landing/content";
import { normalizePhone } from "../../lib/phone";
import { withPrices } from "../../lib/pricing";
import { post } from "../../lib/api";

type Key = "club" | "cashback" | "stamps" | "appointments" | "pass" | "library";
type Sample = {
  key: Key; option: string; optionSub: string; icon: string; biz: string; kind: string;
  label: string; value: string; detail: string; foot: string; caption: string; stamps?: number;
};

// Every business, name, number and term here is made up, to show what a customer sees. Each feature shown exists in Perkly.
const SAMPLES: Sample[] = [
  { key: "club", option: "מועדון לקוחות", optionSub: "חברות והנחה קבועה", icon: "crown", biz: "מועדון אורבן", kind: "כרטיס מועדון",
    label: "חבר/ת מועדון", value: "נועה ישראלי", detail: "חברת מועדון מאז 2026", foot: "10% הנחה בכל קנייה",
    caption: "הלקוח מציג את הכרטיס ומקבל הנחה קבועה. את האחוז קובע העסק." },
  { key: "cashback", option: "יתרה מכל קנייה", optionSub: "צבירה לקנייה הבאה", icon: "percent", biz: "השוק הירוק", kind: "כרטיס יתרה",
    label: "היתרה שלך", value: "45 ₪", detail: "3% מכל קנייה חוזרים כיתרה", foot: "משתמשים ביתרה בקנייה הבאה",
    caption: "אחוז מכל קנייה נצבר כיתרה, והלקוח רואה אותה בכרטיס." },
  { key: "stamps", option: "כרטיס חותמות", optionSub: "ביקורים בדרך להטבה", icon: "coffee", biz: "קפה השכונה", kind: "כרטיס חותמות",
    label: "ההתקדמות שלך", value: "7 מתוך 10", detail: "חותמת בכל ביקור", foot: "עוד 3 חותמות לקפה מתנה", stamps: 7,
    caption: "חותמת בכל ביקור, והלקוח רואה כמה נשאר להטבה." },
  { key: "appointments", option: "תורים וטיפולים", optionSub: "התור הבא בכרטיס", icon: "calendar", biz: "סטודיו ביוטי", kind: "כרטיס תורים",
    label: "התור הבא שלך", value: "יום ג׳ · 10:30", detail: "טיפול פנים", foot: "תזכורת יום לפני, בבוקר ושעה לפני",
    caption: "התור הקרוב מופיע בכרטיס, ותזכורת מגיעה לטלפון." },
  { key: "pass", option: "כרטיסיית כניסות", optionSub: "כניסות שנשארו ותוקף", icon: "ticket", biz: "סטודיו מוב", kind: "כרטיסייה",
    label: "נשארו בכרטיסייה", value: "7 כניסות", detail: "מתוך כרטיסייה של 10", foot: "בתוקף עד 31.3",
    caption: "הכרטיס סופר את הכניסות לאחור, עם תזכורת לפני שנגמרות." },
  { key: "library", option: "כרטיס ספרייה", optionSub: "השאלות ותאריכי החזרה", icon: "book", biz: "הספרייה העירונית", kind: "כרטיס קורא",
    label: "ספרים אצלך", value: "2 ספרים", detail: "להחזרה עד 18.12", foot: "תזכורת לפני ההחזרה, והארכה מהכרטיס",
    caption: "הספרים שאצל הקורא ותאריך ההחזרה, עם תזכורות." },
];

// The price and terms as they are in the code today (the same text as on the home page).
const PRICE = withPrices({ line: "המנוי החודשי {$m}, עם 14 ימי ניסיון חינם ובלי דמי הקמה." }, "ILS", "he");

// What Perkly helps with besides the software. Each one exists: the printable QR sign (/poster) and the counter kit;
// reminders, birthday, "we miss you" and special-day messages on the card; Perkly's own design of the card.
const HELP = [
  { key: "sign", icon: "printer", title: "שילוט לקופה", text: "שלט QR להדפסה מוכן מלוח הבקרה, וערכת קופה מאיתנו: 2 פוסטרים עם הלוגו שלכם וסטנד QR לדלפק." },
  { key: "msg", icon: "message", title: "הודעות ללקוחות", text: "תזכורות, ברכה ביום ההולדת, \"מתגעגעים אליך\" והודעות לימים מיוחדים, ישר לכרטיס בטלפון של הלקוח. נעזור לבחור מה לשלוח ומתי." },
  { key: "content", icon: "palette", title: "תוכן ועיצוב", text: "נעזור לנסח את ההטבה, את טקסט ההצטרפות ואת ההודעות, ונעצב את הכרטיס עם הלוגו והצבעים של העסק." },
];

const STEPS = [
  { icon: "palette", title: "בוחרים ומעצבים כרטיס", text: "סוג הכרטיס, השם, ההטבה והצבעים של העסק." },
  { icon: "qr", title: "הלקוחות מצטרפים", text: "סורקים QR בקופה ומקבלים כרטיס אישי לטלפון, בלי אפליקציה." },
  { icon: "users", title: "מנהלים את המועדון", text: "הצוות מעדכן בסריקה, ואתם רואים מי הלקוחות ומי חוזר." },
];

const FAQ = [
  { q: "הלקוחות צריכים להוריד אפליקציה?", a: "לא. הלקוח סורק QR, ממלא שם וטלפון ומקבל כרטיס אישי. אפשר לשמור אותו ב־Apple Wallet או ב־Google Wallet." },
  { q: "זה מתאים לעסק שלי?", a: "יש סוגי כרטיסים לבתי קפה, מספרות, קליניקות, חנויות, סטודיו, מוסכים וספריות. ספרו לנו על העסק ונראה יחד מה מתאים." },
  { q: "במה תעזרו לי מעבר למערכת?", a: "בשילוט לקופה, בהודעות לחברי המועדון ובתוכן: נעזור לנסח את ההטבה וההודעות, ונעצב את הכרטיס עם הלוגו שלכם. בשיחה קצרה נבנה יחד מה מתאים לעסק." },
  { q: "מה צריך בקופה?", a: "טלפון או טאבלט עם דפדפן. העובד סורק את הקוד של הלקוח או מחפש לפי שם." },
  { q: "כמה זה עולה?", a: `${PRICE.line} לפרטים על כל המסלולים והתנאים, השאירו פרטים ונחזור אליכם.` },
];

type Field = "contact" | "business" | "phone" | "email";
const LEAD_KEY = "perkly-start-lead";

function Pass({ s, big }: { s: Sample; big?: boolean }) {
  return (
    <div className={`sms-pass sms-pass-${s.key}${big ? " is-big" : ""}`}>
      <div className="sms-pass-head">
        <span className="sms-pass-logo" aria-hidden="true"><Icon name={s.icon} size={18} /></span>
        <b>{s.biz}</b>
        <span className="sms-pass-kind">{s.kind}</span>
      </div>
      <p className="sms-pass-label">{s.label}</p>
      <p className="sms-pass-value">{s.value}</p>
      {s.stamps !== undefined ? (
        <p className="sms-dots" role="img" aria-label={`${s.stamps} חותמות מתוך 10`}>
          {Array.from({ length: 10 }, (_, i) => <i key={i} className={i < s.stamps! ? "on" : i === 9 ? "gift" : ""}>{i < s.stamps! ? <Icon name="check" size={12} stroke={3} /> : i === 9 ? <Icon name="gift" size={12} /> : null}</i>)}
        </p>
      ) : <p className="sms-pass-detail">{s.detail}</p>}
      <p className="sms-pass-foot">{s.foot}</p>
      <span className="sms-pass-demo">דוגמה להמחשה</span>
    </div>
  );
}

export default function SmsLanding() {
  const [pick, setPick] = useState<Key>("club");
  const current = SAMPLES.find((s) => s.key === pick)!;
  const [errs, setErrs] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<{ id: string; name: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const thanks = useRef<HTMLHeadingElement>(null);
  const sending = useRef(false);
  const requestId = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  // Sections come in softly as they scroll into view (not with "reduce motion", and never hiding content without script).
  useEffect(() => {
    const el = root.current;
    if (!el || !("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.classList.add("sms-motion");
    const items = el.querySelectorAll(".sms-reveal");
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
    }, { threshold: 0.08 });
    items.forEach((i) => io.observe(i));
    return () => io.disconnect();
  }, []);

  useEffect(() => { if (saved) thanks.current?.focus(); }, [saved]);

  /** The main button: to the form, with the first field ready to type in. */
  function toForm(e: React.MouseEvent) {
    e.preventDefault();
    const target = document.getElementById("contact");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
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
    if (!business) next.business = "נא למלא את שם העסק";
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
    const r = await post<{ id: string }>("/api/lead", { source: "sms", requestId: requestId.current, contact, business, phone, email: email || undefined, marketing: f.get("marketing") === "on", lang: "he" });
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      const fields = (r.data as { fields?: Record<string, string> } | undefined)?.fields;
      if (r.code === "bad_details" && fields) {
        setErrs({ contact: fields.contact && "נא למלא שם מלא", business: fields.business && "נא למלא את שם העסק", phone: fields.phone && "מספר הטלפון לא נראה תקין", email: fields.email && "כתובת האימייל לא נראית תקינה" });
        return;
      }
      setError(r.code === "rate_limited" ? "נשלחו יותר מדי פניות מהחיבור הזה. נסו שוב בעוד שעה, או כתבו לנו בוואטסאפ." : "לא הצלחנו לשמור את הפרטים. בדקו את החיבור לאינטרנט ונסו שוב, או כתבו לנו בוואטסאפ. מה שמילאתם נשאר בטופס.");
      return;
    }
    // Saved. Kept in this browser too, so "continue" picks up the same lead in sign-up.
    try { localStorage.setItem(LEAD_KEY, JSON.stringify({ id: r.data.id, name: contact, phone, biz: business, email, tile: null, program: null })); } catch {}
    setSaved({ id: r.data.id, name: contact.split(" ")[0] });
  }

  const err = (k: Field) => (errs[k] ? <span id={`sms-${k}-err`} className="su-err">{errs[k]}</span> : null);
  const aria = (k: Field) => ({ "aria-invalid": errs[k] ? true : undefined, "aria-describedby": errs[k] ? `sms-${k}-err` : undefined });
  const waHelp = waLink("היי, הגעתי מההודעה של Perkly ואשמח לשמוע על כרטיס לעסק שלי.");

  return (
    <div className="lp sms" lang="he" dir="rtl" ref={root}>
      <a href="#main" className="lp-skip">דלגו לתוכן</a>
      <header className="sms-header">
        <div className="sms-wrap sms-header-row">
          <a href="/" className="lp-home-link"><Logo label="Perkly, לדף הבית" /></a>
          <a href="#contact" className="sms-headlink" onClick={toForm}>השאירו פרטים</a>
        </div>
      </header>

      <main id="main">
        <section className="sms-hero" aria-labelledby="sms-title">
          <div className="sms-wrap sms-hero-grid">
            <div className="sms-hero-text">
              <span className="sms-pill">ניהול מועדון לקוחות לעסקים</span>
              <h1 id="sms-title">הקשר עם הלקוחות.<br /><span><span className="sms-nw">חכם יותר,</span> <span className="sms-nw">קרוב יותר.</span></span></h1>
              <p className="sms-lead">Perkly מנהלת את מועדון הלקוחות שלכם: כרטיסים דיגיטליים, הודעות ללקוחות וניהול במקום אחד, בעיצוב של העסק. ואנחנו לצדכם גם בשילוט, בהודעות ובתוכן.</p>
              <div className="sms-acts">
                <a href="#contact" className="sms-btn" onClick={toForm}>השאירו פרטים ונחזור אליכם<Icon name="arrowLeft" size={20} stroke={2.4} /></a>
                <a href="#how" className="sms-minor">איך זה עובד?</a>
              </div>
              <ul className="sms-points">
                <li><Icon name="check" size={16} stroke={3} />הלקוח לא מוריד אפליקציה</li>
                <li><Icon name="check" size={16} stroke={3} />Apple Wallet ו־Google Wallet</li>
                <li><Icon name="check" size={16} stroke={3} />מספיק טלפון או טאבלט בקופה</li>
                <li><Icon name="check" size={16} stroke={3} />עזרה בשילוט, בהודעות ובתוכן</li>
              </ul>
            </div>
            <div className="sms-visual" role="img" aria-label="המחשה: כרטיס מועדון לקוחות בטלפון של לקוחה">
              <div className="sms-float sms-float-a" aria-hidden="true"><Icon name="crown" size={18} /><b>מועדון לקוחות</b><small>הנחה קבועה לחברים</small></div>
              <div className="sms-float sms-float-b" aria-hidden="true"><Icon name="smartphone" size={18} /><b>בארנק של הטלפון</b><small>בלי אפליקציה</small></div>
              <div className="sms-phone" aria-hidden="true">
                <span className="sms-notch" />
                <div className="sms-screen">
                  <small className="sms-screen-top">הארנק · 09:41</small>
                  <Pass s={SAMPLES[0]} />
                  <div className="sms-qr"><Icon name="qr" size={54} /><span>מציגים בקופה</span></div>
                </div>
              </div>
              <span className="sms-tag" aria-hidden="true"><Icon name="palette" size={16} />המותג שלכם. הכרטיס שלכם.</span>
            </div>
          </div>
        </section>

        <section className="sms-section sms-try" aria-labelledby="try-title">
          <div className="sms-wrap">
            <div className="sms-head sms-reveal">
              <span className="sms-eyebrow">נסו בעצמכם</span>
              <h2 id="try-title">מועדון שעובד בדרך שלכם.</h2>
              <p>בחרו סוג כרטיס ותראו מה הלקוח רואה בטלפון. כל הפרטים בדוגמאות להמחשה.</p>
            </div>
            <div className="sms-try-grid sms-reveal">
              <div className="sms-options" role="group" aria-label="בחירת סוג כרטיס להדגמה">
                {SAMPLES.map((s) => (
                  <button key={s.key} type="button" className={`sms-option sms-option-${s.key}`} aria-pressed={pick === s.key} onClick={() => setPick(s.key)}>
                    <span className="sms-option-icon" aria-hidden="true"><Icon name={s.icon} size={20} /></span>
                    <b>{s.option}</b>
                    <small>{s.optionSub}</small>
                  </button>
                ))}
              </div>
              <div className="sms-stage">
                <div key={pick} className="sms-stage-card"><Pass s={current} big /></div>
                <p className="sms-stage-caption" aria-live="polite"><strong>{current.option}:</strong> {current.caption}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="sms-section sms-gallery" aria-labelledby="gallery-title">
          <div className="sms-wrap">
            <div className="sms-head sms-reveal">
              <span className="sms-eyebrow">כרטיס אחד, הרבה אפשרויות</span>
              <h2 id="gallery-title">כך זה יכול להיראות אצלכם.</h2>
            </div>
            <ul className="sms-gallery-grid">
              {SAMPLES.map((s) => (
                <li key={s.key} className="sms-reveal">
                  <Pass s={s} />
                  <p className="sms-caption"><strong>{s.kind}</strong>{s.caption}</p>
                </li>
              ))}
            </ul>
            <p className="sms-note">כל העסקים, השמות, המספרים והתנאים בדוגמאות הם להמחשה בלבד. כרטיס ספרייה מותאם לכל ספרייה בשיחה איתנו.</p>
          </div>
        </section>

        <section id="help" className="sms-section sms-help" aria-labelledby="help-title">
          <div className="sms-wrap">
            <div className="sms-head sms-reveal">
              <span className="sms-eyebrow">לא רק מערכת</span>
              <h2 id="help-title">נעזור לכם גם בשילוט, בהודעות ובתוכן.</h2>
              <p>מועדון לקוחות עובד כשהלקוחות רואים אותו ושומעים ממנו. אנחנו בונים אותו איתכם.</p>
            </div>
            <ul className="sms-help-grid">
              {HELP.map((h) => (
                <li key={h.key} className={`sms-help-card sms-help-${h.key} sms-reveal`}>
                  <span className="sms-help-icon" aria-hidden="true"><Icon name={h.icon} size={24} /></span>
                  <h3>{h.title}</h3>
                  <p>{h.text}</p>
                </li>
              ))}
            </ul>
            <div className="sms-help-cta sms-reveal">
              <a href="#contact" className="sms-btn" onClick={toForm}>השאירו פרטים ונתחיל<Icon name="arrowLeft" size={20} stroke={2.4} /></a>
            </div>
          </div>
        </section>

        <section id="how" className="sms-section sms-how" aria-labelledby="how-title">
          <div className="sms-wrap">
            <div className="sms-head sms-reveal">
              <span className="sms-eyebrow">פשוט להתחיל</span>
              <h2 id="how-title">שלושה צעדים למועדון שלכם.</h2>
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

        <section id="contact" className="sms-section sms-contact" aria-labelledby="contact-title">
          <div className="sms-wrap sms-contact-grid">
            <div className="sms-contact-text sms-reveal">
              <span className="sms-eyebrow">נעים להכיר</span>
              <h2 id="contact-title">בואו נראה איך זה ייראה אצלכם.</h2>
              <p>השאירו שם, עסק וטלפון. נחזור אליכם, נעזור לבחור את הכרטיס המתאים, את השילוט ואת ההודעות, ונענה על כל שאלה.</p>
              <p className="sms-wa">מעדיפים לכתוב? <a href={waHelp} target="_blank" rel="noopener noreferrer"><Icon name="message" size={18} />וואטסאפ <bdi>{WHATSAPP_DISPLAY}</bdi></a></p>
            </div>
            {saved ? (
              <div className="sms-form sms-done" role="status">
                <span className="sms-done-icon" aria-hidden="true"><Icon name="check" size={30} stroke={3} /></span>
                <h3 ref={thanks} tabIndex={-1}>תודה, {saved.name}! הפרטים התקבלו.</h3>
                <p>נחזור אליכם בהקדם. בינתיים אפשר להמשיך ולבחור כרטיס לעסק, או לכתוב לנו בוואטסאפ.</p>
                <a className="sms-btn sms-btn-wide" href="/start">המשך לבחירת כרטיס<Icon name="arrowLeft" size={20} stroke={2.4} /></a>
                <a className="sms-btn-ghost" href={waHelp} target="_blank" rel="noopener noreferrer"><Icon name="message" size={18} />לכתוב לנו בוואטסאפ</a>
              </div>
            ) : (
              <form ref={form} className="sms-form sms-reveal" onSubmit={submit} noValidate>
                <h3>קבלו הדגמה לעסק שלכם</h3>
                <label className="su-field">שם מלא<input name="contact" required maxLength={80} autoComplete="name" {...aria("contact")} />{err("contact")}</label>
                <label className="su-field">שם העסק<input name="business" required maxLength={80} autoComplete="organization" {...aria("business")} />{err("business")}</label>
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
            <div className="sms-support sms-reveal">
              <p><strong>צריכים עזרה?</strong> כתבו לנו בוואטסאפ ונשמח לעזור.</p>
              <a className="sms-btn-ghost" href={waHelp} target="_blank" rel="noopener noreferrer"><Icon name="message" size={18} />וואטסאפ <bdi>{WHATSAPP_DISPLAY}</bdi></a>
            </div>
          </div>
        </section>
      </main>

      <footer className="sms-footer">
        <span>© 2026 Perkly</span>
        <a href="/">לאתר Perkly</a>
        <a href="/privacy">מדיניות הפרטיות</a>
        <a href="/terms">תנאי השימוש</a>
        <a href="/accessibility">נגישות</a>
      </footer>
    </div>
  );
}
