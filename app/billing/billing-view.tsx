"use client";

import { useEffect, useState } from "react";
import { useLang } from "../../lib/i18n";
import { kitIncluded, withPrices, type Currency } from "../../lib/pricing";
import { ilDay } from "../../lib/library";

export type BillingBusiness = {
  id: string; name: string; status: string; periodEnd: string | null; compUntil?: string | null;
  /** The current subscription's plan, when there is one. */
  plan?: "monthly" | "yearly" | "commit" | null;
  /** The counter kit promised to plans that included it before the change: promised, owed ("due") or shipped ("sent"). */
  kit?: "promised" | "due" | "sent" | null;
  /** A subscription set to end (a commitment plan cancelled early): the day it ends. */
  endsOn?: string | null;
  /** Has a Polar subscription the owner can manage (card, invoices, cancel). */
  manage?: boolean;
  /** When a subscription started now would first charge (after the trial or the free access). */
  firstCharge?: string | null;
  /** A Tranzila subscription: the saved card (last 4 digits, expiry) and whether it is set to end. */
  tz?: { last4: string | null; exp: string; ending: boolean } | null;
};

const FOREVER_YEAR = "9999";
const WHATSAPP = "972526028291";

// Hebrew in Israel; English abroad, or when the owner picked English.
const T = {
  he: {
    status: { none: "לא הופעל", trialing: "תקופת ניסיון", active: "פעיל", past_due: "תשלום נכשל", unpaid: "לא שולם", canceled: "בוטל", incomplete: "לא הושלם" } as Record<string, string>,
    back: "← חזרה ללוח הבקרה", title: "מנוי ותשלום",
    intro: "בלי דמי הקמה. למנוי חדש 14 ימי ניסיון חינם, והחיוב הראשון רק אחרי 14 ימים.",
    pick: "בחירת מסלול",
    plans: {
      monthly: { name: "חודשי", price: "{$m} לחודש", note: "בלי התחייבות, מבטלים מתי שרוצים" },
      commit: { name: "התחייבות לשנה", price: "{$c} לחודש", note: "חיוב חודשי, בהתחייבות ל־12 חודשים. בביטול לפני תום השנה החיוב ממשיך עוד חודשיים, או עד סוף השנה אם נשאר פחות" },
      yearly: { name: "שנתי", price: "{$y} לשנה", note: "כ־{$ym} לחודש" },
    },
    paidWaiting: "התשלום התקבל. מעדכנים את סטטוס המנוי...", paidDone: "התשלום התקבל. אם הסטטוס עדיין לא עודכן, רענן את העמוד או פנה לתמיכה.",
    off: "התשלומים עדיין לא מופעלים. נסה שוב מאוחר יותר, או פנה אלינו ב-support@perkly.shop.",
    none: "אין לך עסקים שאתה בעלים שלהם.",
    statusLabel: "סטטוס", planLabel: "מסלול",
    kitAfter: "ערכת הקופה, מתנה למנויים, תישלח אחרי החיוב הראשון.", kitIncluded: "ערכת הקופה, מתנה מ־Perkly למנויים, מחכה למשלוח.", kitAddress: "שלחו לנו כתובת למשלוח בוואטסאפ",
    kitText: (name: string) => `היי, זו כתובת המשלוח לערכת הקופה של ${name}:`, kitSent: "ערכת הקופה נשלחה.",
    endsOn: "המנוי יסתיים ב־{d}. עד אז הכרטיסים ממשיכים לעבוד כרגיל.", next: "החיוב הבא", comp: "גישה ללא מנוי", forever: "ללא הגבלת זמן", until: "עד",
    opening: "פותח דף תשלום...", start: (plan: string) => `הפעלת מנוי ${plan}`, failed: "לא הצלחנו לפתוח את דף התשלום. נסה שוב.", testSite: "זה אתר הבדיקה. תשלום אמיתי עושים רק ב־perkly.shop.",
    manage: "ניהול המנוי: כרטיס אשראי, חשבוניות וביטול", managing: "פותח את דף המנוי...", manageFailed: "לא הצלחנו לפתוח את דף המנוי. נסה שוב, או כתוב לנו ב־support@perkly.shop.",
    pastDue: "החיוב האחרון נכשל. עדכנו את כרטיס האשראי כדי שהכרטיסים ימשיכו לעבוד.",
    firstCharge: "אם תפעילו עכשיו, החיוב הראשון יהיה ב־{d}.",
    payNow: "להתחיל לשלם היום (בלי לחכות לסוף תקופת החינם)", payNowNote: "החיוב הראשון היום, ואחר כך פעם בחודש מהיום.",
    allSet: "המנוי פעיל. אין צורך לעשות כלום: החיוב מתחדש לבד.",
    invoices: "החשבוניות (PDF) נמצאות ב\"ניהול המנוי\". לפני ההורדה אפשר להוסיף שם חברה, כתובת ומספר עוסק או ח.פ.: אחרי שהחשבונית נוצרת הפרטים לא משתנים. החשבונית מונפקת על ידי Polar, חברה זרה שגובה את התשלום, בלי מע״מ ישראלי. כדאי לבדוק עם רואה החשבון איך לרשום אותה.",
    card: "כרטיס", updateCard: "החלפת כרטיס אשראי", cancel: "ביטול המנוי", cancelAsk: "לבטל את המנוי?", cancelYes: "כן, לבטל", keep: "לא, להשאיר",
    cancelCommit: "במסלול ההתחייבות לשנה, ביטול לפני תום השנה ממשיך את החיוב עוד חודשיים (או עד סוף השנה, אם נשאר פחות).",
    canceling: "מבטל...", undo: "ביטול הביטול: להמשיך את המנוי", cancelFailed: "לא הצלחנו לעדכן את המנוי. נסה שוב.",
    cardOk: "הכרטיס נשמר. המנוי מופעל.", cardFailed: "הכרטיס לא נשמר. בדקו את הפרטים ונסו שוב, או נסו כרטיס אחר.", cardTaken: "לעסק הזה כבר יש מנוי פעיל.",
    tzInvoices: "חשבונית נשלחת במייל אחרי כל חיוב.", unpaid: "החיובים נכשלו והמנוי נעצר. עדכנו כרטיס אשראי כדי לחדש אותו.",
    locale: "he-IL",
  },
  ar: {
    status: { none: "غير مفعّل", trialing: "فترة تجربة", active: "فعّال", past_due: "فشل الدفع", unpaid: "غير مدفوع", canceled: "أُلغي", incomplete: "غير مكتمل" } as Record<string, string>,
    back: "← رجوع إلى لوحة التحكم", title: "الاشتراك والدفع",
    intro: "بدون رسوم تأسيس. للاشتراك الجديد 14 يوماً تجربة مجانية، وأول دفعة بعد 14 يوماً فقط.",
    pick: "اختيار الخطة",
    plans: {
      monthly: { name: "شهري", price: "{$m} شهرياً", note: "بدون التزام، تُلغي متى شئت" },
      commit: { name: "التزام لسنة", price: "{$c} شهرياً", note: "دفع شهري مع التزام لمدة 12 شهراً. عند الإلغاء قبل نهاية السنة يستمر الدفع شهرين إضافيين، أو حتى نهاية السنة إن بقي أقل" },
      yearly: { name: "سنوي", price: "{$y} سنوياً", note: "حوالي {$ym} شهرياً" },
    },
    paidWaiting: "تم استلام الدفع. نحدّث حالة الاشتراك...", paidDone: "تم استلام الدفع. إن لم تتحدث الحالة بعد، حدّث الصفحة أو تواصل مع الدعم.",
    off: "الدفع غير مفعّل بعد. حاول لاحقاً، أو راسلنا على support@perkly.shop.",
    none: "لا توجد لديك مشاريع أنت مالكها.",
    statusLabel: "الحالة", planLabel: "الخطة",
    kitAfter: "سيُرسل طقم الصندوق، هدية للمشتركين، بعد الدفعة الأولى.", kitIncluded: "طقم الصندوق، هدية من Perkly للمشتركين، جاهز للإرسال.", kitAddress: "أرسلوا لنا عنوان الشحن عبر واتساب",
    kitText: (name: string) => `مرحباً، هذا عنوان الشحن لطقم الصندوق الخاص بـ${name}:`, kitSent: "تم إرسال طقم الصندوق.",
    endsOn: "ينتهي الاشتراك في {d}. حتى ذلك الحين تعمل البطاقات كالمعتاد.", next: "الدفعة القادمة", comp: "وصول بدون اشتراك", forever: "بلا حد زمني", until: "حتى",
    opening: "نفتح صفحة الدفع...", start: (plan: string) => `تفعيل اشتراك ${plan}`, failed: "لم نتمكن من فتح صفحة الدفع. حاول مجدداً.", testSite: "هذا موقع التجربة. الدفع الحقيقي فقط في perkly.shop.",
    manage: "إدارة الاشتراك: بطاقة الائتمان والفواتير والإلغاء", managing: "نفتح صفحة الاشتراك...", manageFailed: "لم نتمكن من فتح صفحة الاشتراك. حاول مجدداً، أو راسلنا على support@perkly.shop.",
    pastDue: "فشلت الدفعة الأخيرة. حدّثوا بطاقة الائتمان لتستمر البطاقات في العمل.",
    firstCharge: "إن فعّلتم الآن، تكون الدفعة الأولى في {d}.",
    payNow: "البدء بالدفع اليوم (دون انتظار نهاية الفترة المجانية)", payNowNote: "الدفعة الأولى اليوم، ثم مرة كل شهر من اليوم.",
    allSet: "الاشتراك فعّال. لا حاجة لفعل شيء: الدفع يتجدد تلقائياً.",
    invoices: "الفواتير (PDF) موجودة في \"إدارة الاشتراك\". قبل التنزيل يمكن إضافة اسم الشركة والعنوان ورقم المشغّل أو الشركة: بعد إنشاء الفاتورة لا تتغير التفاصيل. تُصدر الفاتورة من Polar، شركة أجنبية تجبي الدفع، بدون ضريبة قيمة مضافة إسرائيلية. يُستحسن مراجعة المحاسب بشأن تسجيلها.",
    card: "بطاقة", updateCard: "تغيير بطاقة الائتمان", cancel: "إلغاء الاشتراك", cancelAsk: "إلغاء الاشتراك؟", cancelYes: "نعم، ألغِ", keep: "لا، أبقِه",
    cancelCommit: "في خطة الالتزام لسنة، الإلغاء قبل نهاية السنة يُبقي الدفع شهرين إضافيين (أو حتى نهاية السنة إن بقي أقل).",
    canceling: "نلغي...", undo: "التراجع عن الإلغاء: متابعة الاشتراك", cancelFailed: "لم نتمكن من تحديث الاشتراك. حاول مجدداً.",
    cardOk: "تم حفظ البطاقة. الاشتراك مفعّل.", cardFailed: "لم تُحفظ البطاقة. تحقق من التفاصيل وحاول مجدداً، أو جرّب بطاقة أخرى.", cardTaken: "لهذا المشروع اشتراك فعّال بالفعل.",
    tzInvoices: "تُرسل فاتورة بالبريد بعد كل دفعة.", unpaid: "فشلت الدفعات وتوقف الاشتراك. حدّثوا بطاقة الائتمان لتجديده.",
    locale: "ar",
  },
  en: {
    status: { none: "Not started", trialing: "Free trial", active: "Active", past_due: "Payment failed", unpaid: "Unpaid", canceled: "Canceled", incomplete: "Incomplete" } as Record<string, string>,
    back: "← Back to dashboard", title: "Subscription and billing",
    intro: "No setup fee. A new subscription starts with a 14-day free trial; the first charge is after 14 days.",
    pick: "Choose a plan",
    plans: {
      monthly: { name: "Monthly", price: "{$m} a month", note: "No commitment, cancel anytime" },
      commit: { name: "One-year commitment", price: "{$c} a month", note: "Charged monthly, committed for 12 months. Cancelling before the year ends keeps charging for two more months, or to the end of the year if less is left" },
      yearly: { name: "Yearly", price: "{$y} a year", note: "About {$ym} a month" },
    },
    paidWaiting: "Payment received. Updating your subscription...", paidDone: "Payment received. If the status hasn't updated yet, refresh the page or contact support.",
    off: "Payments aren't switched on yet. Try again later, or write to support@perkly.shop.",
    none: "You don't own any businesses.",
    statusLabel: "Status", planLabel: "plan",
    kitAfter: "Your gift counter kit ships after the first charge.", kitIncluded: "Your counter kit, a gift from Perkly to subscribers, is ready to ship.", kitAddress: "Send us a shipping address on WhatsApp",
    kitText: (name: string) => `Hi, here is the shipping address for the ${name} counter kit:`, kitSent: "The counter kit has shipped.",
    endsOn: "The subscription ends on {d}. Until then the cards keep working as usual.", next: "Next charge", comp: "Access without a subscription", forever: "no end date", until: "until",
    opening: "Opening the payment page...", start: (plan: string) => `Start the ${plan.toLowerCase()} plan`, failed: "We couldn't open the payment page. Please try again.", testSite: "This is the test site. Real payments are taken only on perkly.shop.",
    manage: "Manage subscription: card, invoices and cancel", managing: "Opening your subscription page...", manageFailed: "We couldn't open your subscription page. Try again, or write to support@perkly.shop.",
    pastDue: "The last charge failed. Update your card so the loyalty cards keep working.",
    firstCharge: "If you start now, the first charge is on {d}.",
    payNow: "Start paying today (don't wait for the free period to end)", payNowNote: "The first charge is today, then monthly from today.",
    allSet: "Your subscription is active. Nothing to do: it renews on its own.",
    invoices: "Invoices (PDF) are under \"Manage subscription\". Before downloading you can add a company name, address and tax ID; once an invoice is created its details can't change. Invoices are issued by Polar, the company that takes the payment.",
    card: "Card", updateCard: "Replace the credit card", cancel: "Cancel subscription", cancelAsk: "Cancel the subscription?", cancelYes: "Yes, cancel", keep: "No, keep it",
    cancelCommit: "On the one-year commitment, cancelling before the year ends keeps charging for two more months (or until the year ends, if less is left).",
    canceling: "Cancelling...", undo: "Undo: keep the subscription", cancelFailed: "We couldn't update the subscription. Please try again.",
    cardOk: "Card saved. Your subscription is on.", cardFailed: "The card wasn't saved. Check the details and try again, or use another card.", cardTaken: "This business already has an active subscription.",
    tzInvoices: "An invoice is emailed after every charge.", unpaid: "The charges failed and the subscription stopped. Update your card to restart it.",
    locale: "en-US",
  },
};

