"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- plain links on purpose: client-side navigation breaks on this server */
// Guided setup, one decision per screen: 1 who you are (saved at once as a lead), 2 the type of business, 3 the card type
// (the ones that suit it first), 4 the card's texts and colors (live preview), 5 account, 6 activate, then the QR to print.
// Every finished step is recorded on the lead, so Perkly sees where a sign-up stopped (/admin/leads).
// No QR to join until the business has paid: the server hides the join code until then.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import "../landing/landing.css";
import { Logo, PageLangs } from "../landing/landing-client";
import { Icon } from "../landing/visuals";
import { PassMock } from "../landing/products-carousel";
import { COPY, copyFor, waLink, type Lang } from "../landing/content";
import { LoyaltyCard } from "../../components/loyalty-card";
import { QrImage } from "../../components/qr";
import { KINDS, paletteOf, startDesign, type Kind } from "../../lib/start-design";
import { TILE, TILES, isAnyProgram, isSelfProgram, isTile, type Stage, type Tile } from "../../lib/leads";
import { formatMoney, type Program } from "../../lib/cashback";
import { isSimple, sampleFace } from "../../lib/programs";
import { normalizePhone } from "../../lib/phone";
import type { Design } from "../../lib/design";
import { errorText, translate } from "../../lib/i18n";
import { post } from "../../lib/api";
import { useRegion } from "../../components/region-context";
import { LAUNCH, withPrices, type Currency } from "../../lib/pricing";

export type StartBusiness = { id: string; name: string; joinCode: string | null; paid: boolean; canWork: boolean; status: string };

type Step = "contact" | "kind" | "card" | "design" | "account" | "pay" | "wait" | "done";
const STEPS = ["contact", "kind", "card", "design", "account", "pay"] as const;
/** The contact details from the first step and the choices after it, kept in this browser until the business exists. */
type LeadCard = { reward?: string; target?: number; pct?: number; palette?: Kind };
type Lead = { id: string; name: string; phone: string; biz: string; email: string; tile: Tile | null; program: Program | null; card?: LeadCard };
const LEAD_KEY = "perkly-start-lead";
function readLead(): Lead | null {
  try {
    const v = JSON.parse(localStorage.getItem(LEAD_KEY) ?? "null");
    return v && typeof v.id === "string" && typeof v.name === "string" && typeof v.phone === "string"
      ? { id: v.id, name: v.name, phone: v.phone, biz: String(v.biz ?? ""), email: String(v.email ?? ""), tile: isTile(v.tile) ? v.tile : null, program: isAnyProgram(v.program) ? v.program : null, card: cleanLeadCard(v.card) }
      : null;
  } catch { return null; }
}
function cleanLeadCard(v: unknown): LeadCard | undefined {
  if (!v || typeof v !== "object") return undefined;
  const c = v as Record<string, unknown>;
  return {
    reward: typeof c.reward === "string" ? c.reward.slice(0, 80) : undefined,
    target: Number.isInteger(c.target) ? (c.target as number) : undefined,
    pct: Number.isInteger(c.pct) ? (c.pct as number) : undefined,
    palette: (KINDS as readonly string[]).includes(c.palette as string) ? (c.palette as Kind) : undefined,
  };
}
function saveLead(l: Lead | null) {
  try { if (l) localStorage.setItem(LEAD_KEY, JSON.stringify(l)); else localStorage.removeItem(LEAD_KEY); } catch {}
}

const TILE_ICON: Record<Tile, string> = { cafe: "coffee", barber: "scissors", beauty: "star", library: "book", shop: "cart", studio: "users", garage: "wrench", other: "store" };
/** The example from the home page for a type of business (its reward and stamps), when there is one. */
const EXAMPLE_OF: Partial<Record<Tile, "cafe" | "barber" | "studio">> = { cafe: "cafe", barber: "barber", beauty: "studio", studio: "studio" };
type FieldName = "contact" | "business" | "phone" | "email";

