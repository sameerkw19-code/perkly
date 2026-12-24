"use client";
import { useState, useSyncExternalStore } from "react";
import { ilDay } from "../../../../lib/library";
import { post } from "../../../../lib/api";
import { normalizePhone } from "../../../../lib/phone";
import { LAUNCH, PRICES } from "../../../../lib/pricing";
import { LoyaltyCard } from "../../../../components/loyalty-card";
import { formatMoney, pctLabel } from "../../../../lib/cashback";
import { isSimple, sampleFace } from "../../../../lib/programs";
import { useLang } from "../../../../lib/i18n";
import type { Design } from "../../../../lib/design";

/** Sends an Apple Wallet update push to every iPhone that saved this business's card, and shows Apple's answers. */
export function ApplePushTest({ business }: { business: string }) {
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState("");
  return (
    <span>
      <button className="btn soft small" disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await post<{ ready: boolean; devices: number; results: { token: string; status: number; reason?: string }[] }>("/api/admin", { action: "apple_push_test", business });
        setBusy(false);
        if (!r.ok || !r.data) return setOut("הבדיקה נכשלה.");
        const d = r.data;
        if (!d.ready) return setOut(`שליחה ל-Apple עוד לא מחוברת. מכשירים רשומים: ${d.devices}.`);
        if (!d.devices) return setOut("אין עדיין אייפון שנרשם לעדכונים של כרטיס בעסק הזה.");
        const ok = d.results.filter((x) => x.status === 200).length;
        setOut(`נשלחו ${ok} מתוך ${d.results.length}.` + (ok < d.results.length ? ` שגיאה: ${d.results.find((x) => x.status !== 200)?.status} ${d.results.find((x) => x.status !== 200)?.reason ?? ""}` : ""));
      }}>{busy ? "שולח..." : "בדיקת עדכון Apple Wallet"}</button>
      {out && <small className="muted" style={{ marginInlineStart: 8 }} role="status">{out}</small>}
    </span>
  );
}

/** Sends the current stamps to the business's Google Wallet passes now and shows Google's answer. */
export function GoogleSyncTest({ business }: { business: string }) {
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState("");
  return (
    <span>
      <button className="btn soft small" disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await post<{ ready: boolean; saved: number; results: { name: string; stamps: string; result: string; status: number; text: string }[] }>("/api/admin", { action: "google_sync_test", business });
        setBusy(false);
        if (!r.ok || !r.data) return setOut("הבדיקה נכשלה.");
        const d = r.data;
        if (!d.ready) return setOut("Google Wallet לא מחובר בשרת.");
        if (!d.saved) return setOut("אף לקוח בעסק הזה לא שמר עדיין כרטיס ב-Google Wallet.");
        setOut(d.results.map((x) => `${x.name} ${x.stamps}: ${x.result === "updated" ? "עודכן" : x.result === "not_saved" ? "הכרטיס כבר לא שמור ב-Google" : `נכשל (${x.status}) ${x.text}`}`).join(" · "));
      }}>{busy ? "שולח..." : "בדיקת עדכון Google Wallet"}</button>
      {out && <small className="muted" style={{ marginInlineStart: 8, overflowWrap: "anywhere" }} role="status">{out}</small>}
    </span>
  );
}

/** Yearly plan: marks the included counter kit as shipped. */
export function KitSentButton({ business }: { business: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button className="btn soft small" disabled={busy} onClick={async () => {
      if (!confirm("לסמן שערכת הקופה נשלחה?")) return;
      setBusy(true);
      const r = await post("/api/admin", { action: "kit_sent", business });
      setBusy(false);
      if (r.ok) window.location.reload();
      else window.alert("הפעולה נכשלה. נסה שוב.");
    }}>נשלחה</button>
  );
}

/** Whether the business owner may edit their own card design (Perkly designs by default). */
export function OwnerDesignSwitch({ business, on }: { business: string; on: boolean }) {
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState(on);
  return (
    <label className="check">
      <input type="checkbox" checked={value} disabled={busy} onChange={async (e) => {
        const next = e.target.checked;
        setBusy(true);
        const r = await post("/api/admin", { action: "owner_designs", business, on: next });
        setBusy(false);
        if (r.ok) setValue(next);
        else window.alert("הפעולה נכשלה. נסה שוב.");
      }} />
      <span>בעל העסק יכול לערוך את העיצוב בעצמו</span>
    </label>
  );
}

const noSubscribe = () => () => {};