/** Whether a first charge is still more than a day away (then paying from today is offered). */
function laterThanTomorrow(iso: string): boolean {
  return new Date(iso).getTime() - Date.now() > 86_400_000;
}

export default function BillingView({ businesses, configured, yearly = false, commit = false, currency = "ILS" }: { businesses: BillingBusiness[]; configured: boolean; yearly?: boolean; commit?: boolean; currency?: Currency }) {
  const { lang } = useLang();
  const L = lang === "en" ? "en" : lang === "ar" ? "ar" : "he";
  const t = withPrices(T[L], currency, L);
  const PLANS = t.plans;
  const [busy, setBusy] = useState<string | null>(null);
  const [plan, setPlan] = useState<"monthly" | "yearly" | "commit">("monthly");
  // The plans on offer: monthly, and the one-year commitment and the yearly plan where they are sold.
  const offered = (["monthly", "commit", "yearly"] as const).filter((p) => p === "monthly" || (p === "commit" ? commit : yearly));
  const [error, setError] = useState("");
  const [returned, setReturned] = useState(false);
  const [waiting, setWaiting] = useState(false);
  // Back from the card step (Tranzila): ?card=ok|failed|taken.
  const [cardNote, setCardNote] = useState<"ok" | "failed" | "taken" | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("card");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the browser after hydration
    if (c === "ok" || c === "failed" || c === "taken") setCardNote(c);
  }, []);

  async function cancelTz(businessId: string, undo: boolean) {
    setError("");
    setBusy("c" + businessId);
    try {
      const response = await fetch("/api/billing/tranzila/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ business: businessId, undo }) });
      if (response.ok) { window.location.reload(); return; }
      setError(t.cancelFailed);
    } catch {
      setError(t.cancelFailed);
    }
    setBusy(null);
    setAsking(null);
  }

  // Returning from Polar with ?ok=1: the webhook may land a few seconds later, so retry the page a few times.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("ok") !== "1") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the browser after hydration (the server can't see it)
    setReturned(true);
    const active = businesses.some((b) => ["active", "trialing"].includes(b.status));
    if (active) return;
    const attempt = Number(sessionStorage.getItem("billing-attempts") ?? "0");
    if (attempt >= 5) return;
    setWaiting(true);
    sessionStorage.setItem("billing-attempts", String(attempt + 1));
    const timer = setTimeout(() => window.location.reload(), 3000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function manage(businessId: string) {
    setError("");
    setBusy("m" + businessId);
    try {
      const response = await fetch("/api/billing/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business: businessId }),
      });
      const data = (await response.json().catch(() => null)) as { url?: string; code?: string } | null;
      if (response.ok && data?.url) { window.location.assign(data.url); return; }
      setError(data?.code === "billing_test_site" ? t.testSite : t.manageFailed);
    } catch {
      setError(t.manageFailed);
    }
    setBusy(null);
  }

  // The plan choice only matters while some business can still start a subscription.
  const anyToStart = configured && businesses.some((b) => !["active", "trialing"].includes(b.status) && !b.compUntil?.startsWith(FOREVER_YEAR));
  const allLive = businesses.length > 0 && businesses.every((b) => ["active", "trialing"].includes(b.status) || !!b.compUntil?.startsWith(FOREVER_YEAR));
  // A fixed format: the server (UTC) and the browser must render the same text.
  const day = (iso: string) => ilDay(iso);

  // Businesses whose owner chose to start paying today instead of after the trial or free access.
  const [payNow, setPayNow] = useState<Record<string, boolean>>({});

  async function subscribe(businessId: string) {
    const chosen = offered.includes(plan) ? plan : "monthly";
    setError("");
    setBusy(businessId);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business: businessId, plan: chosen, now: payNow[businessId] === true }),
      });
      const data = (await response.json().catch(() => null)) as { url?: string; code?: string } | null;
      if (response.ok && data?.url) {
        window.location.assign(data.url);
        return;
      }
      setError(data?.code === "billing_test_site" ? t.testSite : t.failed);
    } catch {
      setError(t.failed);
    }
    setBusy(null);
  }

  return (
    <main className="card" lang={L} dir={L === "en" ? "ltr" : "rtl"} style={{ maxWidth: 560, margin: "32px auto", padding: 24 }}>
      <a href="/" style={{ fontSize: 14, display: "inline-block", marginBottom: 12 }}>{t.back}</a>
      <h1 style={{ fontSize: 22, marginBottom: 8 }}>{t.title}</h1>
      <p style={{ marginBottom: 12 }}>{allLive ? t.allSet : t.intro}</p>
      {anyToStart && (
        <fieldset className="plan-pick" style={{ border: 0, padding: 0, margin: "0 0 16px", display: "grid", gap: 8 }}>
          <legend className="sr-only">{t.pick}</legend>
          {offered.map((p) => (
            <label key={p} className="check" style={{ alignItems: "flex-start", border: "1px solid #e5e5e5", borderRadius: 12, padding: 12, borderColor: plan === p ? "#7558E8" : "#e5e5e5" }}>
              <input type="radio" name="plan" value={p} checked={plan === p} onChange={() => setPlan(p)} />
              <span><strong>{PLANS[p].name} · {PLANS[p].price}</strong><br /><small className="muted">{PLANS[p].note}</small></span>
            </label>
          ))}
        </fieldset>
      )}
      {returned && <p role="status" style={{ marginBottom: 16 }}>{waiting ? t.paidWaiting : t.paidDone}</p>}
      {cardNote && <p role={cardNote === "ok" ? "status" : "alert"} style={{ marginBottom: 16, fontWeight: 600, color: cardNote === "ok" ? undefined : "#b00020" }}>{cardNote === "ok" ? t.cardOk : cardNote === "taken" ? t.cardTaken : t.cardFailed}</p>}
      {!configured && <p style={{ marginBottom: 16 }}>{t.off}</p>}
      {businesses.length === 0 && <p>{t.none}</p>}
      {businesses.map((b) => {
        // A Tranzila subscription whose charges failed gets a new card, not a new subscription.
        const tzStuck = !!b.tz && ["past_due", "unpaid"].includes(b.status);
        const canSubscribe = configured && !["active", "trialing"].includes(b.status) && !tzStuck;
        const tzLive = !!b.tz && ["active", "trialing", "past_due"].includes(b.status);
        // Free access without an end date (given by an admin): nothing to pay.
        const forever = !!b.compUntil?.startsWith(FOREVER_YEAR);
        return (
          <section key={b.id} style={{ borderTop: "1px solid #e5e5e5", padding: "16px 0" }}>
            <strong>{b.name}</strong>
            <div style={{ margin: "6px 0" }}>{t.statusLabel}: {t.status[b.status] ?? b.status}{b.plan && ["active", "trialing", "past_due"].includes(b.status) ? (L === "en" ? ` · ${PLANS[b.plan].name} ${t.planLabel}` : ` · ${t.planLabel} ${PLANS[b.plan].name}`) : ""}</div>
            {kitIncluded(b.plan) && b.status === "trialing" && b.kit === "promised" && <div style={{ fontSize: 14, marginBottom: 6 }}>{t.kitAfter}</div>}
            {b.kit === "due" && (
              <div style={{ fontSize: 14, marginBottom: 6 }}>
                {t.kitIncluded}{" "}
                <a href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(t.kitText(b.name))}`} target="_blank" rel="noreferrer">{t.kitAddress}</a>
              </div>
            )}
            {b.kit === "sent" && <div style={{ fontSize: 14, marginBottom: 6 }}>{t.kitSent}</div>}
            {b.endsOn && <div role="status" style={{ fontSize: 14, marginBottom: 6, fontWeight: 600 }}>{t.endsOn.replace("{d}", day(b.endsOn))}</div>}
            {b.periodEnd && !b.tz?.ending && <div style={{ fontSize: 14, marginBottom: 6 }}>{t.next}: {day(b.periodEnd)}</div>}
            {b.compUntil && (
              <div style={{ fontSize: 14, marginBottom: 6 }}>
                {t.comp}: {b.compUntil.startsWith(FOREVER_YEAR) ? t.forever : `${t.until} ${day(b.compUntil)}`}
              </div>
            )}
            {b.status === "past_due" && <p role="alert" style={{ fontSize: 14, margin: "6px 0", color: "#b00020", fontWeight: 600 }}>{t.pastDue}</p>}
            {b.tz && b.status === "unpaid" && <p role="alert" style={{ fontSize: 14, margin: "6px 0", color: "#b00020", fontWeight: 600 }}>{t.unpaid}</p>}
            {b.tz && (tzLive || tzStuck) && (
              <div style={{ marginTop: 8, display: "grid", gap: 8 }}>
                <div style={{ fontSize: 14 }}>{t.card}: <bdi dir="ltr">•••• {b.tz.last4 ?? "----"}</bdi> <small className="muted">({b.tz.exp})</small></div>
                <p className="muted" style={{ fontSize: 13, margin: 0 }}>{t.tzInvoices}</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <a className={"btn " + (tzStuck ? "primary" : "soft")} href={`/billing/card?b=${encodeURIComponent(b.id)}&mode=update`}>{t.updateCard}</a>
                  {tzLive && !b.tz.ending && asking !== b.id && <button className="btn soft" onClick={() => setAsking(b.id)}>{t.cancel}</button>}
                  {tzLive && b.tz.ending && <button className="btn soft" disabled={busy === "c" + b.id} onClick={() => cancelTz(b.id, true)}>{busy === "c" + b.id ? t.canceling : t.undo}</button>}
                </div>
                {asking === b.id && (
                  <div role="alertdialog" aria-label={t.cancelAsk} style={{ border: "1px solid #e5e5e5", borderRadius: 12, padding: 12 }}>
                    <strong>{t.cancelAsk}</strong>
                    {b.plan === "commit" && <p className="muted" style={{ fontSize: 13, margin: "6px 0 0" }}>{t.cancelCommit}</p>}
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                      <button className="btn primary" disabled={busy === "c" + b.id} onClick={() => cancelTz(b.id, false)}>{busy === "c" + b.id ? t.canceling : t.cancelYes}</button>
                      <button className="btn soft" onClick={() => setAsking(null)}>{t.keep}</button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {canSubscribe && !forever && (
              <>
                {b.firstCharge && !payNow[b.id] && <div style={{ fontSize: 14, marginBottom: 6 }}>{t.firstCharge.replace("{d}", day(b.firstCharge))}</div>}
                {payNow[b.id] && <div style={{ fontSize: 14, marginBottom: 6 }}>{t.payNowNote}</div>}
                {/* Only when the first charge would come later (a trial or free access): pay from today instead. */}
                {b.firstCharge && laterThanTomorrow(b.firstCharge) && (
                  <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, marginBottom: 8, cursor: "pointer" }}>
                    <input type="checkbox" checked={!!payNow[b.id]} onChange={(e) => setPayNow((m) => ({ ...m, [b.id]: e.target.checked }))} />
                    {t.payNow}
                  </label>
                )}
                <button className="btn primary" disabled={busy === b.id} onClick={() => subscribe(b.id)}>
                  {busy === b.id ? t.opening : t.start(PLANS[offered.includes(plan) ? plan : "monthly"].name)}
                </button>
              </>
            )}
            {b.manage && configured && (
              <div style={{ marginTop: 8 }}>
                <p className="muted" style={{ fontSize: 13, margin: "0 0 8px", lineHeight: 1.5 }}>{t.invoices}</p>
                <button className={"btn " + (b.status === "past_due" ? "primary" : "soft")} disabled={busy === "m" + b.id} onClick={() => manage(b.id)}>
                  {busy === "m" + b.id ? t.managing : t.manage}
                </button>
              </div>
            )}
          </section>
        );
      })}
      {error && <p role="alert" style={{ color: "#b00020", marginTop: 12 }}>{error}</p>}
    </main>
  );
}