const T = {
  he: {
    steps: ["פרטים", "העסק", "הכרטיס", "עיצוב", "חשבון", "הפעלה"],
    contactTitle: "בואו נכיר את העסק שלכם", contactIntro: "השאירו פרטים קצרים ונעזור לכם לבחור את הכרטיס המתאים.", contactName: "שם מלא", bizOrg: "שם העסק או הארגון", phone: "טלפון", phonePh: "050-1234567",
    emailOpt: "אימייל", optional: "(לא חובה)", contactNote: "נשתמש בפרטים כדי ליצור איתכם קשר בנוגע לפנייה שלכם.", privacyMore: "פרטים במדיניות הפרטיות",
    marketing: "אשמח לקבל מ־Perkly עדכונים והצעות (לא חובה)", contactNext: "המשך לבחירת הכרטיס", hello: "{name}, ",
    required: "שדה חובה", phoneBad: "מספר הטלפון לא נראה תקין. למשל: 050-1234567", emailBad: "כתובת האימייל לא נראית תקינה.",
    saveFail: "לא הצלחנו לשמור את הפרטים. בדקו את החיבור לאינטרנט ונסו שוב. מה שמילאתם נשאר בטופס.",
    kindTitle: "איזה עסק יש לכם?", kindIntro: "בוחרים תחום, ונראה לכם את הכרטיסים שמתאימים לו.",
    tiles: { cafe: "בית קפה / מסעדה", barber: "מספרה", beauty: "קליניקה / יופי", library: "ספרייה", shop: "חנות / סופרמרקט", studio: "סטודיו / כושר / בריכה", garage: "מוסך / שירות", other: "אחר" } as Record<Tile, string>,
    cardTitle: "איזה כרטיס מתאים לכם?", cardIntro: "אלה הכרטיסים שעסקים כמו שלכם בוחרים. בכולם: עיצוב שלכם, הצטרפות ב־QR, Apple Wallet ו־Google Wallet, עמדת עובד ולוח בקרה.",
    recommended: "מומלץ", choose: "בחרו בכרטיס זה", showAll: "הצג את כל סוגי הכרטיסים", showLess: "הצג רק את המומלצים", fits: "למי:",
    talkNote: "את הכרטיס הזה מתאימים יחד איתכם, לפי איך שאתם עובדים.", talkBtn: "בקשו שנחזור אליכם",
    designTitle: "מעצבים את הכרטיס", designIntro: "משנים ורואים מיד איך הכרטיס ייראה בטלפון של הלקוחות.",
    line: "הטקסט בכרטיס", pct: "אחוז שחוזר מכל קנייה", colors: "צבעים", logoNote: "את הלוגו מעלים בלוח הבקרה אחרי הפתיחה, או שולחים לנו בוואטסאפ ונעצב בשבילכם.",
    toAccount: "המשך לפתיחת חשבון", helpMe: "רוצה שנעזור לי?", back: "חזרה", helping: "שולחים…",
    helpDone: "קיבלנו. נחזור אליכם לטלפון שהשארתם, בהקדם.", helpFail: "לא הצלחנו לשלוח. אפשר לכתוב לנו בוואטסאפ במקום.",
    paletteNames: { cafe: "סגול", barber: "קרם", pizza: "אדום", icecream: "מנטה", studio: "לילה", bakery: "שוקולד", other: "כהה" } as Record<Kind, string>,
    lines: { stamps: "הטבה במתנה", cashback: "החזר מכל קנייה", club: "הנחה קבועה לחברי מועדון", pass: "כרטיסייה של 10 כניסות", appointments: "תזכורת לפני כל תור", service: "תזכורת לפני הטיפול הבא", attendance: "נוכחות ותזכורת תשלום", gift: "כרטיס מתנה לשימוש בעסק", coupon: "שובר הטבה לפעם אחת", events: "האירועים הקרובים שלנו", entry: "מנוי לבריכה ולמועדון" } as Partial<Record<Program, string>>,
    help: "נתקעת? כתבו לנו בוואטסאפ ונעזור", helpMsg: "היי, אני פותח/ת חשבון ב־Perkly וצריך/ה עזרה.",
    backBiz: "חזרה לפרטי העסק", showPw: "הצגה", hidePw: "הסתרה",
    login: "כבר יש לי חשבון", home: "לדף הבית",
    accountTitle: "פותחים חשבון", accountIntro: "כדי לשמור את הכרטיס של {biz} ולנהל אותו מכל מכשיר.", accountIntroPlain: "שלוש דקות, ואתם מוכנים לחותמת הראשונה.", createAccount: "פתיחת החשבון",
    name: "השם שלך", email: "אימייל", password: "סיסמה", passwordHint: "לפחות 8 תווים", code: "קוד הרשמה",
    agree: "בהמשך אני מאשר/ת את", terms: "תנאי השימוש", and: "ואת", privacy: "מדיניות הפרטיות",
    next: "המשך", working: "רגע…",
    bizTitle: "העסק שלך", branchName: "שם הסניף", branchNamePh: "למשל: סניף מרכז", branchAddress: "כתובת הסניף", branchAddressPh: "רחוב, מספר ועיר", bizIntro: "בוחרים סוג עסק, ואנחנו מכינים כרטיס מוכן. את העיצוב הסופי, עם הלוגו שלכם, נכין לכם אנחנו.",
    kind: "סוג העסק", bizName: "שם העסק", reward: "ההטבה", target: "חותמות להטבה", other: "אחר",
    preview: "כך הלקוחות יראו את הכרטיס", createBiz: "יצירת הכרטיס",
    payTitle: "14 ימים חינם", launchHint: "מבצע השקה ל־20 העסקים הראשונים: {$launch} לחודש, לתמיד. מקלידים בדף התשלום את הקוד", payIntro: "הכרטיס מוכן. מוסיפים אמצעי תשלום ומקבלים מיד את ה־QR לקופה.",
    today: "היום", todayAmount: "{$0}", chargeOn: "החל מ־{d}", cancelNote: "מבטלים לפני כן בלחיצה, ולא משלמים כלום.",
    plan: "מנוי Perkly", price: "{$m}", per: "לחודש", noSetup: "14 ימי ניסיון חינם. החיוב הראשון רק אחרי 14 ימים, ואם מבטלים לפני כן לא משלמים כלום. בלי דמי הקמה.",
    planPick: "בחירת מסלול", planMonthly: "חודשי, בלי התחייבות", planCommit: "התחייבות לשנה", commitPrice: "{$c}", commitNote: "{$c} לחודש, בחיוב חודשי, בהתחייבות ל־12 חודשים. בביטול לפני תום השנה ממשיכים לשלם עוד חודשיים (או עד סוף השנה, אם נשאר פחות). אחרי השנה המנוי ממשיך באותו מחיר, ואפשר לבטל.", thenCommit: ["Then {$c}/month", "אחר כך {$c} לחודש"] as [string, string], planYearly: "שנתי", yearlyPrice: "{$y}", yearlyPer: "לשנה",
    yearlyNote: "כ־{$ym} לחודש.", thenYearly: ["Then {$y}/year", "אחר כך {$y} לשנה"] as [string, string],
    features: ["לקוחות ללא הגבלה", "לוגו, תמונות וחותמת משלכם", "כרטיס ב־Apple Wallet וב־Google Wallet", "עמדת עובד והזמנת עובדים"],
    englishNote: { title: "דף התשלום באנגלית. מה כתוב שם?", rows: [["14 days free", "14 ימים חינם"], ["Due today {$0}", "היום משלמים {$0}"], ["Then {$m}/month", "אחר כך {$m} לחודש"], ["Start trial", "התחלת הניסיון (הכפתור בסוף)"]] },
    pay: "התחלת 14 ימי ניסיון", paying: "פותחים את דף התשלום…", secure: "התשלום מתבצע אצל Polar, ספק תשלומים מאובטח. פרטי האשראי לא מגיעים אלינו.",
    later: "בינתיים בחינם, עד 10 לקוחות",
    freeNote: "בלי מנוי אפשר לצרף עד 10 לקוחות. כדי להמשיך מעבר לזה, מפעילים מנוי עם 14 ימי ניסיון חינם.", activate: "הפעלת מנוי", billingOff: "התשלום באתר עדיין לא מופעל. כתבו לנו ל־support@perkly.shop ונפעיל לכם את החשבון.",
    payFail: "לא הצלחנו לפתוח את דף התשלום. נסו שוב.",
    waitTitle: "מאשרים את הפרטים…", waitText: "זה לוקח בדרך כלל כמה שניות.",
    waitSlow: "הפרטים התקבלו, והאישור מתעכב. רעננו את הדף בעוד דקה. אם זה נמשך, כתבו ל־support@perkly.shop.",
    doneTitle: "הכל מוכן. אפשר להתחיל!", doneIntro: "תלו את ה־QR ליד הקופה. לקוח סורק, נרשם בשנייה ומקבל כרטיס אישי.",
    scan: "סרקו והצטרפו לכרטיס", print: "הדפסת ה־QR", dashboard: "ללוח הבקרה", station: "פתיחת עמדת עובד",
    staffOnly: "החשבון שלך הוא חשבון עובד. כדי לפתוח עסק משלך, אפשר להמשיך כאן.",
    tip: "את העיצוב הסופי של הכרטיס, עם הלוגו שלכם, נכין לכם אנחנו. נחזור אליכם בוואטסאפ.", designNow: "לכתוב לנו עכשיו", designMsg: "היי, פתחתי את {name} ב־Perkly. הנה הלוגו שלנו לעיצוב הכרטיס:",
  },
  ar: {
    steps: ["التفاصيل", "المشروع", "البطاقة", "التصميم", "الحساب", "التفعيل"],
    contactTitle: "لنتعرّف على مشروعكم", contactIntro: "اتركوا تفاصيل قصيرة ونساعدكم في اختيار البطاقة المناسبة.", contactName: "الاسم الكامل", bizOrg: "اسم المشروع أو المؤسسة", phone: "الهاتف", phonePh: "050-1234567",
    emailOpt: "البريد الإلكتروني", optional: "(اختياري)", contactNote: "سنستخدم التفاصيل للتواصل معكم بخصوص طلبكم.", privacyMore: "التفاصيل في سياسة الخصوصية",
    marketing: "يسعدني تلقي تحديثات وعروض من Perkly (اختياري)", contactNext: "متابعة لاختيار البطاقة", hello: "{name}، ",
    required: "حقل إلزامي", phoneBad: "رقم الهاتف لا يبدو صحيحاً. مثلاً: 050-1234567", emailBad: "عنوان البريد الإلكتروني لا يبدو صحيحاً.",
    saveFail: "لم نتمكن من حفظ التفاصيل. تحققوا من الاتصال بالإنترنت وحاولوا مجدداً. ما كتبتموه بقي في النموذج.",
    kindTitle: "ما نوع مشروعكم؟", kindIntro: "اختاروا المجال ونعرض لكم البطاقات المناسبة له.",
    tiles: { cafe: "مقهى / مطعم", barber: "صالون حلاقة", beauty: "عيادة / تجميل", library: "مكتبة", shop: "متجر / سوبرماركت", studio: "استوديو / نادٍ رياضي / مسبح", garage: "كراج / خدمات", other: "آخر" } as Record<Tile, string>,
    cardTitle: "أي بطاقة تناسبكم؟", cardIntro: "هذه البطاقات التي تختارها مشاريع مثل مشروعكم. في جميعها: تصميمكم، انضمام عبر QR، Apple Wallet وGoogle Wallet، محطة موظف ولوحة تحكم.",
    recommended: "موصى بها", choose: "اختيار هذه البطاقة", showAll: "عرض كل أنواع البطاقات", showLess: "عرض الموصى بها فقط", fits: "لمن:",
    talkNote: "هذه البطاقة نجهّزها معكم حسب طريقة عملكم.", talkBtn: "اطلبوا أن نتواصل معكم",
    designTitle: "تصميم البطاقة", designIntro: "غيّروا وشاهدوا فوراً كيف ستبدو البطاقة في هواتف الزبائن.",
    line: "النص على البطاقة", pct: "النسبة المستردة من كل شراء", colors: "الألوان", logoNote: "الشعار يُرفع من لوحة التحكم بعد الفتح، أو أرسلوه لنا عبر واتساب ونصمم لكم.",
    toAccount: "متابعة لفتح الحساب", helpMe: "أريد مساعدة", back: "رجوع", helping: "نرسل…",
    helpDone: "وصلنا طلبكم. سنتواصل معكم على الهاتف الذي تركتموه قريباً.", helpFail: "لم نتمكن من الإرسال. يمكنكم مراسلتنا عبر واتساب بدلاً من ذلك.",
    paletteNames: { cafe: "بنفسجي", barber: "كريمي", pizza: "أحمر", icecream: "نعناعي", studio: "ليلي", bakery: "شوكولاتة", other: "داكن" } as Record<Kind, string>,
    lines: { stamps: "مكافأة مجانية", cashback: "استرداد من كل شراء", club: "خصم ثابت لأعضاء النادي", pass: "بطاقة 10 دخولات", appointments: "تذكير قبل كل موعد", service: "تذكير قبل الصيانة القادمة", attendance: "الحضور وتذكير الدفع", gift: "بطاقة هدية للاستخدام في المحل", coupon: "قسيمة لمرة واحدة", events: "فعالياتنا القادمة", entry: "اشتراك المسبح والنادي" } as Partial<Record<Program, string>>,
    help: "تعثّرت؟ راسلنا على واتساب ونساعدك", helpMsg: "مرحباً، أفتح حساباً في Perkly وأحتاج مساعدة.",
    backBiz: "رجوع إلى تفاصيل المشروع", showPw: "إظهار", hidePw: "إخفاء",
    login: "لدي حساب", home: "الصفحة الرئيسية",
    accountTitle: "إنشاء حساب", accountIntro: "لحفظ بطاقة {biz} وإدارتها من أي جهاز.", accountIntroPlain: "ثلاث دقائق وتكونون جاهزين للختم الأول.", createAccount: "إنشاء الحساب",
    name: "اسمك", email: "البريد الإلكتروني", password: "كلمة المرور", passwordHint: "8 أحرف على الأقل", code: "رمز التسجيل",
    agree: "بالمتابعة أوافق على", terms: "شروط الاستخدام", and: "و", privacy: "سياسة الخصوصية",
    next: "متابعة", working: "لحظة…",
    bizTitle: "مشروعك", branchName: "اسم الفرع", branchNamePh: "مثلاً: الفرع الرئيسي", branchAddress: "عنوان الفرع", branchAddressPh: "الشارع والرقم والمدينة", bizIntro: "اختاروا نوع المشروع ونجهّز لكم بطاقة جاهزة. التصميم النهائي مع شعاركم نجهّزه لكم نحن.",
    kind: "نوع المشروع", bizName: "اسم المشروع", reward: "المكافأة", target: "أختام للمكافأة", other: "آخر",
    preview: "هكذا يرى الزبائن البطاقة", createBiz: "إنشاء البطاقة",
    payTitle: "14 يوماً مجاناً", launchHint: "عرض الإطلاق لأول 20 مشروعاً: {$launch} شهرياً للأبد. اكتبوا في صفحة الدفع الرمز", payIntro: "البطاقة جاهزة. أضيفوا وسيلة دفع واحصلوا فوراً على رمز QR للصندوق.",
    today: "اليوم", todayAmount: "{$0}", chargeOn: "ابتداءً من {d}", cancelNote: "ألغوا قبل ذلك بنقرة ولن تدفعوا شيئاً.",
    plan: "اشتراك Perkly", price: "{$m}", per: "شهرياً", noSetup: "تجربة مجانية لمدة 14 يوماً. أول دفعة بعد 14 يوماً فقط، وإن ألغيتم قبل ذلك لا تدفعون شيئاً. بدون رسوم تأسيس.",
    planPick: "اختيار الخطة", planMonthly: "شهري، بدون التزام", planCommit: "التزام لسنة", commitPrice: "{$c}", commitNote: "{$c} شهرياً، بدفع شهري، مع التزام لمدة 12 شهراً. عند الإلغاء قبل نهاية السنة يستمر الدفع شهرين إضافيين (أو حتى نهاية السنة إن بقي أقل). بعد السنة يستمر الاشتراك بنفس السعر ويمكن الإلغاء.", thenCommit: ["Then {$c}/month", "بعد ذلك {$c} شهرياً"] as [string, string], planYearly: "سنوي", yearlyPrice: "{$y}", yearlyPer: "سنوياً",
    yearlyNote: "حوالي {$ym} شهرياً.", thenYearly: ["Then {$y}/year", "بعدها {$y} سنوياً"] as [string, string],
    features: ["زبائن بلا حدود", "الشعار والصور والختم الخاص بكم", "بطاقة في Apple Wallet وGoogle Wallet", "محطة موظف ودعوة موظفين"],
    englishNote: { title: "صفحة الدفع بالإنجليزية. ماذا يعني المكتوب؟", rows: [["14 days free", "14 يوماً مجاناً"], ["Due today {$0}", "تدفعون اليوم {$0}"], ["Then {$m}/month", "بعدها {$m} شهرياً"], ["Start trial", "بدء التجربة (الزر في الأسفل)"]] },
    pay: "ابدأوا تجربة 14 يوماً", paying: "نفتح صفحة الدفع…", secure: "الدفع يتم عبر Polar، مزود دفع آمن. تفاصيل البطاقة لا تصل إلينا.",
    later: "مجاناً حالياً، حتى 10 زبائن",
    freeNote: "بدون اشتراك يمكن إضافة حتى 10 زبائن. للمتابعة بعد ذلك فعّلوا الاشتراك مع تجربة مجانية لمدة 14 يوماً.", activate: "تفعيل الاشتراك", billingOff: "الدفع في الموقع غير مفعّل بعد. راسلونا على support@perkly.shop وسنفعّل حسابكم.",
    payFail: "لم نتمكن من فتح صفحة الدفع. حاولوا مجدداً.",
    waitTitle: "نؤكد الدفع…", waitText: "يستغرق ذلك عادة بضع ثوانٍ.",
    waitSlow: "تم استلام الدفع والتأكيد يتأخر. حدّثوا الصفحة بعد دقيقة. إن استمر ذلك راسلونا على support@perkly.shop.",
    doneTitle: "كل شيء جاهز. لنبدأ!", doneIntro: "علّقوا رمز QR بجانب الصندوق. الزبون يمسح، يسجل بثانية ويحصل على بطاقة شخصية.",
    scan: "امسحوا وانضموا للبطاقة", print: "طباعة رمز QR", dashboard: "إلى لوحة التحكم", station: "فتح محطة الموظف",
    staffOnly: "حسابك حساب موظف. لفتح مشروع خاص بك، تابع هنا.",
    tip: "سنجهّز لكم التصميم النهائي للبطاقة مع شعاركم. سنتواصل معكم عبر واتساب.", designNow: "راسلونا الآن", designMsg: "مرحباً، فتحت {name} في Perkly. هذا شعارنا لتصميم البطاقة:",
  },
  en: {
    steps: ["Details", "Business", "Card", "Design", "Account", "Activate"],
    contactTitle: "Let's get to know your business", contactIntro: "Leave a few details and we'll help you choose the right card.", contactName: "Full name", bizOrg: "Business or organization name", phone: "Phone", phonePh: "050-1234567",
    emailOpt: "Email", optional: "(optional)", contactNote: "We'll use these details to contact you about your request.", privacyMore: "More in the privacy policy",
    marketing: "Send me updates and offers from Perkly (optional)", contactNext: "Continue to choosing a card", hello: "{name}, ",
    required: "Required", phoneBad: "That phone number doesn't look right. For example: 050-1234567", emailBad: "That email address doesn't look right.",
    saveFail: "We couldn't save your details. Check your connection and try again. What you typed is still in the form.",
    kindTitle: "What kind of business do you have?", kindIntro: "Pick your field and we'll show you the cards that suit it.",
    tiles: { cafe: "Café / restaurant", barber: "Barber", beauty: "Clinic / beauty", library: "Library", shop: "Shop / supermarket", studio: "Studio / gym / pool", garage: "Garage / service", other: "Other" } as Record<Tile, string>,
    cardTitle: "Which card fits you?", cardIntro: "These are the cards businesses like yours choose. All of them come with your design, QR sign-up, Apple Wallet and Google Wallet, a staff station and a dashboard.",
    recommended: "Recommended", choose: "Choose this card", showAll: "Show all card types", showLess: "Show only the recommended", fits: "For:",
    talkNote: "We set this card up together with you, to fit the way you work.", talkBtn: "Ask us to get back to you",
    designTitle: "Design your card", designIntro: "Change things and see right away how the card will look on your customers' phones.",
    line: "Text on the card", pct: "Percent back on every purchase", colors: "Colors", logoNote: "You upload your logo in the dashboard after opening, or send it to us on WhatsApp and we'll design it for you.",
    toAccount: "Continue to create an account", helpMe: "I'd like help", back: "Back", helping: "Sending…",
    helpDone: "Got it. We'll call you back on the phone you left, soon.", helpFail: "We couldn't send that. You can message us on WhatsApp instead.",
    paletteNames: { cafe: "Purple", barber: "Cream", pizza: "Red", icecream: "Mint", studio: "Night", bakery: "Chocolate", other: "Dark" } as Record<Kind, string>,
    lines: { stamps: "A free reward", cashback: "Cash back on every purchase", club: "A fixed discount for members", pass: "A 10-entry pass", appointments: "A reminder before every appointment", service: "A reminder before the next service", attendance: "Attendance and payment reminders", gift: "A gift card to use with us", coupon: "A one-time voucher", events: "Our upcoming events", entry: "Pool and club membership" } as Partial<Record<Program, string>>,
    help: "Stuck? Message us on WhatsApp and we'll help", helpMsg: "Hi, I'm opening an account on Perkly and need help.",
    backBiz: "Back to business details", showPw: "Show", hidePw: "Hide",
    login: "I have an account", home: "Home",
    accountTitle: "Create your account", accountIntro: "To save the {biz} card and manage it from any device.", accountIntroPlain: "Three minutes and you're ready for the first stamp.", createAccount: "Create account",
    name: "Your name", email: "Email", password: "Password", passwordHint: "At least 8 characters", code: "Sign-up code",
    agree: "By continuing I accept the", terms: "terms of use", and: "and the", privacy: "privacy policy",
    next: "Continue", working: "One moment…",
    bizTitle: "Your business", branchName: "Branch name", branchNamePh: "e.g. Main branch", branchAddress: "Branch address", branchAddressPh: "Street, number and city", bizIntro: "Pick your type of business, and we'll prepare a ready card. We'll make the final design, with your logo, for you.",
    kind: "Type of business", bizName: "Business name", reward: "Reward", target: "Stamps for a reward", other: "Other",
    preview: "What your customers will see", createBiz: "Create my card",
    payTitle: "14 days free", launchHint: "Launch offer for the first 20 businesses: {$launch} a month, for good. On the payment page, type the code", payIntro: "Your card is ready. Add a payment method and get your QR code for the counter right away.",
    today: "Today", todayAmount: "{$0}", chargeOn: "From {d}", cancelNote: "Cancel before then in one click and pay nothing.",
    plan: "Perkly subscription", price: "{$m}", per: "a month", noSetup: "14-day free trial. You're first charged after 14 days, and if you cancel before then you pay nothing. No setup fee.",
    planPick: "Choose a plan", planMonthly: "Monthly, no commitment", planCommit: "One-year commitment", commitPrice: "{$c}", commitNote: "{$c} a month, charged monthly, committed for 12 months. Cancel before the year ends and you pay two more months (or until the year ends, if less is left). After the year it continues at the same price, and you can cancel.", thenCommit: ["Then {$c}/month", "Then {$c} a month"] as [string, string], planYearly: "Yearly", yearlyPrice: "{$y}", yearlyPer: "a year",
    yearlyNote: "About {$ym} a month.", thenYearly: ["Then {$y}/year", "Then {$y} a year"] as [string, string],
    features: ["Unlimited customers", "Your own logo, images and stamp", "Cards in Apple Wallet and Google Wallet", "Staff station and team invites"],
    englishNote: null,
    pay: "Start the 14-day trial", paying: "Opening the payment page…", secure: "Payment is handled by Polar, a secure payment provider. Your card details never reach us.",
    later: "Free for now, up to 10 customers",
    freeNote: "Without a subscription you can add up to 10 customers. To go beyond that, activate a subscription with a 14-day free trial.", activate: "Activate subscription", billingOff: "Online payment isn't switched on yet. Email support@perkly.shop and we'll activate your account.",
    payFail: "We couldn't open the payment page. Please try again.",
    waitTitle: "Confirming your payment…", waitText: "This usually takes a few seconds.",
    waitSlow: "Your payment went through and the confirmation is running late. Refresh in a minute. If it continues, email support@perkly.shop.",
    doneTitle: "All set. Let's start!", doneIntro: "Put the QR code by the register. A customer scans, signs up in seconds and gets a personal card.",
    scan: "Scan to join our card", print: "Print the QR code", dashboard: "Go to dashboard", station: "Open the staff station",
    staffOnly: "Your account is a staff account. To open a business of your own, continue here.",
    tip: "We'll prepare your card's final design, with your logo, for you. We'll be in touch on WhatsApp.", designNow: "Message us now", designMsg: "Hi, I just opened {name} on Perkly. Here is our logo for the card design:",
  },
};

