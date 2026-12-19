"use client";
// The Perkly Clinic and Perkly Vet product pages (/clinic and /vet for visitors): what a client's card shows, the
// reminders, online booking, the review request after a visit (and, at a vet, the pet file and the reminders after a
// missed date), the price, and a short form that saves the business as a lead (source 'clinic' or 'vet').
// The same look as the Workshops, Travel and SMS pages. Everything described here exists in Perkly.
import { useEffect, useRef, useState } from "react";
import "../landing/landing.css";
import "../sms/sms.css";
import { Icon } from "../landing/visuals";
import { WHATSAPP_DISPLAY, waLink } from "../landing/content";
import { normalizePhone } from "../../lib/phone";
import { post } from "../../lib/api";

type Field = "contact" | "business" | "phone" | "email";
type Suite = "clinic" | "vet";
type Item = { icon: string; title: string; text: string };

type Copy = {
  name: string; pill: string; title: [string, string]; lead: string; points: string[];
  visualLabel: string; floats: [{ icon: string; b: string; small: string }, { icon: string; b: string; small: string }];
  pass: { business: string; sub: string; label: string; when: string; rows: [[string, string], [string, string]][] };
  stepsTitle: string; steps: Item[];
  cardEyebrow: string; cardTitle: string; cardText: string; card: Item[];
  remTitle: string; remText: string[]; timeline: { when: string; text: string }[];
  formTitle: string; businessLabel: string; businessMissing: string; contactText: string; wa: string;
  priceText: string; faq: { q: string; a: string }[];
};