/** Online booking for this business: off by default; off hides the whole booking system (screens, link, wallet button). */
export function BookingSwitch({ business, on, bookingKey }: { business: string; on: boolean; bookingKey: string | null }) {
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState(on);
  const [key, setKey] = useState(bookingKey);
  // The site's address only in the browser (the server renders the path alone, then the browser fills it in).
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const link = key ? `${origin}/book/${key}` : "";
  return (
    <div className="booking-switch">
      <label className="check">
        <input type="checkbox" checked={value} disabled={busy} onChange={async (e) => {
          const next = e.target.checked;
          setBusy(true);
          const r = await post<{ key: string | null }>("/api/admin", { action: "booking_on", business, on: next });
          setBusy(false);
          if (r.ok) { setValue(next); if (r.data?.key) setKey(r.data.key); }
          else window.alert("הפעולה נכשלה. נסה שוב.");
        }} />
        <span>זימון תורים אונליין</span>
      </label>
      <p className="form-hint">{value
        ? "פעיל: בעל העסק והצוות רואים את מסך התורים, ללקוחות יש דף הזמנה, ובכרטיס בארנק יש קישור לקביעת תור."
        : "כבוי: אין זכר למערכת התורים אצל העסק ואצל הלקוחות. תורים והגדרות שכבר נשמרו חוזרים כשמדליקים שוב."}</p>
      {value && link && <p className="form-hint">דף ההזמנה: <a href={link} target="_blank" rel="noreferrer" dir="ltr">{link.replace(/^https?:\/\//, "")}</a></p>}
    </div>
  );
}

/** The vet's pet file for this business: off by default; off hides it from the business and its clients. */
export function VetSwitch({ business, on }: { business: string; on: boolean }) {
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState(on);
  return (
    <div className="booking-switch">
      <label className="check">
        <input type="checkbox" checked={value} disabled={busy} onChange={async (e) => {
          const next = e.target.checked;
          setBusy(true);
          const r = await post("/api/admin", { action: "vet_on", business, on: next });
          setBusy(false);
          if (r.ok) setValue(next);
          else window.alert("הפעולה נכשלה. נסה שוב.");
        }} />
        <span>תיק וטרינרי (חיות, חיסונים וטיפולים)</span>
      </label>
      <p className="form-hint">{value
        ? "פעיל: בעמדה יש תיק לכל חיה, יש מסך חיסונים וטיפולים קרובים, ובכרטיס של הלקוח יש פנקס חיות עם תזכורות."
        : "כבוי: אין זכר לתיק הווטרינרי אצל העסק ואצל הלקוחות. מה שכבר נשמר חוזר כשמדליקים שוב."}</p>
    </div>
  );
}

/** WhatsApp reminders for this business's clients: off by default. Shows whether WhatsApp is connected, and a test send. */
export function WhatsAppSwitch({ business, on, ready }: { business: string; on: boolean; ready: boolean }) {
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState(on);
  const [phone, setPhone] = useState("");
  const [template, setTemplate] = useState("appt");
  const [lang, setLang] = useState("he");
  const [out, setOut] = useState("");
  return (
    <div className="booking-switch">
      <label className="check">
        <input type="checkbox" checked={value} disabled={busy} onChange={async (e) => {
          const next = e.target.checked;
          setBusy(true);
          const r = await post("/api/admin", { action: "wa_on", business, on: next });
          setBusy(false);
          if (r.ok) setValue(next);
          else window.alert("הפעולה נכשלה. נסה שוב.");
        }} />
        <span>תזכורות בוואטסאפ ללקוחות</span>
      </label>
      <p className="form-hint">{value
        ? "פעיל: לפני כל תור נשלחת הודעת וואטסאפ אחת ללקוח, ובתיק וטרינרי גם שבוע ויום לפני חיסון או טיפול. לקוח שמשיב \"הסר\" לא מקבל יותר."
        : "כבוי: לא נשלחות הודעות וואטסאפ ללקוחות של העסק. התזכורות בארנק ממשיכות כרגיל."}</p>
      {!ready && <p className="form-hint" role="status">⚠️ וואטסאפ עדיין לא מחובר לאתר (חסרים WHATSAPP_TOKEN ו־WHATSAPP_PHONE_ID). עד שיחובר לא תצא אף הודעה.</p>}
      {ready && (
        <form className="admin-wa-test" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setOut("");
          const r = await post<{ ready: boolean; sent: boolean; error: string | null }>("/api/admin", { action: "wa_test", business, phone, template, lang });
          setBusy(false);
          if (!r.ok) return setOut(r.code === "rate_limited" ? "יותר מדי בדיקות. נסה בעוד שעה." : r.code === "bad_phone" ? "מספר טלפון לא תקין." : "הבדיקה נכשלה.");
          setOut(r.data.sent ? "נשלחה. בדוק את הוואטסאפ במספר הזה." : `לא נשלחה: ${r.data.error ?? ""}`);
        }}>
          <input value={phone} required inputMode="tel" dir="ltr" placeholder="050-0000000" aria-label="מספר לבדיקה" onChange={(e) => setPhone(e.target.value)} />
          <select value={template} onChange={(e) => setTemplate(e.target.value)} aria-label="תבנית"><option value="appt">תזכורת תור</option><option value="vet">תזכורת וטרינר</option></select>
          <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="שפה"><option value="he">עברית</option><option value="ar">ערבית</option><option value="en">אנגלית</option></select>
          <button className="btn soft small" disabled={busy}>{busy ? "שולח..." : "שליחת בדיקה"}</button>
          {out && <small className="muted" role="status">{out}</small>}
        </form>
      )}
    </div>
  );
}

/** Suspend / unsuspend and free-access controls for one business. Reloads the page after each change. */
type Biz = { id: string; name: string; reward: string; target: number; program?: string; archived: string | null; ownerEmail: string | null; paying: boolean };

type Part = "suspend" | "comp" | "details" | "owner" | "archive" | "reset" | "delete";

/** The admin's actions on a business. `parts` picks which ones this block shows (all by default), so the page can group them. */
export function AdminActions({ business, suspended, compUntil, biz, parts }: { business: string; suspended: boolean; compUntil: string | null; biz: Biz; parts?: Part[] }) {
  const show = (p: Part) => !parts || parts.includes(p);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [days, setDays] = useState(30);
  const compActive = !!compUntil && compUntil > new Date().toISOString();
  const compForever = !!compUntil?.startsWith("9999");

  async function run(action: string, extra: Record<string, unknown> = {}, confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return;
    setBusy(true);
    setError("");
    const r = await post("/api/admin", { action, business, ...extra });
    setBusy(false);
    if (!r.ok) {
      setError(
        r.code === "reason_required" ? "צריך לכתוב סיבה."
        : r.code === "user_not_found" ? "אין משתמש עם המייל הזה. הוא צריך להירשם קודם."
        : r.code === "user_blocked" ? "המשתמש הזה חסום."
        : r.code === "already_owner" ? "הוא כבר הבעלים."
        : r.code === "bad_details" ? "פרטים לא תקינים (מספר חותמות 2–30)."
        : r.code === "confirm_mismatch" ? "השם שהוקלד לא תואם את שם העסק. לא נמחק כלום."
        : r.code === "bad_login" ? "הסיסמה שגויה. לא נמחק כלום."
        : r.code === "rate_limited" ? "יותר מדי ניסיונות. נסה שוב בעוד שעה."
        : r.code === "subscription_live" ? "לעסק יש מנוי פעיל ב־Polar. מבטלים אותו קודם, ורק אז מוחקים."
        : r.code === "not_archived" ? "קודם סוגרים את העסק, ורק אז אפשר למחוק אותו."
        : "הפעולה נכשלה. נסה שוב.",
      );
      return;
    }
    if (r.data?.billing === "not_stopped") {
      window.alert("העסק אורכב, אבל לא הצלחנו לעצור את המנוי ב-Polar. בטל אותו ידנית ב-Polar כדי שהבעלים לא יחויב שוב.");
    }
    window.location.reload();
  }

  return (
    <div className="admin-actions">
      {show("suspend") && <div className="admin-action">
        <h3>השהיית עסק</h3>
        {suspended ? (
          <>
            <p className="muted">העסק מושהה: אין חותמות, לקוחות חדשים או שינויי הגדרות. מימוש הטבות שנצברו עדיין אפשרי, והלקוחות רואים את הכרטיס.</p>
            <button className="btn primary small" disabled={busy} onClick={() => run("unsuspend", {}, "להחזיר את העסק לפעילות?")}>החזרה לפעילות</button>
          </>
        ) : (
          <>
            <p className="muted">חוסם חותמות, הרשמת לקוחות ושינויי הגדרות ועיצוב. מימוש הטבות שנצברו נשאר אפשרי.</p>
            <input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="סיבה (חובה, נשמרת ביומן)" aria-label="סיבת השהיה" />
            <button className="btn soft small danger" disabled={busy || !reason.trim()} onClick={() => run("suspend", { reason }, "להשהות את העסק?")}>השהיה</button>
          </>
        )}
      </div>}

      {show("comp") && <div className="admin-action">
        <h3>גישה חינם</h3>
        <p className="muted">
          {compForever
            ? "פעילה ללא הגבלת זמן, עד שתבטל אותה."
            : compActive
              ? `פעילה עד ${ilDay(compUntil!)}. הארכה מתווספת לתאריך הזה.`
              : "נותן לעסק גישה מלאה בלי מנוי, למספר ימים או ללא הגבלת זמן. רק מנהל יכול לתת אותה."}
        </p>
        <div className="admin-row">
          {!compForever && (
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="מספר ימים">
            {[7, 14, 30, 60, 90, 180, 365].map((d) => <option key={d} value={d}>{d} ימים</option>)}
          </select>
          )}
          {!compForever && <button className="btn primary small" disabled={busy} onClick={() => run("grant_comp", { days })}>{compActive ? "הארכה" : "מתן גישה"}</button>}
          {!compForever && <button className="btn soft small" disabled={busy} onClick={() => run("grant_comp", { forever: true }, "לתת לעסק גישה חינם ללא הגבלת זמן?")}>ללא הגבלת זמן</button>}
          {compActive && <button className="btn soft small" disabled={busy} onClick={() => run("clear_comp", {}, "לבטל את הגישה החינמית?")}>ביטול</button>}
        </div>
      </div>}
      {show("details") && <div className="admin-action">
        <h3>פרטי העסק</h3>
        <form className="admin-edit" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run("update_business", { name: f.get("name"), reward: f.get("reward"), target: Number(f.get("target")) }, "לשמור את השינויים בפרטי העסק?");
        }}>
          <label>שם<input name="name" defaultValue={biz.name} maxLength={80} required /></label>
          <label>הטבה<input name="reward" defaultValue={biz.reward} maxLength={160} required /></label>
          <label>חותמות להטבה<input name="target" type="number" min={2} max={biz.program === "average" ? 50 : 30} defaultValue={biz.target} required /></label>
          <button className="btn soft small" disabled={busy}>שמירה</button>
        </form>
        <small className="form-hint">מספר חותמות חדש חל על כרטיסים חדשים, ועל קיימים מהסבב הבא.</small>
      </div>}

      {show("owner") && <div className="admin-action">
        <h3>העברת בעלות</h3>
        <p className="muted">בעלים נוכחי: <span dir="ltr">{biz.ownerEmail ?? "—"}</span>. הבעלים הקודם יישאר בצוות כעובד.</p>
        <form className="admin-row" onSubmit={(e) => {
          e.preventDefault();
          const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
          if (email) run("transfer_owner", { email }, `להעביר את הבעלות על העסק ל-${email}?`);
        }}>
          <input name="email" type="email" dir="ltr" placeholder="מייל של משתמש קיים" required />
          <button className="btn soft small" disabled={busy}>העברה</button>
        </form>
      </div>}

      {show("archive") && <div className="admin-action">
        <h3>סגירת העסק (ארכוב) וייצוא נתונים</h3>
        <div className="admin-row">
          <a className="btn soft small" href={`/api/admin/export?business=${encodeURIComponent(business)}`}>ייצוא נתונים (JSON)</a>
          {biz.archived ? (
            <button className="btn primary small" disabled={busy} onClick={() => run("restore", {}, "לשחזר את העסק? הבעלים והצוות יראו אותו שוב.")}>שחזור מהארכיון</button>
          ) : (
            <button className="btn soft small danger" disabled={busy} onClick={() => {
              const reason = prompt("סיבת הארכוב (נשמרת ביומן):")?.trim();
              const warn = biz.paying ? "\n\nלעסק יש מנוי פעיל ב-Polar: החידוש שלו ייעצר, והמנוי יסתיים בסוף התקופה ששולמה." : "";
              if (reason && confirm("לארכב את העסק? הבעלים והצוות לא יראו אותו, וההצטרפות תיסגר. הנתונים נשמרים ואפשר לשחזר." + warn)) run("archive", { reason });
            }}>ארכוב עסק</button>
          )}
        </div>
        <small className="form-hint">בייצוא, מספרי הטלפון של הלקוחות מוסתרים חוץ מ-4 הספרות האחרונות. כל ייצוא נרשם ביומן.</small>
      </div>}
      {show("reset") && <div className="admin-action">
        <h3>איפוס נתונים</h3>
        <p className="muted">מוחק לצמיתות את כל הלקוחות, היסטוריית החותמות, ההטבות וההודעות ליום מיוחד. העיצוב, הלוגו, הצוות, המנוי וקישור ההצטרפות נשארים. כרטיסים ששמורים בארנקים יפסיקו להתעדכן. אי אפשר לבטל.</p>
        <form className="admin-edit" autoComplete="off" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const typed = String(f.get("confirm") ?? "").trim();
          if (typed !== biz.name) { setError("השם שהוקלד לא תואם את שם העסק. לא נמחק כלום."); return; }
          run("reset_data", { confirm: typed, password: String(f.get("password") ?? "") }, `למחוק לצמיתות את כל הלקוחות וההיסטוריה של "${biz.name}"?`);
        }}>
          <label>הקלד את שם העסק: <strong>{biz.name}</strong><input name="confirm" required maxLength={80} autoComplete="off" /></label>
          <label>הסיסמה שלך<input name="password" type="password" required maxLength={200} autoComplete="current-password" dir="ltr" /></label>
          <button className="btn soft small danger" disabled={busy}>איפוס נתונים</button>
        </form>
      </div>}
      {show("delete") && <div className="admin-action">
        <h3>מחיקה לצמיתות</h3>
        <p className="muted">מוחק את העסק וכל מה שבו: לקוחות, היסטוריה, עיצוב, תמונות, צוות, סניפים ומפתחות קופה. אי אפשר לבטל. אפשר רק אחרי שהעסק נסגר, ורק כשאין לו מנוי פעיל. היומן של המנהל שומר רשומה.</p>
        <form className="admin-edit" autoComplete="off" onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const typed = String(f.get("confirm") ?? "").trim();
          if (typed !== biz.name) { setError("השם שהוקלד לא תואם את שם העסק. לא נמחק כלום."); return; }
          if (!confirm(`למחוק את "${biz.name}" לצמיתות? אי אפשר לבטל.`)) return;
          setBusy(true); setError("");
          const r = await post("/api/admin", { action: "delete_business", business, confirm: typed, password: String(f.get("password") ?? "") });
          setBusy(false);
          if (r.ok) { window.location.href = "/admin"; return; }
          setError(
            r.code === "bad_login" ? "הסיסמה שגויה. לא נמחק כלום."
            : r.code === "subscription_live" ? "לעסק יש מנוי פעיל ב־Polar. מבטלים אותו קודם, ורק אז מוחקים."
            : r.code === "not_archived" ? "קודם סוגרים את העסק, ורק אז אפשר למחוק אותו."
            : r.code === "rate_limited" ? "יותר מדי ניסיונות. נסה שוב בעוד שעה."
            : "המחיקה נכשלה. לא נמחק כלום.",
          );
        }}>
          <label>הקלד את שם העסק: <strong>{biz.name}</strong><input name="confirm" required maxLength={80} autoComplete="off" /></label>
          <label>הסיסמה שלך<input name="password" type="password" required maxLength={200} autoComplete="current-password" dir="ltr" /></label>
          <button className="btn soft small danger" disabled={busy}>מחיקה לצמיתות</button>
        </form>
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