const noSubscribe = () => () => {};
function readLang(): Lang {
  try {
    const q = new URLSearchParams(window.location.search).get("lang");
    if (q === "he" || q === "ar" || q === "en") return q;
    const saved = localStorage.getItem("perkly-language");
    if (saved === "ar" || saved === "en") return saved;
  } catch {}
  return "he";
}

function firstStep(signedIn: boolean, business: StartBusiness | null, billingOn: boolean, paidReturn: boolean): Step {
  // A new visitor starts with their contact details; a signed-in owner without a business, with the type of business.
  if (!signedIn) return "contact";
  if (!business) return "kind";
  if (business.paid) return "done";
  if (paidReturn) return "wait";
  return billingOn || !business.canWork ? "pay" : "done";
}

/** The date this many days from now, as "20 November" (outside render, which must stay pure). */
function dateInDays(days: number, locale: string): string {
  return new Date(Date.now() + days * 86_400_000).toLocaleDateString(locale, { day: "numeric", month: "long" });
}

export default function StartFlow({ signedIn, userName, needsCode, business: initialBusiness, isStaffOnly, billingOn, yearlyOn = false, commitOn = false, paidReturn, currency = "ILS" }: {
  signedIn: boolean; userName: string; needsCode: boolean; business: StartBusiness | null; isStaffOnly: boolean; billingOn: boolean; yearlyOn?: boolean;
  /** The one-year commitment plan ({$c} a month) can be sold. */
  commitOn?: boolean; paidReturn: boolean;
  /** The business's currency, or the visitor's market before there is a business. */
  currency?: Currency;
}) {
  const region = useRegion();
  // Where the one-year commitment ({$c} a month) is sold, it is the plan picked to start with.
  const [plan, setPlan] = useState<"monthly" | "yearly" | "commit">(commitOn ? "commit" : "monthly");
  // The plans on offer: the one-year commitment where it is sold, monthly, and the yearly plan where it is sold.
  const offered = (["commit", "monthly", "yearly"] as const).filter((p) => p === "monthly" || (p === "commit" ? commitOn : yearlyOn));
  // Coming from a plan on the home page's pricing (?plan=commit, monthly or yearly): start on that plan.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("plan");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the browser after hydration (the server can't see it)
    if ((q === "yearly" && yearlyOn) || (q === "commit" && commitOn) || q === "monthly") setPlan(q);
  }, [yearlyOn, commitOn]);
  // Abroad: English only. In Israel: Hebrew, or English when picked.
  const picked = useSyncExternalStore(noSubscribe, region.intl ? () => "en" as Lang : readLang, () => region.lang as Lang);
  const lang: Lang = region.intl ? "en" : picked;
  const t = withPrices(T[lang], currency, lang);
  const tr = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);
  const dir = lang === "en" ? "ltr" : "rtl";

  const [step, setStep] = useState<Step>(() => firstStep(signedIn, initialBusiness, billingOn, paidReturn));
  const [business, setBusiness] = useState<StartBusiness | null>(initialBusiness);
  const [authed, setAuthed] = useState(signedIn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The choices of steps 2 to 4: the type of business, the card type, and the card's texts and colors.
  const [tile, setTile] = useState<Tile | null>(null);
  const [program, setProgram] = useState<Program | null>(null);
  const [showAll, setShowAll] = useState(false);
  const exKey = tile ? EXAMPLE_OF[tile] : undefined;
  const ex = exKey ? COPY[lang].examples.list.find((e) => e.key === exKey) ?? null : null;
  const [bizName, setBizName] = useState("");
  const [reward, setReward] = useState("");
  const [rewardEdited, setRewardEdited] = useState(false);
  const [target, setTarget] = useState(10);
  const [pct, setPct] = useState(3);
  const [palette, setPalette] = useState<Kind | null>(null);
  const designKind: Kind = tile ? TILE[tile].design : "other";
  // The contact details given first (saved as a lead); a visitor who comes back continues where they stopped.
  const [lead, setLead] = useState<Lead | null>(null);
  useEffect(() => {
    const l = readLead();
    if (!l) return;
    // Read from this browser after mount (not available on the server).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLead(l);
    setBizName((b) => b || l.biz);
    if (l.tile) setTile(l.tile);
    if (l.program && isSelfProgram(l.program)) setProgram(l.program);
    // The card as they left it.
    if (l.card?.reward) { setReward(l.card.reward); setRewardEdited(true); }
    if (l.card?.target) setTarget(l.card.target);
    if (l.card?.pct) setPct(l.card.pct);
    if (l.card?.palette) setPalette(l.card.palette);
    setStep((s) => (s !== "contact" ? s : !l.tile ? "kind" : l.program && isSelfProgram(l.program) ? "design" : "card"));
  }, []);
  const suggestedReward = program === "stamps" || !program
    ? (ex ? ex.reward.charAt(0).toUpperCase() + ex.reward.slice(1) : t.lines.stamps ?? "")
    : t.lines[program] ?? "";
  const shownReward = rewardEdited ? reward : suggestedReward;
  const shownName = bizName.trim() || lead?.biz || (ex?.name ?? t.bizName);
  const design = useMemo(
    () => startDesign(designKind, shownName, shownReward, lang, { palette: palette ?? undefined, icon: tile ? TILE[tile].icon : undefined }),
    [designKind, shownName, shownReward, lang, palette, tile],
  );
  const products = useMemo(() => copyFor(lang, currency).products, [lang, currency]);

  // Live card for the payment step, read from the server once the business exists.
  const [liveDesign, setLiveDesign] = useState<Design | null>(null);
  const [liveTarget, setLiveTarget] = useState(10);
  const [slow, setSlow] = useState(false);
  const [showPw, setShowPw] = useState(false);
  // Field errors of the first step, shown under each field.
  const [fieldErr, setFieldErr] = useState<Partial<Record<FieldName, string>>>({});
  const contactForm = useRef<HTMLFormElement>(null);
  // One id per contact form: a retry after a lost answer, or a second click, updates the same lead.
  const requestId = useRef<string | null>(null);
  const sending = useRef(false);
  const [help, setHelp] = useState<"" | "sending" | "done" | "error">("");

  useEffect(() => {
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);
  // A new step starts without the previous step's error (adjusted while rendering).
  const [errorStep, setErrorStep] = useState(step);
  if (errorStep !== step) { setErrorStep(step); setError(""); setHelp(""); }

  // Load the business (card, join code, access) for the payment, waiting and done steps.
  useEffect(() => {
    if (!business || !["pay", "wait", "done"].includes(step)) return;
    let stop = false;
    let tries = 0;
    async function load() {
      try {
        const r = await fetch(`/api/loyalty?business=${encodeURIComponent(business!.id)}`, { credentials: "same-origin" });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const data: any = await r.json();
        if (stop || !data?.business) return;
        setLiveDesign(data.design ?? null);
        setLiveTarget(data.business.target ?? 10);
        const ok = !!data.access?.ok;
        // No "free" part means a subscription (or free access) covers the business.
        const paidNow = ok && !data.access.free;
        setBusiness((b) => (b ? { ...b, joinCode: data.business.join_code ?? null, canWork: ok, paid: b.paid || paidNow } : b));
        if (step === "wait") {
          if (paidNow && data.business.join_code) { setStep("done"); return; }
          tries += 1;
          if (tries > 24) { setSlow(true); return; }
          setTimeout(load, 2500);
        }
      } catch {
        if (step === "wait" && !stop) setTimeout(load, 4000);
      }
    }
    load();
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, business?.id]);

  // The card being designed is kept in this browser, so a visitor who leaves and comes back finds it as they left it.
  useEffect(() => {
    if (step !== "design") return;
    const l = readLead();
    if (!l) return;
    saveLead({ ...l, biz: bizName.trim() || l.biz, card: { reward: rewardEdited ? reward : undefined, target, pct, palette: palette ?? undefined } });
  }, [step, bizName, reward, rewardEdited, target, pct, palette]);

  /** The card the visitor designed, for Perkly's follow-up. */
  const cardSummary = () => ({ reward: shownReward.trim(), target: program === "stamps" ? target : undefined, pct: program === "cashback" ? pct : undefined, palette: palette ?? designKind });
  /** Records a finished step on the lead (best effort: a sign-up never waits for or fails on it). */
  function track(stage: Stage, extra: { kind?: Tile; program?: Program; card?: object } = {}) {
    if (!lead) return;
    void post("/api/lead", { source: "start", action: "stage", id: lead.id, stage, ...extra });
  }
  function remember(patch: Partial<Lead>) {
    setLead((l) => {
      if (!l) return l;
      const next = { ...l, card: readLead()?.card ?? l.card, ...patch };
      saveLead(next);
      return next;
    });
  }

  /** Creates the business with its starting card, then moves on to activation. */
  async function createBusiness(): Promise<boolean> {
    const name = bizName.trim();
    const rewardText = shownReward.trim();
    const p = program && isSelfProgram(program) ? program : "stamps";
    // The server builds the starting card for this type of business; the first branch is named after the business.
    const created = await post<{ id: string }>("/api/loyalty", {
      action: "create_business", name, reward: rewardText, target: p === "stamps" ? target : 10, color: design.colors.bg, rewardMode: "bank",
      kind: designKind, palette: palette ?? undefined, icon: tile ? TILE[tile].icon : undefined, program: p,
      cashbackBp: p === "cashback" ? pct * 100 : undefined, lang, branchName: name, lead: lead?.id,
    });
    if (!created.ok) { setError(errorText(lang, created.code)); return false; }
    const id = created.data.id;
    saveLead(null);
    setBusiness({ id, name, joinCode: null, paid: false, canWork: false, status: "none" });
    setStep("pay");
    return true;
  }

  function pickTile(k: Tile) {
    if (k !== tile) {
      setTile(k);
      setProgram(null);
      setRewardEdited(false);
      setPalette(null);
      setShowAll(false);
      const e2 = EXAMPLE_OF[k] ? COPY[lang].examples.list.find((e) => e.key === EXAMPLE_OF[k]) : null;
      setTarget(e2?.target ?? 10);
    }
    remember(k === tile ? { tile: k } : { tile: k, program: null, card: undefined });
    track("kind", { kind: k });
    setStep("card");
  }

  function pickProgram(p: Program) {
    if (p !== program) { setProgram(p); setRewardEdited(false); }
    remember(p === program ? { program: p } : { program: p, card: undefined });
    track("card", { kind: tile ?? undefined, program: p });
    setStep("design");
  }

  /** "I'd like help": recorded on the lead (Perkly gets an email), so Perkly calls back. Never a message to the visitor. */
  async function askHelp(p?: Program) {
    if (!lead || help === "sending") return;
    setHelp("sending");
    const r = await post("/api/lead", { source: "start", action: "help", id: lead.id, kind: tile ?? undefined, program: p ?? program ?? undefined, card: step === "design" ? cardSummary() : undefined });
    setHelp(r.ok ? "done" : "error");
  }

  async function submitDesign(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!bizName.trim() || !shownReward.trim()) { setError(errorText(lang, "bad_details")); return; }
    setError("");
    track("design", { kind: tile ?? undefined, program: program ?? undefined, card: cardSummary() });
    remember({ biz: bizName.trim() });
    // Not signed in yet: the details wait here until the account exists.
    if (!authed) { setStep("account"); return; }
    setBusy(true);
    await createBusiness();
    setBusy(false);
  }

  /** The first step: name, business and phone (email optional), saved before moving on, so a sign-up that stops can be followed up. */
  async function submitContact(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending.current) return;
    const f = new FormData(e.currentTarget);
    const name = String(f.get("contact") ?? "").trim();
    const biz = String(f.get("business") ?? "").trim();
    const phone = String(f.get("phone") ?? "").trim();
    const email = String(f.get("email") ?? "").trim();
    const marketing = f.get("marketing") === "on";
    // Checked here first, and again on the server.
    const errs: Partial<Record<FieldName, string>> = {};
    if (!name) errs.contact = t.required;
    if (!biz) errs.business = t.required;
    if (!phone) errs.phone = t.required;
    else if (!normalizePhone(phone)) errs.phone = t.phoneBad;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errs.email = t.emailBad;
    setFieldErr(errs);
    setError("");
    const first = (["contact", "business", "phone", "email"] as FieldName[]).find((k) => errs[k]);
    if (first) { contactForm.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus(); return; }
    sending.current = true;
    setBusy(true);
    requestId.current ??= crypto.randomUUID();
    const r = await post<{ id: string }>("/api/lead", { source: "start", id: lead?.id, requestId: requestId.current, contact: name, phone, business: biz, email: email || undefined, marketing, lang });
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      const fields = (r.data as { fields?: Record<string, string> } | undefined)?.fields;
      if (r.code === "bad_details" && fields) {
        setFieldErr({ contact: fields.contact ? t.required : undefined, business: fields.business ? t.required : undefined, phone: fields.phone ? t.phoneBad : undefined, email: fields.email ? t.emailBad : undefined });
        return;
      }
      setError(r.code === "rate_limited" ? errorText(lang, r.code) : t.saveFail);
      return;
    }
    const l: Lead = { id: r.data.id, name, phone, biz, email, tile: lead?.tile ?? null, program: lead?.program ?? null };
    saveLead(l);
    setLead(l);
    setBizName((b) => b || biz);
    setStep(l.tile ? "card" : "kind");
  }

  async function submitAccount(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    const r = await post("/api/auth", { action: "signup", name: f.get("name"), email: f.get("email"), password: f.get("password"), signupCode: f.get("signupCode") || undefined });
    if (!r.ok) { setBusy(false); setError(errorText(lang, r.code)); return; }
    setAuthed(true);
    track("account");
    // The phone from the first step becomes the account's contact phone.
    if (lead?.phone) await post("/api/auth", { action: "set_phone", phone: lead.phone });
    // The account exists; if the business fails, the owner fixes it on the design step (still signed in).
    if (!(await createBusiness())) setStep("design");
    setBusy(false);
  }

  async function pay() {
    if (!business || busy) return;
    setBusy(true);
    setError("");
    const r = await post<{ url: string }>("/api/billing/checkout", { business: business.id, from: "start", plan: offered.includes(plan) ? plan : "monthly" });
    if (r.ok && r.data.url) { window.location.assign(r.data.url); return; }
    setBusy(false);
    setError(r.ok ? t.payFail : r.code === "billing_off" ? t.billingOff : t.payFail);
  }

  const err = (name: FieldName) => (fieldErr[name] ? <span id={`${name}-err`} className="su-err">{fieldErr[name]}</span> : null);
  const aria = (name: FieldName) => ({ "aria-invalid": fieldErr[name] ? true : undefined, "aria-describedby": fieldErr[name] ? `${name}-err` : undefined });
  const current = step === "done" ? STEPS.length : STEPS.indexOf(step === "wait" ? "pay" : step);
  const chargeDate = dateInDays(14, lang === "he" ? "he-IL" : lang === "ar" ? "ar" : "en-GB");
  // The server has no window: render without the link first, then fill it in after hydration (a mismatch otherwise).
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const joinUrl = business?.joinCode && origin ? `${origin}/join/${business.joinCode}` : "";

  return (
    <div className="lp su st" lang={lang} dir={dir}>
      <header className="lp-header st-noprint">
        <div className="lp-wrap lp-header-row">
          <a href={lang === "he" ? "/" : `/${lang}`} className="lp-home-link"><Logo label="Perkly" /></a>
          {!authed ? <a href={`/login?next=/start`} className="lp-login">{t.login}</a> : <a href="/" className="lp-login">{t.dashboard}</a>}
        </div>
      </header>
      <main className="lp-main lp-wrap su-main">
        {/* Before signing in: the language of the sign-up (Hebrew, Arabic, English). */}
        {!authed && <p className="page-langs-row st-noprint"><PageLangs lang={lang} path="/start" label="Language / שפה / اللغة" /></p>}
        <ol className="st-steps st-noprint" aria-label="steps">
          {STEPS.map((s, i) => (
            <li key={s} className={i < current ? "is-done" : i === current ? "is-current" : ""} aria-current={i === current ? "step" : undefined}>
              <span className="st-dot" aria-hidden="true">{i < current ? <Icon name="check" size={14} stroke={3} /> : i + 1}</span>
              <span className="st-label">{t.steps[i]}</span>
            </li>
          ))}
        </ol>
        {step === "contact" && (
          <form ref={contactForm} className="su-card st-narrow" onSubmit={submitContact} noValidate>
            <h1 ref={headingRef} tabIndex={-1} className="lp-h2">{t.contactTitle}</h1>
            <p className="lp-body">{t.contactIntro}</p>
            <label className="su-field">{t.contactName}
              <input name="contact" required maxLength={80} autoComplete="name" defaultValue={lead?.name} {...aria("contact")} />
              {err("contact")}
            </label>
            <label className="su-field">{t.bizOrg}
              <input name="business" required maxLength={80} autoComplete="organization" defaultValue={lead?.biz} {...aria("business")} />
              {err("business")}
            </label>
            <label className="su-field">{t.phone}
              <input name="phone" type="tel" required maxLength={20} autoComplete="tel" inputMode="tel" dir="ltr" placeholder={t.phonePh} defaultValue={lead?.phone} {...aria("phone")} />
              {err("phone")}
            </label>
            <label className="su-field"><span>{t.emailOpt} <span className="su-opt">{t.optional}</span></span>
              <input name="email" type="email" maxLength={200} autoComplete="email" inputMode="email" dir="ltr" defaultValue={lead?.email} {...aria("email")} />
              {err("email")}
            </label>
            <label className="su-check"><input type="checkbox" name="marketing" /><span>{t.marketing}</span></label>
            <p className="su-opt">{t.contactNote} <a href="/privacy" target="_blank" rel="noopener">{t.privacyMore}</a>.</p>
            {error && <p className="su-summary" role="alert">{error}</p>}
            <button className="lp-btn lp-btn-primary lp-btn-lg lp-btn-wide" disabled={busy} aria-busy={busy}>
              {busy ? t.working : t.contactNext}{!busy && <Icon name={dir === "rtl" ? "arrowLeft" : "arrowRight"} size={20} stroke={2.4} />}
            </button>
            <p className="su-opt st-center"><a href="/login?next=/start">{t.login}</a></p>
          </form>
        )}

        {step === "kind" && (
          <section className="su-card" aria-labelledby="st-kind">
            {!authed && <BackButton label={t.back} dir={dir} onClick={() => setStep("contact")} />}
            <h1 id="st-kind" ref={headingRef} tabIndex={-1} className="lp-h2">{(lead?.name || userName) && !isStaffOnly ? t.hello.replace("{name}", (lead?.name || userName).split(" ")[0]) : ""}{t.kindTitle}</h1>
            {isStaffOnly && <p className="su-kit">{t.staffOnly}</p>}
            <p className="lp-body">{t.kindIntro}</p>
            <ul className="st-tiles">
              {TILES.map((k) => (
                <li key={k}>
                  <button type="button" className="st-tile" aria-pressed={tile === k} onClick={() => pickTile(k)}>
                    <span className="st-tile-icon" aria-hidden="true"><Icon name={TILE_ICON[k]} size={24} /></span>
                    <span>{t.tiles[k]}</span>
                    {tile === k && <Icon name="check" size={18} stroke={3} />}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {step === "card" && tile && (
          <section className="su-card" aria-labelledby="st-card">
            <BackButton label={t.back} dir={dir} onClick={() => setStep("kind")} />
            <h1 id="st-card" ref={headingRef} tabIndex={-1} className="lp-h2">{t.cardTitle}</h1>
            <p className="lp-body">{t.cardIntro}</p>
            <ul className="st-cards">
              {[...TILE[tile].cards, ...(showAll ? products.items.map((i) => i.key as Program).filter((k) => !TILE[tile].cards.includes(k)) : [])].map((k) => {
                const item = products.items.find((i) => i.key === k);
                if (!item) return null;
                const rec = TILE[tile].cards.includes(k);
                const self = isSelfProgram(k);
                return (
                  <li key={k} className={"st-cardopt" + (program === k ? " is-on" : "")}>
                    <PassMock item={item} labels={{ forLabel: products.forLabel, memberLabel: products.memberLabel, member: products.member, prev: "", next: "", scrollHint: "" }} />
                    <h2 className="lp-h3">{item.name}{rec && <span className="st-rec">{t.recommended}</span>}</h2>
                    <p className="lp-small">{item.text}</p>
                    <p className="su-opt">{t.fits} {item.fits}</p>
                    {self ? (
                      <button type="button" className="lp-btn lp-btn-primary lp-btn-wide" onClick={() => pickProgram(k)} aria-label={`${t.choose}: ${item.name}`}>{t.choose}</button>
                    ) : (
                      <>
                        <p className="su-opt">{t.talkNote}</p>
                        {lead ? (
                          <button type="button" className="lp-btn lp-btn-dark lp-btn-wide" onClick={() => askHelp(k)} disabled={help === "sending" || help === "done"}>{help === "sending" ? t.helping : t.talkBtn}</button>
                        ) : (
                          <a className="lp-btn lp-btn-dark lp-btn-wide" href={waLink(t.helpMsg)} target="_blank" rel="noopener noreferrer">{t.talkBtn}</a>
                        )}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            <HelpStatus state={help} t={t} />
            <button type="button" className="st-later st-showall" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>{showAll ? t.showLess : t.showAll}</button>
          </section>
        )}

        {step === "design" && (
          <div className="st-grid">
            <form className="su-card" onSubmit={submitDesign}>
              <BackButton label={t.back} dir={dir} onClick={() => setStep(tile ? "card" : "kind")} />
              <h1 ref={headingRef} tabIndex={-1} className="lp-h2">{t.designTitle}</h1>
              <p className="lp-body">{t.designIntro}</p>
              <label className="su-field">{t.bizName}<input value={bizName} onChange={(e) => setBizName(e.target.value)} required maxLength={40} placeholder={ex?.name ?? ""} autoComplete="organization" /></label>
              <div className="su-row">
                <label className="su-field">{program === "stamps" || !program ? t.reward : t.line}<input value={shownReward} onChange={(e) => { setRewardEdited(true); setReward(e.target.value); }} required maxLength={80} /></label>
                {(program === "stamps" || !program) && (
                  <label className="su-field">{t.target}
                    <select value={target} onChange={(e) => setTarget(Number(e.target.value))}>
                      {[4, 5, 6, 7, 8, 9, 10, 12, 15].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                )}
                {program === "cashback" && (
                  <label className="su-field">{t.pct}
                    <select value={pct} onChange={(e) => setPct(Number(e.target.value))}>
                      {[1, 2, 3, 4, 5, 7, 10].map((n) => <option key={n} value={n}>{n}%</option>)}
                    </select>
                  </label>
                )}
              </div>
              <fieldset className="st-swatches">
                <legend className="su-field">{t.colors}</legend>
                {KINDS.map((k) => {
                  const th = paletteOf(k);
                  const on = (palette ?? designKind) === k;
                  return (
                    <button key={k} type="button" aria-pressed={on} aria-label={t.paletteNames[k]} title={t.paletteNames[k]} onClick={() => setPalette(k)}
                      style={{ background: th.bg, color: th.stamp }}>
                      <span aria-hidden="true" style={{ background: th.stamp }} />
                    </button>
                  );
                })}
              </fieldset>
              <p className="su-opt">{t.logoNote}</p>
              {error && <p className="su-summary" role="alert">{error}</p>}
              <button className="lp-btn lp-btn-primary lp-btn-lg lp-btn-wide" disabled={busy} aria-busy={busy}>{busy ? t.working : authed ? t.createBiz : t.toAccount}</button>
              {lead && <button type="button" className="lp-btn lp-btn-ghost lp-btn-wide" onClick={() => askHelp()} disabled={help === "sending" || help === "done"}>{help === "sending" ? t.helping : t.helpMe}</button>}
              <HelpStatus state={help} t={t} />
            </form>
            <aside className="st-preview" aria-label={t.preview}>
              <p className="su-opt">{t.preview}</p>
              <div className="lp-pcard">
                <LoyaltyCard design={design} lang={lang} stamps={program === "stamps" || !program ? Math.min(3, target) : 0} target={target} customerName={tr("sampleCustomer")} t={tr}
                  balance={program === "cashback" ? { text: formatMoney(2450, currency, lang), pct: `${pct}%` } : undefined}
                  appointment={program === "appointments" ? { text: null } : undefined}
                  face={program && isSimple(program) ? sampleFace(program, lang, (m) => formatMoney(m, currency, lang), { club_pct: 10, reward: shownReward }) : undefined} />
              </div>
            </aside>
          </div>
        )}

        {step === "account" && (
          <form className="su-card st-narrow" onSubmit={submitAccount}>
            <BackButton label={t.back} dir={dir} onClick={() => setStep("design")} />
            <h1 ref={headingRef} tabIndex={-1} className="lp-h2">{t.accountTitle}</h1>
            <p className="lp-body">{bizName.trim() ? t.accountIntro.replace("{biz}", bizName.trim()) : t.accountIntroPlain}</p>
            {bizName.trim() && (
              <div className="st-biz-chip">
                <Icon name={tile ? TILE_ICON[tile] : "store"} size={18} />
                <span><strong>{bizName.trim()}</strong><small>{shownReward}{program === "stamps" || !program ? ` · ${target}` : ""}</small></span>
                <button type="button" className="st-later" onClick={() => setStep("design")}>{t.backBiz}</button>
              </div>
            )}
            {lead?.name
              ? <input type="hidden" name="name" value={lead.name} />
              : <label className="su-field">{t.name}<input name="name" required maxLength={80} autoComplete="name" autoFocus /></label>}
            <label className="su-field">{t.email}<input name="email" type="email" required maxLength={200} autoComplete="email" dir="ltr" inputMode="email" defaultValue={lead?.email} /></label>
            <label className="su-field">{t.password}
              <span className="st-pw">
                <input name="password" type={showPw ? "text" : "password"} required minLength={8} maxLength={200} autoComplete="new-password" dir="ltr" />
                <button type="button" onClick={() => setShowPw((v) => !v)} aria-pressed={showPw}>{showPw ? t.hidePw : t.showPw}</button>
              </span>
              <span className="su-opt">{t.passwordHint}</span>
            </label>
            {needsCode && <label className="su-field">{t.code}<input name="signupCode" required maxLength={100} dir="ltr" autoComplete="off" /></label>}
            <p className="su-opt">{t.agree} <a href="/terms" target="_blank" rel="noopener">{t.terms}</a> {t.and} <a href="/privacy" target="_blank" rel="noopener">{t.privacy}</a>.</p>
            {error && <p className="su-summary" role="alert">{error}</p>}
            <button className="lp-btn lp-btn-primary lp-btn-lg lp-btn-wide" disabled={busy} aria-busy={busy}>{busy ? t.working : t.createAccount}</button>
            <p className="su-opt st-center"><a href="/login?next=/start">{t.login}</a></p>
          </form>
        )}

        {(step === "pay" || step === "wait") && (
          <div className="st-grid">
            <section className="su-card" aria-labelledby="st-pay">
              <h1 id="st-pay" ref={headingRef} tabIndex={-1} className="lp-h2">{step === "wait" ? t.waitTitle : t.payTitle}</h1>
              {step === "wait" ? (
                <>
                  <p className="lp-body" role="status">{slow ? t.waitSlow : t.waitText}</p>
                  {!slow && <span className="st-spinner" aria-hidden="true" />}
                </>
              ) : (
                <>
                  <p className="lp-body">{t.payIntro}</p>
                  {/* The launch code, until the one-year commitment plan (the same price) is on offer. */}
                  {currency === "ILS" && !commitOn && <p className="su-kit st-launch">{t.launchHint} <strong dir="ltr">{LAUNCH.code}</strong></p>}
                  {offered.length > 1 && (
                    <div className="st-plan-pick" role="group" aria-label={t.planPick}>
                      {offered.map((p) => (
                        <button key={p} type="button" aria-pressed={plan === p} className={plan === p ? "is-on" : ""} onClick={() => setPlan(p)}>
                          <strong>{p === "yearly" ? t.planYearly : p === "commit" ? t.planCommit : t.planMonthly}</strong>
                          <span className="lp-num">{p === "yearly" ? t.yearlyPrice : p === "commit" ? t.commitPrice : t.price}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="st-timeline">
                    <div className="st-tl-row is-now"><span>{t.today}</span><b className="lp-num">{t.todayAmount}</b></div>
                    <div className="st-tl-row"><span>{t.chargeOn.replace("{d}", chargeDate)}</span><b><span className="lp-num">{plan === "yearly" ? t.yearlyPrice : plan === "commit" ? t.commitPrice : t.price}</span> <small>{plan === "yearly" ? t.yearlyPer : t.per}</small></b></div>
                    <p className="su-opt">{t.cancelNote}</p>
                  </div>
                  {plan === "yearly" && <p className="su-opt st-yearly-note">{t.yearlyNote}</p>}
                  {plan === "commit" && <p className="su-opt st-yearly-note">{t.commitNote}</p>}
                  <ul className="st-feats">{t.features.map((f) => <li key={f}><Icon name="check" size={17} stroke={2.6} />{f}</li>)}</ul>
                  {t.englishNote && (
                    <details className="st-glossary">
                      <summary>{t.englishNote.title}</summary>
                      <dl>
                        {t.englishNote.rows.map(([en, local]) => (en.startsWith("Then ") && plan !== "monthly" ? (plan === "yearly" ? t.thenYearly : t.thenCommit) : [en, local])).map(([en, local]) => (
                          <div key={en}><dt dir="ltr">{en}</dt><dd>{local}</dd></div>
                        ))}
                      </dl>
                    </details>
                  )}
                  {error && <p className="su-summary" role="alert">{error}</p>}
                  <button type="button" className="lp-btn lp-btn-primary lp-btn-lg lp-btn-wide" onClick={pay} disabled={busy || !billingOn} aria-busy={busy}>
                    <Icon name="lock" size={18} />{busy ? t.paying : t.pay}
                  </button>
                  {!billingOn && <p className="su-summary" role="status">{t.billingOff}</p>}
                  <p className="su-opt st-secure">{t.secure}</p>
                  {business?.canWork && <button type="button" className="st-later" onClick={() => setStep("done")}>{t.later}</button>}
                </>
              )}
            </section>
            <aside className="st-preview">
              {liveDesign && <div className="lp-pcard"><LoyaltyCard design={liveDesign} lang={lang} stamps={0} target={liveTarget} t={tr} /></div>}
            </aside>
          </div>
        )}

        {/* Help on every step of the way: one tap to WhatsApp. */}
        {step !== "done" && (
          <p className="st-help st-noprint"><a href={waLink(t.helpMsg)} target="_blank" rel="noopener noreferrer"><Icon name="message" size={18} />{t.help}</a></p>
        )}

        {step === "done" && business && (
          <section className="su-card st-finish" aria-labelledby="st-done">
            <span className="su-done-icon st-noprint" aria-hidden="true"><Icon name="check" size={40} stroke={2.8} /></span>
            <h1 id="st-done" ref={headingRef} tabIndex={-1} className="lp-h2 st-noprint">{t.doneTitle}</h1>
            <p className="lp-lead st-noprint">{t.doneIntro}</p>
            {joinUrl ? (
              <div className="st-poster">
                <strong className="st-poster-name">{business.name}</strong>
                <QrImage text={joinUrl} size={260} label={t.scan} />
                <span className="st-poster-scan">{t.scan}</span>
              </div>
            ) : !billingOn && !business.joinCode ? (
              <p className="su-summary st-noprint">{t.billingOff}</p>
            ) : null}
            {!business.paid && joinUrl && (
              <div className="su-kit st-noprint st-free">
                <span>{t.freeNote}</span>
                {billingOn && <button type="button" className="lp-btn lp-btn-dark lp-btn-sm" onClick={() => setStep("pay")}>{t.activate}</button>}
              </div>
            )}
            <div className="su-done-actions st-noprint">
              {joinUrl && <button type="button" className="lp-btn lp-btn-primary" onClick={() => window.print()}><Icon name="printer" size={18} />{t.print}</button>}
              <a className="lp-btn lp-btn-ghost" href="/">{t.dashboard}</a>
            </div>
            <p className="su-opt st-noprint">{t.tip} <a href={waLink(t.designMsg.replace("{name}", business.name))} target="_blank" rel="noopener noreferrer">{t.designNow}</a></p>
          </section>
        )}
      </main>
    </div>
  );
}

/** "Back" at the top of a step: the choices made so far stay. */
function BackButton({ label, dir, onClick }: { label: string; dir: "rtl" | "ltr"; onClick: () => void }) {
  return (
    <button type="button" className="st-back" onClick={onClick}>
      <Icon name={dir === "rtl" ? "arrowRight" : "arrowLeft"} size={18} stroke={2.4} />{label}
    </button>
  );
}

function HelpStatus({ state, t }: { state: "" | "sending" | "done" | "error"; t: { helpDone: string; helpFail: string; helpMsg: string; designNow: string } }) {
  if (state === "done") return <p className="su-kit st-helped" role="status"><Icon name="check" size={18} stroke={2.6} />{t.helpDone}</p>;
  if (state === "error") return <p className="su-summary" role="alert">{t.helpFail} <a href={waLink(t.helpMsg)} target="_blank" rel="noopener noreferrer">{t.designNow}</a></p>;
  return null;
}