// The example clinics and clients are made up, to show what a client sees.
const COPY: Record<Suite, Copy> = {
  clinic: {
    name: "Perkly Clinic",
    pill: "לקליניקות, מרפאות ומטפלים",
    title: ["כל מטופל מקבל", "כרטיס תור בארנק."],
    lead: "התור הבא בכרטיס בטלפון של המטופל, התזכורות יוצאות לבד, מטופלים קובעים תור אונליין מסביב לשעון, וכמה שעות אחרי הביקור מגיעה בקשה לכתוב ביקורת. בלי אפליקציה, ובלי מידע רפואי על הכרטיס.",
    points: ["Apple Wallet ו־Google Wallet", "זימון תורים אונליין", "תזכורת יום לפני, בבוקר ושעה לפני", "בקשת ביקורת אחרי ביקור"],
    visualLabel: "המחשה: כרטיס תור של קליניקה בארנק של הטלפון",
    floats: [{ icon: "calendar", b: "מחר ב־10:30", small: "תזכורת לפני התור" }, { icon: "star", b: "איך היה הביקור?", small: "בקשת ביקורת" }],
    pass: { business: "קליניקת אור", sub: "פיזיותרפיה", label: "התור הבא", when: "יום ג׳ 16.12 · 10:30", rows: [[["מטופל", "נועה"], ["עם", "דנה"]]] },
    stepsTitle: "שלושה צעדים, והיומן מתמלא.",
    steps: [
      { icon: "plus", title: "מגדירים טיפולים ושעות", text: "הטיפולים עם משך ומחיר אם רוצים, המטפלים, שעות הפעילות וחגים. כל מטפל עם יומן משלו." },
      { icon: "users", title: "מטופלים קובעים תור", text: "בדף זימון התורים שלכם, או אתם קובעים בעמדה. כל מטופל מקבל כרטיס לארנק של הטלפון." },
      { icon: "check", title: "הכרטיס עושה את השאר", text: "תזכורות לפני התור, הזזה וביטול לפי הכללים שקבעתם, ובקשת ביקורת אחרי הביקור." },
    ],
    cardEyebrow: "מה בכרטיס",
    cardTitle: "המטופל יודע מתי, בלי להתקשר לשאול.",
    cardText: "כרטיס לכל מטופל עם השם שלו. על הכרטיס ובתזכורות מופיעים מועד התור ושם הקליניקה בלבד, לא שם הטיפול.",
    card: [
      { icon: "calendar", title: "התור הבא", text: "יום, תאריך ושעה. באייפון הכרטיס עולה למסך הנעילה לקראת התור." },
      { icon: "repeat", title: "תזכורות", text: "יום לפני, בבוקר של התור ושעה לפני, כהתראה בטלפון. מפחית אי־הגעה." },
      { icon: "smartphone", title: "קביעה והזזה אונליין", text: "דף זימון תורים עם הטיפולים, המטפלים והשעות הפנויות. אישור אוטומטי או ידני, וכללים להזזה ולביטול." },
      { icon: "star", title: "בקשת ביקורת", text: "כמה שעות אחרי הביקור, עם הקישור שלכם לביקורת ב־Google. רק למי שאישר לקבל עדכונים." },
    ],
    remTitle: "מגדירים פעם אחת. יוצא לכל תור.",
    remText: ["התזכורות לפני התור מגיעות לכרטיס כהתראה בטלפון. אחרי הביקור, בקשת ביקורת עם הקישור שלכם, לכל מטופל לכל היותר פעם ב־120 יום."],
    timeline: [
      { when: "יום לפני", text: "🗓️ תזכורת: מחר יש לך תור בקליניקת אור, בשעה 10:30" },
      { when: "בבוקר של התור", text: "☀️ בוקר טוב! היום יש לך תור בקליניקת אור, בשעה 10:30" },
      { when: "שעה לפני", text: "⏰ בעוד שעה התור שלך בקליניקת אור (10:30). נתראה!" },
      { when: "3 שעות אחרי", text: "תודה שביקרתם בקליניקת אור! נשמח לשמוע איך היה: (הקישור שלכם)" },
    ],
    formTitle: "קבלו הדגמה לקליניקה שלכם",
    businessLabel: "שם הקליניקה",
    businessMissing: "נא למלא את שם הקליניקה",
    contactText: "השאירו שם, שם הקליניקה וטלפון. נחזור אליכם, נגדיר איתכם את הטיפולים והיומן ונענה על כל שאלה.",
    wa: "היי, אשמח לשמוע על Perkly Clinic לקליניקה שלנו.",
    priceText: "בשנה הראשונה, בהתחייבות לשנה. מטופלים, תורים, תזכורות וזימון אונליין, בלי הגבלה.",
    faq: [
      { q: "המטופלים צריכים להוריד אפליקציה?", a: "לא. הם מקבלים קישור, ומוסיפים את הכרטיס ל־Apple Wallet באייפון או ל־Google Wallet באנדרואיד. אפשר גם לפתוח אותו בדפדפן." },
      { q: "מה מופיע על הכרטיס?", a: "שם הקליניקה, שם המטופל, מועד התור הבא וקוד לסריקה. שם הטיפול ומידע רפואי לא מופיעים, לא בכרטיס ולא בתזכורות." },
      { q: "זה מחליף את התוכנה הרפואית שלנו?", a: "לא. ב־Perkly Clinic אין תיק רפואי. היא עובדת לצד התוכנה שלכם ומטפלת בקשר עם המטופל: תורים, תזכורות וביקורות." },
      { q: "איך מטופלים קובעים תור?", a: "בדף זימון התורים שלכם, עם הטיפולים, המטפלים והשעות הפנויות. אפשר לאשר כל הזמנה ידנית או לתת לה להיקבע לבד, ולקבוע עד מתי מותר להזיז ולבטל." },
      { q: "גובים דרך Perkly?", a: "לא. אתם גובים כמו היום. אפשר להציג מחיר לכל טיפול בדף הזימון." },
      { q: "למי נשלחת בקשת הביקורת?", a: "רק למטופלים שאישרו לקבל עדכונים, כמה שעות אחרי ביקור, ולכל מטופל לכל היותר פעם ב־120 יום. את הקישור ואת הזמן קובעים אתם, ואפשר לכבות." },
    ],
  },
  vet: {
    name: "Perkly Vet",
    pill: "למרפאות וטרינריות",
    title: ["החיסון הבא של כל חיה,", "בכרטיס בארנק."],
    lead: "תיק לכל חיה עם חיסונים, טיפולים תקופתיים ומשקל. התזכורות יוצאות לבד חודש, שבוע ויום לפני המועד, ואם המועד עבר, גם שבוע ושלושה שבועות אחריו. זימון תורים אונליין ובקשת ביקורת אחרי ביקור.",
    points: ["Apple Wallet ו־Google Wallet", "תיק חיה ותעודת חיסונים", "תזכורות לפני המועד ואחריו", "זימון תורים אונליין"],
    visualLabel: "המחשה: כרטיס של מרפאה וטרינרית בארנק של הטלפון",
    floats: [{ icon: "calendar", b: "בעוד שבוע: תילוע לרקס", small: "תזכורת לפני המועד" }, { icon: "book", b: "פנקס החיות", small: "חיסונים בקישור" }],
    pass: { business: "מרפאת החיות השרון", sub: "וטרינריה", label: "הטיפול הבא", when: "יום ג׳ 16.12 · 17:30", rows: [[["חיה", "רקס"], ["מה", "חיסון"]]] },
    stepsTitle: "שלושה צעדים, והתזכורות יוצאות לבד.",
    steps: [
      { icon: "plus", title: "פותחים תיק לחיה", text: "סוג, גזע, תאריך לידה, צבע, שבב ומשקל. עד 20 חיות ללקוח, הכול בכרטיס אחד." },
      { icon: "check", title: "רושמים חיסון או טיפול", text: "תאריך, מספר אצווה ובאיזו תדירות. המועד הבא מחושב לבד ונכנס לכרטיס." },
      { icon: "repeat", title: "התזכורות יוצאות לבד", text: "חודש, שבוע ויום לפני המועד. ואם המועד עבר בלי שהגיעו, שבוע ושלושה שבועות אחריו." },
    ],
    cardEyebrow: "מה בכרטיס",
    cardTitle: "הבעלים יודעים מה הבא, בלי לחפש בפנקס.",
    cardText: "כרטיס אחד לכל לקוח עם כל החיות שלו. בכרטיס התור הבא או החיסון הבא, וקישור לפנקס החיות.",
    card: [
      { icon: "calendar", title: "הטיפול הבא", text: "התור הבא עם שם החיה ומה הוא, או החיסון או הטיפול הבא שמגיע." },
      { icon: "book", title: "פנקס החיות", text: "החיסונים, הטיפולים והמשקל של כל חיה, וההיסטוריה הרפואית שבחרתם לשתף." },
      { icon: "printer", title: "תעודת חיסונים", text: "תעודה להדפסה עם תאריכים, מספרי אצווה, תוקף ושם הרופא." },
      { icon: "users", title: "כמה רופאים", text: "יומן לכל רופא, רופא קבוע לכל חיה, וזימון תורים אונליין לפי סוג הביקור." },
    ],
    remTitle: "רושמים פעם אחת. מזכירים כל שנה.",
    remText: ["כל חיסון וטיפול נרשם עם התדירות שלו, והמועד הבא מחושב לבד. התזכורות מגיעות לכרטיס כהתראה בטלפון.", "חיסון שלא ניתן במועד? שבוע ושלושה שבועות אחריו יוצאת תזכורת, אלא אם כבר נקבע לחיה תור."],
    timeline: [
      { when: "חודש לפני", text: "🐾 בעוד חודש (3.2): חיסון כלבת לרקס במרפאת החיות השרון" },
      { when: "שבוע לפני", text: "🐾 בעוד שבוע (3.2): חיסון כלבת לרקס במרפאת החיות השרון" },
      { when: "יום לפני", text: "🐾 מחר (3.2): חיסון כלבת לרקס במרפאת החיות השרון. נתראה!" },
      { when: "שבוע אחרי, אם לא הגיעו", text: "🐾 חיסון כלבת לרקס: המועד עבר (3.2). אפשר לקבוע תור במרפאת החיות השרון" },
    ],
    formTitle: "קבלו הדגמה למרפאה שלכם",
    businessLabel: "שם המרפאה",
    businessMissing: "נא למלא את שם המרפאה",
    contactText: "השאירו שם, שם המרפאה וטלפון. נחזור אליכם, נגדיר איתכם את החיסונים, הטיפולים והיומן ונענה על כל שאלה.",
    wa: "היי, אשמח לשמוע על Perkly Vet למרפאה שלנו.",
    priceText: "בשנה הראשונה, בהתחייבות לשנה. לקוחות, חיות, תזכורות וזימון אונליין, בלי הגבלה.",
    faq: [
      { q: "הלקוחות צריכים להוריד אפליקציה?", a: "לא. הם מקבלים קישור, ומוסיפים את הכרטיס ל־Apple Wallet באייפון או ל־Google Wallet באנדרואיד. אפשר גם לפתוח אותו בדפדפן." },
      { q: "כל כמה זמן יוצאת תזכורת לחיסון כלבת?", a: "לפי מה שרשמתם. לכל חיסון וטיפול קובעים כל כמה חודשים הוא חוזר, והמועד הבא מחושב מהתאריך שבו ניתן. את המרווח קובעת המרפאה." },
      { q: "ומה אם הלקוח לא הגיע?", a: "שבוע אחרי המועד ושלושה שבועות אחריו יוצאת תזכורת, אלא אם כבר נקבע לחיה תור. ברשימת החיסונים והטיפולים הקרובים רואים גם את מי שהמועד שלו עבר, כדי להתקשר." },
      { q: "הבעלים רואים את ההיסטוריה הרפואית?", a: "רק מה שבחרתם לשתף. לכל רשומה בהיסטוריה יש סימון אם היא מופיעה בפנקס של הבעלים." },
      { q: "זה מחליף את התוכנה של המרפאה?", a: "לא חייבים. אפשר לעבוד עם תיק החיה של Perkly, או להשתמש בו לצד התוכנה הקיימת רק בשביל התזכורות, הכרטיס והתורים." },
      { q: "גובים דרך Perkly?", a: "לא. אתם גובים כמו היום." },
    ],
  },
};