/** The business's live card, as customers see it (without a QR). */
export function AdminCardPreview({ design, target, program, cashback }: { design: Design; target: number; program?: string; cashback?: { bp: number; min: number; currency: string } }) {
  const { lang, t } = useLang();
  const cur = cashback?.currency === "USD" ? "USD" : "ILS";
  const noStamps = program === "cashback" || program === "appointments" || program === "library" || isSimple(program);
  return (
    <LoyaltyCard design={design} lang={lang} stamps={noStamps ? 0 : Math.min(3, target)} target={target} customerName={t("sampleCustomer")} t={t}
      balance={program === "cashback" && cashback ? { text: formatMoney(2450, cur, lang), pct: pctLabel(cashback.bp), min: cashback.min > 0 ? formatMoney(cashback.min, cur, lang) : undefined } : undefined}
      average={program === "average" ? { soFar: formatMoney(3800, cur, lang) } : undefined}
      appointment={program === "appointments" ? { text: null } : undefined}
      library={program === "library" ? { next: null, count: 0 } : undefined}
      face={isSimple(program) ? sampleFace(program, lang, (m) => formatMoney(m, cur, lang), { club_pct: 10, reward: "" }) : undefined} />
  );
}

/**
 * The message that asks the owner to start paying: the link, the plans on offer, and when the first charge comes
 * (after the free trial, or after the free access an admin gave, whichever is later).
 */