export default function SuiteLanding({ suite, signedIn }: { suite: Suite; signedIn: boolean }) {
  const c = COPY[suite];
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
    if (!business) next.business = c.businessMissing;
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
    const r = await post<{ id: string }>("/api/lead", { source: suite, requestId: requestId.current, contact, business, phone, email: email || undefined, marketing: f.get("marketing") === "on", lang: "he" });
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setError(r.code === "rate_limited" ? "נשלחו יותר מדי פניות מהחיבור הזה. נסו שוב בעוד שעה, או כתבו לנו בוואטסאפ." : "לא הצלחנו לשמור את הפרטים. בדקו את החיבור ונסו שוב, או כתבו לנו בוואטסאפ. מה שמילאתם נשאר בטופס.");
      return;
    }
    setSaved(contact.split(" ")[0]);
  }

  const err = (k: Field) => (errs[k] ? <span id={`cll-${k}-err`} className="su-err">{errs[k]}</span> : null);
  const aria = (k: Field) => ({ "aria-invalid": errs[k] ? true : undefined, "aria-describedby": errs[k] ? `cll-${k}-err` : undefined });
  const waHelp = waLink(c.wa);

  return (
    <div className={`lp sms tvl cll cll-${suite}`} lang="he" dir="rtl" ref={root}>
      <a href="#main" className="lp-skip">דלגו לתוכן</a>
      <header className="sms-header">
        <div className="sms-wrap sms-header-row">
          {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
          <a href={`/${suite}`} className="tvl-logo cll-logo"><img src={`/${suite}/logo-960.png`} alt={c.name} width={115} height={40} /></a>
          <nav className="tvl-nav" aria-label={c.name}>
            <a href={signedIn ? "/" : `/${suite}/login`} className="tvl-login">כניסה לעסקים</a>
            <a href="#contact" className="sms-headlink" onClick={toForm}>השאירו פרטים</a>
          </nav>
        </div>
      </header>

      <main id="main">
        <section className="sms-hero" aria-labelledby="cll-title">
          <div className="sms-wrap sms-hero-grid">
            <div className="sms-hero-text">
              <span className="sms-pill">{c.pill}</span>
              <h1 id="cll-title">{c.title[0]}<br /><span>{c.title[1]}</span></h1>
              <p className="sms-lead">{c.lead}</p>
              <div className="sms-acts">
                <a href="#contact" className="sms-btn" onClick={toForm}>השאירו פרטים ונחזור אליכם<Icon name="arrowLeft" size={20} stroke={2.4} /></a>
                <a href="#how" className="sms-minor">איך זה עובד?</a>
              </div>
              <ul className="sms-points">
                {c.points.map((p) => <li key={p}><Icon name="check" size={16} stroke={3} />{p}</li>)}
              </ul>
            </div>
            <div className="sms-visual cll-visual" role="img" aria-label={c.visualLabel}>
              {c.floats.map((f, i) => (
                <div key={f.b} className={`sms-float ${i ? "sms-float-b" : "sms-float-a"}`} aria-hidden="true"><Icon name={f.icon} size={18} /><b>{f.b}</b><small>{f.small}</small></div>
              ))}
              <div className="sms-phone" aria-hidden="true">
                <span className="sms-notch" />
                <div className="sms-screen">
                  <p className="sms-screen-top">Wallet</p>
                  <div className="cll-pass">
                    <div className="tvl-pass-top"><b>{c.pass.business}</b><span>{c.pass.sub}</span></div>
                    <div className="cll-pass-next"><span>{c.pass.label}</span><b>{c.pass.when}</b></div>
                    {c.pass.rows.map(([a, b]) => (
                      <div key={a[0]} className="tvl-pass-row"><span>{a[0]}<br /><b>{a[1]}</b></span><span>{b[0]}<br /><b>{b[1]}</b></span></div>
                    ))}
                  </div>
                  <div className="sms-qr"><Icon name="qr" size={46} /><span>סריקה בקבלה</span></div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="sms-section" aria-labelledby="how-title">
          <div className="sms-wrap">
            <div className="sms-head sms-reveal">
              <span className="sms-eyebrow">פשוט להתחיל</span>
              <h2 id="how-title">{c.stepsTitle}</h2>
            </div>
            <ol className="sms-steps">
              {c.steps.map((s, i) => (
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
              <span className="sms-eyebrow">{c.cardEyebrow}</span>
              <h2 id="card-title">{c.cardTitle}</h2>
              <p>{c.cardText}</p>
            </div>
            <ul className="sms-help-grid tvl-grid4">
              {c.card.map((x, i) => (
                <li key={x.title} className={`sms-help-card ${["sms-help-sign", "sms-help-msg", "sms-help-content", "sms-help-sign"][i]} sms-reveal`}>
                  <span className="sms-help-icon" aria-hidden="true"><Icon name={x.icon} size={24} /></span>
                  <h3>{x.title}</h3>
                  <p>{x.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="sms-section" aria-labelledby="rem-title">
          <div className="sms-wrap tvl-split">
            <div className="sms-head sms-reveal">
              <span className="sms-eyebrow">תזכורות</span>
              <h2 id="rem-title">{c.remTitle}</h2>
              {c.remText.map((p) => <p key={p}>{p}</p>)}
            </div>
            <ol className="tvl-timeline sms-reveal" aria-label="דוגמה לתזכורות">
              {c.timeline.map((r) => (
                <li key={r.when}><b>{r.when}</b><p>{r.text}</p></li>
              ))}
            </ol>
          </div>
        </section>

        <section className="sms-section wsl-price-section" aria-labelledby="price-title">
          <div className="sms-wrap">
            <div className="wsl-price sms-reveal">
              <span className="sms-eyebrow">מחיר</span>
              <h2 id="price-title"><b>100 ₪</b> לחודש</h2>
              <p>{c.priceText}</p>
              <a href="#contact" className="sms-btn" onClick={toForm}>רוצים להתחיל? השאירו פרטים</a>
            </div>
          </div>
        </section>

        <section id="contact" className="sms-section sms-contact" aria-labelledby="contact-title">
          <div className="sms-wrap sms-contact-grid">
            <div className="sms-contact-text sms-reveal">
              <span className="sms-eyebrow">נעים להכיר</span>
              <h2 id="contact-title">בואו נראה את זה אצלכם.</h2>
              <p>{c.contactText}</p>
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
                <h3>{c.formTitle}</h3>
                <label className="su-field">שם מלא<input name="contact" required maxLength={80} autoComplete="name" {...aria("contact")} />{err("contact")}</label>
                <label className="su-field">{c.businessLabel}<input name="business" required maxLength={80} autoComplete="organization" {...aria("business")} />{err("business")}</label>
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
            {c.faq.map((f) => (
              <details key={f.q} className="sms-reveal">
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className="sms-footer">
        <span>{c.name} · מבית Perkly</span>
        <a href="/">perkly.shop</a>
        <a href="/privacy">מדיניות הפרטיות</a>
        <a href="/terms">תנאי השימוש</a>
      </footer>
    </div>
  );
}