function payMessage({ name, link, shekels, commit, firstCharge, withCode, handover }: {
  name: string; link: string; shekels: boolean; commit: boolean; firstCharge: string; withCode: boolean; handover: boolean;
}): string {
  if (!shekels) {
    return [
      `Hi! Your ${name} card on Perkly is ready 🎉`,
      handover ? "Open your account and start your subscription here:" : "To keep going without a break, start your subscription here:",
      link,
      `The first charge is only on ${ilDay(firstCharge)}, and you can cancel before then.`,
    ].join("\n");
  }
  const P = PRICES.ILS;
  return [
    `שלום! הכרטיס של ${name} ב־Perkly מוכן 🎉`,
    handover ? "בקישור הזה פותחים את החשבון שלכם ומפעילים את המנוי:" : "כדי להמשיך בלי הפסקה, מפעילים את המנוי כאן:",
    link,
    ...(commit ? [`אפשר לבחור: ${P.monthly} ₪ לחודש בלי התחייבות, או ${P.commit} ₪ לחודש בהתחייבות לשנה (בביטול לפני תום השנה החיוב ממשיך עוד חודשיים).`] : []),
    ...(withCode ? [`בדף התשלום מקלידים את קוד ההשקה ${LAUNCH.code} ומשלמים ${LAUNCH.price} ₪ לחודש.`] : []),
    `החיוב הראשון רק ב־${ilDay(firstCharge)}, ואפשר לבטל לפני כן.`,
    ...(handover ? ["הקישור אישי, לשימוש אחד בלבד, ותקף 14 יום."] : []),
  ].join("\n");
}

/** Sending a ready message by WhatsApp (to the number typed, or to a chat the admin picks) or copying it. */
function SendMessage({ message, rtl, defaultPhone = "" }: { message: string; rtl: boolean; defaultPhone?: string }) {
  const [phone, setPhone] = useState(defaultPhone);
  const [copied, setCopied] = useState(false);
  const intl = normalizePhone(phone)?.slice(1) ?? "";
  const bad = phone.trim() !== "" && !intl;
  return (
    <>
      <div className="admin-row">
        <input type="tel" dir="ltr" placeholder="טלפון (לא חובה)" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="טלפון של בעל העסק" aria-invalid={bad} />
        <a className={`btn primary small${bad ? " is-disabled" : ""}`} aria-disabled={bad} target="_blank" rel="noopener noreferrer"
          href={bad ? undefined : `https://wa.me/${intl}?text=${encodeURIComponent(message)}`}>שליחה בוואטסאפ</a>
        <button type="button" className="btn soft small" onClick={async () => {
          try { await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
        }}>{copied ? "הועתק ✓" : "העתקת ההודעה"}</button>
      </div>
      {bad && <small className="form-error" role="alert">מספר הטלפון לא תקין.</small>}
      <details><summary className="muted">תצוגת ההודעה</summary><pre className="payment-preview" dir={rtl ? "rtl" : "ltr"}>{message}</pre></details>
    </>
  );
}

/**
 * When the card is ready: sends the owner a link to their payment page (sign-in, then the subscription step).
 * Opens WhatsApp with a ready message, to the number typed here or to a chat the admin picks.
 */
export function PaymentLink({ name, shekels, commit = false, firstCharge, defaultPhone = "" }: { name: string; shekels: boolean; commit?: boolean; firstCharge: string; defaultPhone?: string }) {
  // The launch code gives the commitment plan's price without the commitment, so it is off by default once that plan is sold.
  const [withCode, setWithCode] = useState(shekels && !commit);
  // The subscription page: plans and checkout, also while the business has free access (the start flow skips payment then).
  const link = "https://perkly.shop/login?next=/billing";
  const message = payMessage({ name, link, shekels, commit, firstCharge, withCode: shekels && withCode, handover: false });
  return (
    <div className="admin-action payment-link">
      <h3>שליחת קישור תשלום</h3>
      <p className="muted">כשהעיצוב מוכן: הודעה לבעל העסק עם קישור לדף התשלום. בלי מספר, וואטסאפ ייתן לבחור למי לשלוח.</p>
      <SendMessage message={message} rtl={shekels} defaultPhone={defaultPhone} />
      {shekels && (
        <label className="admin-check"><input type="checkbox" checked={withCode} onChange={(e) => setWithCode(e.target.checked)} /> לצרף את קוד ההשקה ({LAUNCH.code}, {LAUNCH.price} ₪ לחודש בלי התחייבות)</label>
      )}
    </div>
  );
}

/**
 * A Tranzila subscription from the admin page: charge the saved card now (any amount, with a note for the invoice),
 * and cancel or take back a cancellation. Every charge asks once more in the page before it goes.
 */
export function TzAdmin({ business, name, live, ending, hasCard }: { business: string; name: string; live: boolean; ending: boolean; hasCard: boolean }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const value = Number(amount);
  const valid = value >= 1 && value <= 5000 && note.trim() !== "";
  async function charge() {
    setBusy(true); setMsg(null);
    const r = await post<{ txn: string }>("/api/admin", { action: "tz_charge", business, amount: value, note: note.trim() });
    setBusy(false); setConfirm(false);
    if (r.ok) { setMsg({ ok: true, text: `החיוב עבר (${value} ₪). מספר עסקה ${r.data?.txn ?? ""}.` }); setAmount(""); setNote(""); setTimeout(() => window.location.reload(), 1500); }
    else setMsg({ ok: false, text: `החיוב לא עבר${r.data?.error ? `: ${r.data.error}` : ""}.` });
  }
  async function cancel(undo: boolean) {
    setBusy(true); setMsg(null);
    const r = await post<{ endsAt: string | null }>("/api/admin", { action: "tz_cancel", business, undo });
    setBusy(false);
    if (r.ok) window.location.reload(); else setMsg({ ok: false, text: "לא הצלחנו לעדכן את המנוי." });
  }
  return (
    <div className="admin-action payment-link">
      <h3>טרנזילה: חיוב ידני וביטול</h3>
      {hasCard ? (
        <>
          <p className="muted">חיוב חד־פעמי של הכרטיס השמור של {name}, מעבר לחיוב החודשי. ההערה מופיעה בעסקה ובחשבונית.</p>
          <div className="admin-row">
            <input type="number" inputMode="decimal" min={1} max={5000} step="0.01" dir="ltr" placeholder="סכום ₪" value={amount} onChange={(e) => { setAmount(e.target.value); setConfirm(false); }} aria-label="סכום בשקלים" style={{ maxWidth: 120 }} />
            <input type="text" placeholder="על מה (למשל: ערכת קופה נוספת)" value={note} maxLength={120} onChange={(e) => { setNote(e.target.value); setConfirm(false); }} aria-label="הערה לחיוב" />
            {!confirm
              ? <button type="button" className="btn primary small" disabled={!valid || busy} onClick={() => setConfirm(true)}>חיוב</button>
              : <button type="button" className="btn primary small" disabled={busy} onClick={charge}>{busy ? "מחייב..." : `לאשר חיוב של ${value} ₪`}</button>}
            {confirm && <button type="button" className="btn soft small" onClick={() => setConfirm(false)}>ביטול</button>}
          </div>
        </>
      ) : <p className="muted">אין כרטיס שמור.</p>}
      {live && (
        <div className="admin-row" style={{ marginTop: 8 }}>
          {ending
            ? <button type="button" className="btn soft small" disabled={busy} onClick={() => cancel(true)}>ביטול הביטול: המנוי ממשיך</button>
            : <button type="button" className="btn soft small" disabled={busy} onClick={() => cancel(false)}>ביטול המנוי (בסוף התקופה)</button>}
        </div>
      )}
      {msg && <p className={msg.ok ? "form-hint" : "form-error"} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
    </div>
  );
}

/**
 * Starting payment for a business Perkly built and has not handed over yet, in one step: a personal, single-use link
 * (14 days). The owner opens it, creates an account, the business becomes theirs, and they go straight on to the
 * payment page. Makes the same kind of link as the handover, so it replaces an earlier unused one.
 */
export function StartPayment({ business, name, shekels, commit = false, firstCharge }: { business: string; name: string; shekels: boolean; commit?: boolean; firstCharge: string }) {
  const [link, setLink] = useState<{ url: string; expires: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const message = link ? payMessage({ name, link: link.url, shekels, commit, firstCharge, withCode: false, handover: true }) : "";
  return (
    <div className="admin-action payment-link">
      <h3>התחלת תשלום</h3>
      <p className="muted">קישור אחד לבעל העסק: פותח חשבון, העסק עובר אליו (עם העיצוב וההגדרות), וממשיך ישר לדף התשלום. אם כבר נשלח קישור מסירה שלא נפתח, הוא יבוטל.</p>
      {!link ? (
        <button type="button" className="btn primary small" disabled={busy} onClick={async () => {
          setBusy(true); setError("");
          const r = await post<{ url: string; expires: string }>("/api/admin", { action: "owner_link", business });
          setBusy(false);
          if (r.ok && r.data?.url) setLink({ url: `${r.data.url}?pay=1`, expires: r.data.expires }); else setError("לא הצלחנו ליצור קישור. נסו שוב.");
        }}>{busy ? "יוצר..." : "יצירת קישור לתשלום"}</button>
      ) : (
        <>
          <SendMessage message={message} rtl={shekels} />
          <small className="form-hint">תקף עד {ilDay(link.expires)}. קישור חדש מבטל את הקודם.</small>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

/**
 * A business Perkly built and has not handed over yet: makes a personal, single-use link (14 days) for the client.
 * The client opens it, creates an account and becomes the owner. Sent by WhatsApp or copied.
 */
export function OwnerLink({ business, name, shekels }: { business: string; name: string; shekels: boolean }) {
  const [link, setLink] = useState<{ url: string; expires: string } | null>(null);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const message = link
    ? shekels
      ? [`שלום! הכרטיס של ${name} ב־Perkly מוכן 🎉`, "בקישור הזה פותחים את החשבון שלכם ומקבלים את לוח הבקרה של העסק:", link.url, "הקישור אישי, לשימוש אחד בלבד, ותקף 14 יום."].join("\n")
      : [`Hi! Your ${name} card on Perkly is ready 🎉`, "Open your account and get the business dashboard with this link:", link.url, "The link is personal, works once, and is valid for 14 days."].join("\n")
    : "";
  const intl = normalizePhone(phone)?.slice(1) ?? "";
  const bad = phone.trim() !== "" && !intl;
  return (
    <div className="admin-action payment-link">
      <h3>מסירה לבעל העסק</h3>
      <p className="muted">העסק עדיין תחת החשבון של Perkly. כשהעיצוב מוכן, יוצרים קישור אישי ושולחים לבעל העסק. הוא פותח חשבון והעסק עובר אליו, כולל העיצוב והגדרות. אחר כך תופיע כאן שליחת קישור התשלום.</p>
      {!link ? (
        <button type="button" className="btn primary small" disabled={busy} onClick={async () => {
          setBusy(true); setError("");
          const r = await post<{ url: string; expires: string }>("/api/admin", { action: "owner_link", business });
          setBusy(false);
          if (r.ok && r.data?.url) setLink({ url: r.data.url, expires: r.data.expires }); else setError("לא הצלחנו ליצור קישור. נסו שוב.");
        }}>{busy ? "יוצר..." : "יצירת קישור לבעל העסק"}</button>
      ) : (
        <>
          <div className="admin-row">
            <input type="tel" dir="ltr" placeholder="טלפון (לא חובה)" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="טלפון של בעל העסק" aria-invalid={bad} />
            <a className={`btn primary small${bad ? " is-disabled" : ""}`} aria-disabled={bad} target="_blank" rel="noopener noreferrer"
              href={bad ? undefined : `https://wa.me/${intl}?text=${encodeURIComponent(message)}`}>שליחה בוואטסאפ</a>
            <button type="button" className="btn soft small" onClick={async () => {
              try { await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
            }}>{copied ? "הועתק ✓" : "העתקת ההודעה"}</button>
          </div>
          {bad && <small className="form-error" role="alert">מספר הטלפון לא תקין.</small>}
          <small className="form-hint">תקף עד {ilDay(link.expires)}. קישור חדש מבטל את הקודם.</small>
          <details><summary className="muted">תצוגת ההודעה</summary><pre className="payment-preview" dir={shekels ? "rtl" : "ltr"}>{message}</pre></details>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

/**
 * Cashier connection: an API key the cashier system (Hyp or another) uses to record sales on customers' cards.
 * The key is shown once when it is made; after that only its name and last use are shown.
 */
export function PosKeys({ business, keys, branches, posOnly }: {
  business: string;
  posOnly: boolean;
  keys: { id: string; label: string; created: string; last_used: string | null; branch: string | null }[];
  branches: { id: string; name: string }[];
}) {
  const [list, setList] = useState(keys);
  const [label, setLabel] = useState("");
  const [branch, setBranch] = useState("");
  const [made, setMade] = useState<{ key: string; label: string } | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [only, setOnly] = useState(posOnly);
  const day = (iso: string | null) => (iso ? ilDay(iso) : "עוד לא");
  return (
    <div className="admin-action pos-keys">
      <p className="muted">מפתח שמערכת הקופה משתמשת בו כדי לרשום קניות בכרטיסים של הלקוחות, לפי הטלפון או הקוד שבכרטיס. ההוראות למתכנת של הקופה: <a href="/pos-api" target="_blank" rel="noopener">perkly.shop/pos-api</a></p>
      {made && (
        <div className="pos-made" role="status">
          <strong>המפתח של „{made.label}“. מעתיקים אותו עכשיו: הוא לא יוצג שוב.</strong>
          <div className="admin-row">
            <input readOnly dir="ltr" value={made.key} onFocus={(e) => e.currentTarget.select()} aria-label="מפתח הקופה" />
            <button type="button" className="btn soft small" onClick={async () => {
              try { await navigator.clipboard.writeText(made.key); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
            }}>{copied ? "הועתק ✓" : "העתקה"}</button>
          </div>
          <small className="muted">שולחים את המפתח רק למתכנת של הקופה, לא בקבוצות ולא במייל פתוח.</small>
        </div>
      )}
      {list.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>שם</th><th>סניף</th><th>נוצר</th><th>שימוש אחרון</th><th></th></tr></thead>
            <tbody>
              {list.map((k) => (
                <tr key={k.id}>
                  <td>{k.label}</td><td>{k.branch ?? "כל הסניפים"}</td><td>{day(k.created)}</td><td>{day(k.last_used)}</td>
                  <td>
                    <button type="button" className="btn soft small" disabled={busy} onClick={async () => {
                      if (ask !== k.id) { setAsk(k.id); return; }
                      setBusy(true); setError("");
                      const r = await post("/api/admin", { action: "pos_key_revoke", business, key: k.id });
                      setBusy(false); setAsk(null);
                      if (r.ok) setList(list.filter((x) => x.id !== k.id)); else setError("לא הצלחנו לבטל. נסו שוב.");
                    }}>{ask === k.id ? "לחצו שוב לביטול" : "ביטול המפתח"}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form className="admin-row" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setError("");
        const r = await post<{ id: string; key: string; label: string }>("/api/admin", { action: "pos_key_create", business, label: label.trim(), branch: branch || undefined });
        setBusy(false);
        if (r.ok && r.data) {
          setMade({ key: r.data.key, label: r.data.label });
          if (list.length === 0) setOnly(true);
          setList([...list, { id: r.data.id, label: r.data.label, created: new Date().toISOString(), last_used: null, branch: branches.find((x) => x.id === branch)?.name ?? null }]);
          setLabel("");
        } else setError("לא הצלחנו ליצור מפתח. נסו שוב.");
      }}>
        <input value={label} maxLength={60} placeholder="שם, למשל: קופה ראשית" aria-label="שם המפתח" onChange={(e) => setLabel(e.target.value)} />
        {branches.length > 1 && (
          <select value={branch} aria-label="סניף" onChange={(e) => setBranch(e.target.value)}>
            <option value="">כל הסניפים</option>
            {branches.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        )}
        <button className="btn primary small" disabled={busy}>{busy ? "יוצר..." : "יצירת מפתח לקופה"}</button>
      </form>
      <label className="admin-check">
        <input type="checkbox" checked={only} disabled={busy} onChange={async (e) => {
          const on = e.currentTarget.checked;
          setBusy(true); setError("");
          const r = await post("/api/admin", { action: "pos_only", business, on });
          setBusy(false);
          if (r.ok) setOnly(on); else setError("לא הצלחנו לשמור. נסו שוב.");
        }} />
        <span>הכרטיסים משתנים רק דרך הקופה (בעל העסק עדיין יכול לתקן עם סיבה)</span>
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

/**
 * Downloads the business as a file (settings, card design, pictures, branches) to import on another Perkly site:
 * a business built on staging moves to perkly.shop without building it twice.
 */
export function ExportBusiness({ business, name }: { business: string; name: string }) {
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState("");
  return (
    <div className="admin-action">
      <h3>העברה לאתר אחר</h3>
      <p className="muted">מורידים קובץ עם ההגדרות, העיצוב, התמונות והסניפים, ומייבאים אותו באתר השני, בדף בניית עסק חדש. לקוחות, צוות, היסטוריה ותשלומים לא עוברים.</p>
      <button type="button" className="btn soft small" disabled={busy} onClick={async () => {
        setBusy(true); setOut("");
        try {
          const r = await fetch("/api/admin/transfer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "export", business }) });
          if (!r.ok) throw new Error(String(r.status));
          const file = await r.blob();
          const a = document.createElement("a");
          a.href = URL.createObjectURL(file);
          a.download = `perkly-${name.replace(/[\\/:*?"<>|]+/g, "").trim() || "business"}.json`;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
          setOut(`הקובץ ירד (${Math.max(1, Math.round(file.size / 1024))} KB).`);
        } catch {
          setOut("ההורדה נכשלה. נסו שוב.");
        }
        setBusy(false);
      }}>{busy ? "מכין קובץ..." : "ייצוא העסק לקובץ"}</button>
      {out && <small className="muted" style={{ marginInlineStart: 8 }} role="status">{out}</small>}
    </div>
  );
}

/** Reads the business's subscription from Polar now (a payment whose webhook never arrived here). */
export function PolarSync({ business }: { business: string }) {
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState("");
  return (
    <span>
      <button type="button" className="btn soft small" disabled={busy} onClick={async () => {
        setBusy(true); setOut("");
        const r = await post<{ found: boolean; status?: string; stored?: string }>("/api/admin", { action: "polar_sync", business });
        setBusy(false);
        if (!r.ok || !r.data) return setOut("הבדיקה מול Polar נכשלה.");
        if (!r.data.found) return setOut("אין ב־Polar מנוי לעסק הזה.");
        setOut(`ב־Polar: ${r.data.status}. נשמר: ${r.data.stored ?? "—"}. רעננו את הדף.`);
      }}>{busy ? "בודק..." : "סנכרון מ־Polar"}</button>
      {out && <small className="muted" style={{ marginInlineStart: 8 }} role="status">{out}</small>}
      <form style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }} onSubmit={async (e) => {
        e.preventDefault();
        const field = e.currentTarget.elements.namedItem("sub") as HTMLInputElement;
        setBusy(true); setOut("");
        const r = await post<{ status: string }>("/api/admin", { action: "polar_link", business, subscription: field.value.trim() });
        setBusy(false);
        setOut(r.ok && r.data ? `המנוי חובר (${r.data.status}). רעננו את הדף.` : "החיבור נכשל: בדקו את מזהה המנוי.");
      }}>
        <input name="sub" dir="ltr" placeholder="מזהה מנוי מ־Polar" required pattern="[0-9a-fA-F-]{36}" style={{ minWidth: 0, flex: "1 1 220px" }} />
        <button className="btn soft small" disabled={busy}>חיבור מנוי קיים</button>
      </form>
      <button type="button" className="btn soft small danger" style={{ marginTop: 8 }} disabled={busy} onClick={async () => {
        if (!confirm("לנתק מהעסק מנוי שכבר לא פעיל (למשל מנוי שבוטל)? מנוי פעיל לא ינותק.")) return;
        setBusy(true); setOut("");
        const r = await post<{ removed: boolean }>("/api/admin", { action: "polar_unlink", business });
        setBusy(false);
        setOut(r.ok ? (r.data?.removed ? "המנוי נותק. רעננו את הדף." : "אין מנוי לנתק.") : r.code === "subscription_live" ? "המנוי פעיל: מבטלים אותו קודם ב־Polar." : "הניתוק נכשל.");
      }}>ניתוק מנוי שבוטל</button>
    </span>
  );
}

/** Today in Israel, "2026-12-08" (outside render, so the component stays pure). */
function israelToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
}

/** A library's contract: its last day, what happens after it (continue or freeze), and freezing it now. */
export function LibraryContract({ business, until, after, frozen }: { business: string; until: string | null; after: "continue" | "freeze"; frozen: string | null }) {
  const [date, setDate] = useState(until ?? "");
  const [then, setThen] = useState(after);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [ask, setAsk] = useState(false);
  async function save() {
    setBusy(true); setMsg("");
    const r = await post("/api/admin", { action: "lib_contract", business, until: date || null, after: then });
    setBusy(false);
    if (r.ok) { setMsg("נשמר"); location.reload(); } else setMsg(r.code || "שגיאה");
  }
  async function freeze(on: boolean) {
    if (on && !ask) { setAsk(true); return; }
    setAsk(false); setBusy(true); setMsg("");
    const r = await post("/api/admin", { action: "lib_freeze", business, on });
    setBusy(false);
    if (r.ok) location.reload(); else setMsg(r.code || "שגיאה");
  }
  const ended = !!until && until < israelToday();
  return (
    <div className="admin-action lib-contract">
      <dl className="admin-dl">
        <dt>מצב</dt>
        <dd>{frozen ? <strong className="bad">מוקפא</strong> : ended && after === "freeze" ? <strong className="bad">החוזה הסתיים, הגישה סגורה</strong> : ended ? <strong>החוזה הסתיים, הגישה ממשיכה</strong> : <strong>פעיל</strong>}</dd>
        <dt>סוף החוזה</dt><dd>{until ? until.split("-").reverse().join(".") : "לא נקבע (גישה פתוחה)"}</dd>
      </dl>
      <div className="admin-inline">
        <label>היום האחרון בחוזה<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>אחרי התאריך
          <select value={then} onChange={(e) => setThen(e.target.value === "continue" ? "continue" : "freeze")}>
            <option value="freeze">להקפיא את הגישה</option>
            <option value="continue">להמשיך (עד שתקבע אחרת)</option>
          </select>
        </label>
        <button className="btn primary small" disabled={busy} onClick={save}>שמירה</button>
      </div>
      <small className="form-hint">תקבל מייל 14 יום לפני סוף החוזה. הספרייה לא רואה מנוי ולא מקבלת הודעות תשלום.</small>
      <div className="admin-inline">
        {frozen
          ? <button className="btn soft small" disabled={busy} onClick={() => freeze(false)}>ביטול ההקפאה</button>
          : <button className="btn soft small danger-soft" disabled={busy} onClick={() => freeze(true)}>{ask ? "להקפיא עכשיו? לחיצה נוספת" : "הקפאה עכשיו"}</button>}
      </div>
      {msg && <p className="form-hint" role="status">{msg}</p>}
    </div>
  );
}

/** How a library signs in: its library code (for example the postal code), and its manager's email, who gets a link to choose a password. */
export function LibrarySignIn({ business, code, ownerEmail }: { business: string; code: string | null; ownerEmail: string | null }) {
  const [value, setValue] = useState(code ?? "");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [link, setLink] = useState("");
  async function saveCode() {
    setBusy(true); setMsg("");
    const r = await post("/api/admin", { action: "lib_code", business, code: value.trim() });
    setBusy(false);
    setMsg(r.ok ? "הקוד נשמר" : r.code === "lib_code_taken" ? "לספרייה אחרת יש כבר את הקוד הזה" : "קוד לא תקין (ספרות, אותיות ומקף, 3–16)");
  }
  async function invite() {
    setBusy(true); setMsg(""); setLink("");
    const r = await post<{ url: string; emailed: boolean }>("/api/admin", { action: "owner_invite", business, email: email.trim() });
    setBusy(false);
    if (!r.ok) { setMsg("האימייל לא תקין"); return; }
    setLink(r.data.url);
    setMsg(r.data.emailed ? `נשלח מייל ל־${email.trim()} לבחירת סיסמה` : "המייל לא נשלח (שליחת מיילים לא מחוברת). אפשר לשלוח את הקישור ידנית:");
  }
  return (
    <div className="admin-action lib-contract">
      <h3>כניסה לספרייה</h3>
      <p className="form-hint">נכנסים ב־perkly.shop/library/login עם אימייל המנהל/ת או עם קוד הספרייה, והסיסמה שבחרו דרך המייל.</p>
      <div className="admin-inline">
        <label>קוד ספרייה (למשל המיקוד)<input value={value} dir="ltr" maxLength={16} placeholder="20190" onChange={(e) => setValue(e.target.value)} /></label>
        <button className="btn primary small" disabled={busy} onClick={saveCode}>שמירת הקוד</button>
      </div>
      <p className="form-hint">מנהל/ת הספרייה עכשיו: <bdi dir="ltr">{ownerEmail ?? "—"}</bdi></p>
      <div className="admin-inline">
        <label>אימייל מנהל/ת הספרייה<input type="email" value={email} dir="ltr" placeholder="library@example.com" onChange={(e) => setEmail(e.target.value)} /></label>
        <button className="btn soft small" disabled={busy || !email.includes("@")} onClick={invite}>שליחת מייל לבחירת סיסמה</button>
      </div>
      <small className="form-hint">המייל כולל קישור אישי (14 יום). אחרי בחירת הסיסמה הספרייה עוברת לבעלותם.</small>
      {msg && <p className="form-hint" role="status">{msg}</p>}
      {link && <p className="form-hint"><bdi dir="ltr">{link}</bdi></p>}
    </div>
  );
}
