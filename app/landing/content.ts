import { withPrices, type Currency } from "../../lib/pricing";
// Marketing copy for the public site, in Hebrew and Arabic.
// Rules for this file:
// - Only claims the product really supports today (see README "מה עובד בגרסה הזו").
// - One stamp rule everywhere: the business sets how many stamps fill a card; a full card
//   means the reward is ready; redeeming the reward is not itself counted as a stamp.
// - Prices (lib/pricing.ts): 199 ILS a month with no commitment, or 99 ILS a month with a one-year commitment (Israel), no setup
//   fee, 14-day free trial (TRIAL_DAYS in lib/server/billing.ts). Counter kit: a gift from Perkly to every paying
//   subscriber in Israel (instead of 299 ILS), shipped by Perkly after the first payment, never sold through Polar
//   (Polar sells digital products only).
// - Yearly plan: not sold at the moment (lib/pricing.ts YEARLY_SOLD). The counter kit ships from Israel only.
// - No testimonials, customer counts or results until real, approved ones exist.

export type Lang = "he" | "ar" | "en";

export const WHATSAPP_INTL = "972526028291";
export const WHATSAPP_DISPLAY = "052-602-8291";

export type ExampleKey = "cafe" | "barber" | "pizza" | "icecream" | "studio" | "bakery";
export type Example = { key: ExampleKey; kind: string; name: string; reward: string; target: number; filled: number };

const he = {
  dir: "rtl" as "rtl" | "ltr",
  meta: {
    title: "Perkly — כרטיס נאמנות דיגיטלי לעסקים",
    description: "כרטיסי נאמנות דיגיטליים בעיצוב העסק שלכם: חותמות, יתרה, קנה X והבאה חינם, תורים, ספרייה, כרטיסייה מראש, כרטיס מתנה, חבר מועדון, טיפול תקופתי, שובר וחוגים. הצטרפות ב־QR, Apple Wallet ו־Google Wallet ולוח בקרה. 14 ימי ניסיון חינם.",
    ogAlt: "Perkly: כרטיס נאמנות דיגיטלי בטלפון של הלקוח",
  },
  nav: { skip: "דלגו לתוכן", products: "סוגי כרטיסים", how: "איך זה עובד", examples: "למי זה מתאים", pricing: "מחיר", faq: "שאלות", login: "כניסה", cta: "התחילו עכשיו", menu: "תפריט", close: "סגירת התפריט", lang: "שפה", home: "Perkly, לדף הבית" },
  hero: {
    badge: "כרטיסים דיגיטליים לעסקים",
    title: "כרטיס דיגיטלי שמתאים לעסק שלכם.",
    // The end of the title, shown in the brand purple.
    titleAccent: "שמתאים לעסק שלכם.",
    text: "כרטיסי נאמנות, תורים, מנויים וספריות, בעיצוב שלכם ובטלפון של הלקוחות. הלקוח לא מוריד אפליקציה, והצוות מעדכן בסריקה.",
    cta: "בואו נתחיל",
    demo: "ראו איך זה עובד",
    price: "{$m} לחודש",
    priceNote: "14 ימי ניסיון חינם · בלי דמי הקמה",
    // The one-year commitment's price, large (only where that plan is sold), with its condition beside it.
    bigPrice: "{$c}", bigPer: "לחודש", bigNote: "בהתחייבות לשנה", orMonthly: "או {$m} לחודש בלי התחייבות", sticker: "רק", stickerPer: "לחודש",
    points: ["הלקוח לא מוריד אפליקציה", "מספיק טלפון או טאבלט בקופה", "עברית, ערבית ואנגלית"],
    sceneLabel: "המחשה: כרטיס יתרה של RAZI בארנק הטלפון, ולידו כרטיס מתנה וכרטיס חותמות של מספרה",
    // The hero picture: a balance card in the phone's wallet, a gift card and a stamp card. {n} is an amount.
    wallet: { title: "ארנק", balance: "היתרה שלי", back: "5% חוזר מכל קנייה", member: "חברה", memberName: "נועה", scan: "סורקים בקופה", stamps: "7/10 חותמות", gift: "כרטיס מתנה", giftFrom: "מאת: יעל", giftTo: "לנועה, יום הולדת שמח" },
    myCard: "הכרטיס שלי",
    qrCaption: "מציגים את הקוד בקופה",
  },
  start: {
    eyebrow: "איך מתחילים?",
    title: "ארבעה צעדים קצרים, מהטלפון.",
    steps: [
      { title: "משאירים פרטים", text: "שם, טלפון ושם העסק. ככה נוכל לעזור אם משהו ייתקע בדרך." },
      { title: "בוחרים כרטיס", text: "לפי סוג העסק: חותמות, תורים, כרטיסייה, יתרה ועוד." },
      { title: "מעצבים", text: "שם, הטבה וצבעים, עם תצוגה חיה של הכרטיס בטלפון." },
      { title: "מתחילים לעבוד", text: "פותחים חשבון, תולים QR בקופה, והלקוחות מצטרפים." },
    ],
    cta: "בואו נתחיל",
    help: "מעדיפים שנעזור? כתבו לנו בוואטסאפ",
  },
  how: {
    eyebrow: "איך זה עובד",
    title: "שלושה צעדים, ואתם באוויר.",
    steps: [
      { title: "יוצרים תוכנית", text: "קובעים את ההטבה וכמה חותמות צריך. הכרטיס מעוצב בצבעים ובלוגו של העסק, ורואים אותו לפני שמפרסמים." },
      { title: "הלקוחות מצטרפים", text: "הלקוח סורק QR בקופה, ממלא שם וטלפון ומקבל כרטיס אישי. בלי אפליקציה, ואפשר לשמור בארנק של הטלפון." },
      { title: "הצוות מחתים", text: "העובד סורק את הקוד של הלקוח או מחפש לפי שם, ומאשר בלחיצה. כשהכרטיס מתמלא, מממשים את ההטבה באותו מסך." },
    ],
    ruleTitle: "איך סופרים חותמות",
    rule: "העסק קובע כמה חותמות ממלאות כרטיס, למשל 10. בכל ביקור מזכה העובד מוסיף חותמת. כשהכרטיס מלא ההטבה מוכנה, ומימוש ההטבה עצמו לא נספר כחותמת.",
    tabs: { label: "הדגמת המוצר", try: "נסו בעצמכם", video: "סרטון קצר" },
  },
  demo: {
    badge: "הדגמה · שום דבר לא נשמר",
    intro: "כך זה נראה כשהעובד מוסיף חותמת:",
    add: "הוסיפו חותמת",
    added: "חותמת נוספה",
    readyTitle: "ההטבה מוכנה!",
    readyText: "בשלב הזה העובד מאשר את המימוש, והלקוח מתחיל כרטיס חדש.",
    reset: "אפסו ונסו שוב",
    of: "מתוך",
    left: (k: number, reward: string) => (k === 1 ? `עוד חותמת אחת ל${reward}` : `עוד ${k} ל${reward}`),
    ready: "ההטבה מוכנה",
    live: (n: number, t: number) => `נוספה חותמת. ${n} מתוך ${t}.`,
    liveReady: "הכרטיס מלא. ההטבה מוכנה.",
    liveReset: "ההדגמה אופסה.",
    stampsOf: (n: number, t: number) => `${n} מתוך ${t} חותמות`,
  },
  video: {
    play: "הפעלת הסרטון: Perkly ב־20 שניות",
    caption: "סרטון ללא קול: מעיצוב הכרטיס ועד מימוש ההטבה.",
    error: "הסרטון לא נטען. אפשר לנסות את ההדגמה בלשונית השנייה.",
  },
  examples: {
    eyebrow: "למי זה מתאים",
    title: "לכל עסק, הכרטיס שלו.",
    text: "בחרו סוג עסק וראו איך הכרטיס יכול להיראות. כל עסק בוחר לוגו, צבעים, סמל חותמת, טקסטים ותמונת רקע.",
    pick: "בחירת סוג עסק",
    prev: "הדוגמה הקודמת",
    next: "הדוגמה הבאה",
    position: (i: number, n: number) => `${i} מתוך ${n}`,
    rewardLine: (t: number, reward: string) => `${t} חותמות = ${reward}`,
    note: "שמות העסקים בדוגמאות בדויים.",
    list: [
      { key: "cafe", kind: "בית קפה", name: "קפה אייקון", reward: "קפה חינם", target: 10, filled: 7 },
      { key: "barber", kind: "מספרה", name: "מספרת אלון", reward: "תספורת חינם", target: 10, filled: 9 },
      { key: "pizza", kind: "פיצרייה", name: "פיצה נונה", reward: "מגש חינם", target: 6, filled: 4 },
      { key: "icecream", kind: "גלידרייה", name: "גלידה של מיקה", reward: "כדור חינם", target: 8, filled: 5 },
      { key: "studio", kind: "סטודיו", name: "סטודיו מאיה", reward: "שיעור חינם", target: 8, filled: 3 },
      { key: "bakery", kind: "מאפייה", name: "מאפיית רחל", reward: "מאפה חינם", target: 10, filled: 6 },
    ] as Example[],
  },
  products: {
    eyebrow: "סוגי כרטיסים",
    title: "12 כרטיסים, לכל סוג עסק.",
    text: "כל עסק בוחר את סוג הכרטיס שמתאים לו. בכולם: עיצוב בצבעים ובלוגו שלכם, הצטרפות ב־QR, Apple Wallet ו־Google Wallet, עמדת עובד ולוח בקרה.",
    forLabel: "למי:",
    memberLabel: "חבר/ה",
    member: "דנה",
    prev: "הקודם",
    next: "הבא",
    scrollHint: "גוללים לצדדים לכל הכרטיסים",
    items: [
      { key: "stamps", biz: "קפה נועם", fields: [{ label: "חותמות", value: "7/10" }, { label: "הטבות מוכנות", value: "1" }], name: "כרטיס חותמות", fits: "בתי קפה, מספרות, מסעדות, גלידריות", text: "חותמת בכל ביקור, וכשהכרטיס מלא ההטבה מוכנה.", points: ["אתם קובעים כמה חותמות והטבה", "אפשר לשמור הטבות ולממש אחר כך"], face: { label: "חותמות", value: "7/10", sub: "עוד 3 לקפה חינם" } },
      { key: "cashback", biz: "סופר השכונה", fields: [{ label: "מכל קנייה", value: "4.5%" }, { label: "קניות החודש", value: "3" }], name: "כרטיס יתרה", fits: "סופרמרקטים, חנויות, מכולות", text: "אחוז מכל קנייה חוזר ללקוח כיתרה, והוא משתמש בה בקנייה הבאה.", points: ["אתם קובעים את האחוז", "יתרה מינימלית לשימוש, לבחירתכם"], face: { label: "היתרה שלי", value: "{$bal}", sub: "4.5% מכל קנייה" } },
      { key: "average", biz: "מאפיית הדגן", fields: [{ label: "הממוצע עד עכשיו", value: "{$avg}" }, { label: "הקנייה הבאה", value: "חינם בעוד 2" }], name: "קנה X, הבאה חינם", fits: "סופרמרקטים, מאפיות, חנויות מזון", text: "מקלידים את סכום כל קנייה. אחרי X קניות, הבאה חינם בשווי הממוצע שלהן.", points: ["אפשר לקבוע תקרה להטבה", "הלקוח רואה כמה קניות נשארו"], face: { label: "קנייה", value: "3/5", sub: "הממוצע עד עכשיו: {$avg}" } },
      { key: "appointments", biz: "קליניקה ליופי", fields: [{ label: "שירות", value: "טיפול פנים" }, { label: "תזכורת", value: "יום לפני" }], name: "כרטיס תורים", fits: "קליניקות, מכוני יופי, מטפלים", text: "התור הבא מופיע בכרטיס, ותזכורת מגיעה לטלפון יום לפני, בבוקר ושעה לפני.", points: ["יומן עם שעות פנויות ושירותים", "תוספת לבחירה: חותמות, נקודות או יתרה"], face: { label: "התור הבא", value: "יום ג׳ 10:30", sub: "תזכורת יום לפני" } },
      { key: "library", biz: "ספריית העיר", fields: [{ label: "ספרים אצלך", value: "2" }, { label: "הארכה", value: "מהכרטיס" }], name: "כרטיס ספרייה", fits: "ספריות, השאלת ציוד", text: "הספרים שאצל הקורא ותאריך ההחזרה בכרטיס, עם תזכורת שבוע לפני, יום לפני וביום עצמו.", points: ["הקורא מאריך מהכרטיס, עד הגבלה שלכם", "רשימת כל הספרים בחוץ ומי באיחור"], face: { label: "להחזרה עד", value: "יום ד׳ 3.12", sub: "2 ספרים אצלך" } },
      { key: "entry", biz: "בריכת הכפר", fields: [{ label: "בכרטיס", value: "3 בני משפחה" }, { label: "אורחים", value: "2 כניסות" }], name: "כרטיס כניסה ומנוי", fits: "בריכות, חדרי כושר, קאנטרי, מועדוני ספורט", text: "מנוי עד תאריך או כניסות מראש, כל המשפחה בכרטיס אחד וכניסות אורח. בשער סורקים ורואים תמונה ואם המנוי בתוקף.", points: ["תמונה של כל מנוי, גם בארנק של האייפון", "אזהרה כשאותו כרטיס נכנס שוב תוך זמן קצר"], face: { label: "מנוי בתוקף עד", value: "30.9", sub: "2 כניסות אורח" } },
      { key: "pass", biz: "סטודיו פילאטיס", fields: [{ label: "בתוקף עד", value: "1.3" }, { label: "בכרטיסייה", value: "10 כניסות" }], name: "כרטיסייה מראש", fits: "חדרי כושר, סטודיו, שטיפת רכב, מכבסות", text: "הלקוח קונה כמה כניסות מראש, והכרטיס סופר אחורה עד שנגמרות או עד תאריך התוקף.", points: ["תזכורת כשנשארות 2 כניסות", "ושבוע לפני שהתוקף נגמר"], face: { label: "כניסות שנשארו", value: "7", sub: "בתוקף עד 1.3" } },
      { key: "gift", biz: "ביסטרו 8", fields: [{ label: "מאת", value: "יעל" }, { label: "למימוש", value: "בקופה" }], name: "כרטיס מתנה", fits: "מסעדות, ספא, חנויות בגדים", text: "קונים בקופה, טוענים סכום, ושולחים את הכרטיס למקבל המתנה. היתרה יורדת בכל קנייה.", points: ["נשמר בארנק של המקבל", "רואים כמה נשאר בכל רגע"], face: { label: "יתרה במתנה", value: "{$gift}", sub: "משתמשים בקנייה בעסק" } },
      { key: "club", biz: "פארם פלוס", fields: [{ label: "חבר/ה מאז", value: "2026" }, { label: "מציגים", value: "בכל קנייה" }], name: "חבר מועדון", fits: "חנויות, בתי מרקחת, רשתות קטנות", text: "הלקוח מציג את הכרטיס ומקבל הנחה קבועה בכל קנייה.", points: ["אתם קובעים את אחוז ההנחה", "הכי פשוט להסביר לצוות"], face: { label: "חבר מועדון", value: "10% הנחה", sub: "מציגים בכל קנייה" } },
      { key: "service", biz: "מוסך כהן", fields: [{ label: "טיפול", value: "10,000 ק״מ" }, { label: "תזכורת", value: "חודש ושבוע לפני" }], name: "טיפול תקופתי", fits: "מוסכים, וטרינרים, אופטיקה, טכנאים", text: "תאריך הטיפול הבא בכרטיס, ותזכורת חודש ושבוע לפני.", points: ["\"בוצע היום\" קובע את הבא לבד", "שם הטיפול לבחירתכם"], face: { label: "הטיפול הבא", value: "3.2027", sub: "תזכורת חודש ושבוע לפני" } },
      { key: "coupon", biz: "בורגר בר", fields: [{ label: "בתוקף עד", value: "31.12" }, { label: "שימוש", value: "פעם אחת" }], name: "שובר חד־פעמי", fits: "קמפיינים, פתיחת עסק, לקוחות חדשים", text: "כל מי שמצטרף מהקישור או מה־QR מקבל שובר לשימוש אחד, עד תאריך שתקבעו.", points: ["מומש? מסומן בכרטיס", "לקוח חדש נכנס לרשימה שלכם"], face: { label: "השובר שלך", value: "קפה חינם", sub: "בתוקף עד 31.12" } },
      { key: "attendance", biz: "חוג ג׳ודו", fields: [{ label: "המפגש הבא", value: "יום ג׳ 17:00" }, { label: "התשלום הבא", value: "1.12" }], name: "חוגים וסדנאות (Perkly Workshops)", fits: "חוגים, סדנאות, צהרונים, סטודיו לילדים", text: "קבוצות עם לוח מפגשים. בכרטיס של כל משתתף: המפגש הבא, נוכחות, כמה מפגשים נשארו ומתי התשלום הבא.", points: ["תזכורת לפני כל מפגש ויום לפני התשלום", "נוכחות ברשימה או בסריקה, הודעות לקבוצה"], face: { label: "ג׳ודו לילדים", value: "יום ג׳ 17:00", sub: "נוכחות 8 מתוך 9 · נשארו 5" } },
    ],
  },
  fit: {
    title: "מתאים לעסקים שלקוחות חוזרים אליהם.",
    items: [
      { key: "cafe", title: "בית קפה", text: "קפה עשירי במתנה. החותמת ניתנת בקופה בשניות, גם בשעת עומס." },
      { key: "barber", title: "מספרה", text: "תספורת חינם אחרי מספר ביקורים. הלקוח רואה בטלפון כמה נשאר לו." },
      { key: "pizza", title: "מסעדה", text: "מנה או קינוח במתנה ללקוחות קבועים. כמה סניפים, אותו כרטיס." },
    ],
  },
  journey: {
    eyebrow: "מה הלקוח רואה",
    title: "דקה אחת בקופה, והכרטיס אצלו.",
    steps: [
      { title: "מצטרף", text: "סורק QR, ממלא שם וטלפון." },
      { title: "שומר", text: "מוסיף לארנק של הטלפון או שומר את הקישור." },
      { title: "צובר", text: "מציג את הקוד בכל קנייה ומקבל חותמת." },
      { title: "מקבל", text: "כשהכרטיס מלא, ההטבה ממומשת בקופה." },
    ],
  },
  manage: {
    eyebrow: "לבעלי העסק",
    title: "רואים מי חוזר, ומי הפסיק להגיע.",
    text: "לוח בקרה אחד לכל העסק: לקוחות, חותמות, הטבות ופעילות העובדים.",
    points: [
      "סטטיסטיקה לפי טווח זמן",
      "היסטוריה של כל חותמת וכל מימוש, עם שם העובד",
      "התראה על פעילות חריגה של לקוח או עובד",
      "ייצוא רשימת הלקוחות ל־CSV",
    ],
    controlsTitle: "בקרה על חותמות",
    controls: [
      "לכל עובד כניסה אישית, וביטול גישה חל מיד",
      "בקשה שנשלחת שוב אחרי ניתוק לא נספרת פעמיים",
      "עובדים לא רואים את רשימת הלקוחות ולא משנים הגדרות",
    ],
    demoLabel: "נתוני הדגמה",
    range: ["היום", "30 יום", "הכל"],
    stats: [
      { label: "לקוחות", value: "312" },
      { label: "הצטרפו החודש", value: "47" },
      { label: "חותמות", value: "1,186" },
      { label: "הטבות שמחכות", value: "23" },
    ],
    alert: "פעילות חריגה: 4 חותמות ללקוח אחד בשעה האחרונה",
    staffTitle: "פעילות עובדים היום",
    staff: [
      { name: "דנה", detail: "18 חותמות · 3 מימושים" },
      { name: "יוסי", detail: "11 חותמות · מימוש אחד" },
    ],
    recentTitle: "פעילות אחרונה",
    recent: [
      { text: "נועה כ. קיבלה חותמת", time: "לפני 2 דק׳" },
      { text: "לקוח חדש הצטרף דרך QR", time: "לפני 31 דק׳" },
    ],
  },
  trust: {
    title: "אנחנו חדשים, ומחפשים את העסקים הראשונים.",
    text: "עוד אין לנו המלצות לפרסם, ולכן לא נמציא אותן. רוצים לראות איך זה ייראה אצלכם? נעבור על המערכת יחד בשיחה קצרה.",
    cta: "דברו איתנו בוואטסאפ",
    waText: "היי, אשמח לשמוע על Perkly",
  },
  pricing: {
    eyebrow: "מחיר",
    title: "מחיר פשוט, בלי הפתעות.",
    sub: {
      name: "מנוי Perkly",
      price: "{$m}",
      was: "{$was}",
      wasLabel: "במקום",
      per: "לחודש",
      note: "14 ימי ניסיון חינם · בלי דמי הקמה",
      desc: "לעסק שרוצה שהלקוחות יחזרו",
      monthlySub: "בלי התחייבות, מבטלים מתי שרוצים",
      features: ["לקוחות ללא הגבלה", "עיצוב מלא: לוגו, תמונת רקע וחותמת משלכם", "באנר בעיצוב שלכם ב־Google Wallet", "עמדת עובד והזמנת עובדים", "לוח בקרה, היסטוריה והתראות", "עברית, ערבית ואנגלית"],
      cta: "התחילו עכשיו",
    },
    launch: { tag: "מבצע השקה", text: "20 העסקים הראשונים משלמים {$launch} לחודש, לתמיד. מקלידים את הקוד בדף התשלום:", copy: "העתקת הקוד", copied: "הקוד הועתק" },
    cycle: { label: "תקופת חיוב", monthly: "חודשי", yearly: "שנתי", save: "חוסכים {$save}%", commit: "התחייבות לשנה", noCommit: "בלי התחייבות", commitSave: "חצי מחיר בהתחייבות לשנה" },
    commit: { price: "{$c}", per: "לחודש", sub: "בחיוב חודשי, בהתחייבות ל־12 חודשים", cancel: "ביטול לפני תום השנה: החיוב ממשיך עוד חודשיים (או עד סוף השנה, אם נשאר פחות), ואז המנוי מסתיים." },
    free: { name: "חינם", desc: "להתחלה קטנה", price: "{$0}", sub: "בלי כרטיס אשראי", features: ["עד 10 לקוחות", "עיצובים, צבעים ואייקונים מוכנים", "QR להצטרפות וחותמות בקופה"], cta: "מתחילים בחינם" },
    yearly: { badge: "מומלץ", price: "{$ym}", per: "לחודש", sub: "{$y} בחיוב שנתי" },
    kit: {
      tag: "מתנה למנויים",
      name: "ערכת קופה",
      was: "{$k}",
      wasLabel: "במקום",
      price: "מתנה",
      per: "לכל מנוי משלם",
      items: ["2 פוסטרים עם הלוגו וה־QR של העסק", "סטנד QR לדלפק"],
      noSub: "מתנה מ־Perkly לכל עסק עם מנוי משלם, בכל מסלול. נשלחת אליכם אחרי החיוב הראשון.",
      cta: "שאלות על הערכה בוואטסאפ",
      waText: "היי, יש לי שאלה על ערכת הקופה של Perkly",
      sceneLabel: "המחשה של ערכת הקופה: שני פוסטרים וסטנד QR על דלפק",
      poster1: "אוספים חותמות. מקבלים הטבה.",
      poster2: "10 חותמות = קפה חינם",
      stand: "סרקו לכרטיס",
      scan: "סרקו והצטרפו",
    },
  },
  faq: {
    eyebrow: "שאלות נפוצות",
    title: "שאלות שבעלי עסקים שואלים",
    items: [
      { q: "הלקוחות צריכים להוריד אפליקציה?", a: "לא. הלקוח סורק QR, נרשם עם שם וטלפון ומקבל קישור אישי לכרטיס. אפשר להוסיף אותו למסך הבית." },
      { q: "צריך לקנות ציוד?", a: "לא. עמדת העובד עובדת בדפדפן של טלפון או טאבלט עם מצלמה. את ה־QR אפשר להדפיס בעצמכם, ולמנויים משלמים שולחים ערכת קופה במתנה." },
      { q: "איך מונעים חותמות לא מוצדקות?", a: "לכל עובד כניסה אישית, וכל פעולה נרשמת עם שמו. המערכת מתריעה על פעילות חריגה, ואפשר לבטל גישה של עובד מיד." },
      { q: "מה קורה כשהכרטיס מתמלא?", a: "ההטבה מוכנה. אתם בוחרים אם לממש אותה מיד, או לשמור אותה ולתת ללקוח להמשיך לצבור בכרטיס חדש. אפשר גם לקבוע תוקף להטבה." },
      { q: "כמה זה עולה?", a: "{$m} לחודש, בלי דמי הקמה, עם 14 ימי ניסיון חינם. אפשר גם להתחיל בלי מנוי: עד 10 לקוחות, עם העיצובים, הצבעים והאייקונים המוכנים. לוגו, תמונת רקע וחותמת מתמונה משלכם נפתחים במנוי. ערכת קופה (2 פוסטרים וסטנד QR) נשלחת במתנה לכל מנוי משלם." },
      { q: "יש חיבור ל־Apple Wallet ול־Google Wallet?", a: "כן, לשניהם. הלקוח מוסיף את הכרטיס ל־Apple Wallet באייפון או ל־Google Wallet באנדרואיד, והוא מתעדכן לבד בכל פעולה. הודעות ותזכורות מהעסק מגיעות כהתראה בטלפון." },
      { q: "איך מתחילים?", a: "פותחים חשבון וממלאים את פרטי העסק וההטבה. מקבלים QR להדפסה ואפשר להתחיל בחינם, עד 10 לקוחות, בלי כרטיס אשראי. מנוי כולל 14 ימי ניסיון חינם, ואז {$m} לחודש. אפשר לבטל בכל עת." },
    ],
  },
  final: {
    title: "מוכנים שהלקוחות יחזרו?",
    text: "פותחים חשבון, מעצבים כרטיס ומתחילים עוד היום. בלי התחייבות.",
    cta: "התחילו עכשיו",
    support: "שאלות? כתבו לנו בוואטסאפ",
  },
  footer: {
    tagline: "כרטיס נאמנות דיגיטלי לעסקים",
    support: "תמיכה בוואטסאפ",
    nav: "קישורים",
    terms: "תנאי שימוש",
    privacy: "מדיניות פרטיות",
    accessibility: "הצהרת נגישות",
    login: "כניסה לבעלי עסקים",
    contact: "דברו איתנו",
    links: "כל הקישורים",
    rights: "© 2026 Perkly",
  },
};

type Copy = typeof he;

const ar: Copy = {
  dir: "rtl",
  meta: {
    title: "Perkly — بطاقة ولاء رقمية للمشاريع",
    description: "بطاقة أختام رقمية بتصميم مشروعك. انضمام عبر QR، إدارة الأختام والمكافآت، ولوحة تحكم لأصحاب المشاريع. تجربة مجانية لمدة 14 يوماً.",
    ogAlt: "Perkly: بطاقة ولاء رقمية في هاتف الزبون",
  },
  nav: { skip: "انتقل إلى المحتوى", products: "أنواع البطاقات", how: "كيف يعمل", examples: "لمن يناسب", pricing: "السعر", faq: "أسئلة", login: "دخول", cta: "ابدأوا الآن", menu: "القائمة", close: "إغلاق القائمة", lang: "اللغة", home: "Perkly، الصفحة الرئيسية" },
  hero: {
    badge: "بطاقات رقمية للمشاريع",
    title: "بطاقة رقمية تناسب مشروعكم.",
    titleAccent: "تناسب مشروعكم.",
    text: "بطاقات ولاء، مواعيد، اشتراكات ومكتبات، بتصميمكم وفي هواتف زبائنكم. الزبون لا يحمّل تطبيقاً، والطاقم يحدّث بمسح.",
    cta: "لنبدأ",
    demo: "شاهدوا كيف يعمل",
    price: "{$m} شهرياً",
    priceNote: "تجربة مجانية لمدة 14 يوماً · بدون رسوم تأسيس",
    bigPrice: "{$c}", bigPer: "شهرياً", bigNote: "مع التزام لسنة", orMonthly: "أو {$m} شهرياً بدون التزام", sticker: "فقط", stickerPer: "شهرياً",
    points: ["الزبون لا يحتاج إلى تطبيق", "يكفي هاتف أو جهاز لوحي عند الصندوق", "العبرية والعربية والإنجليزية"],
    sceneLabel: "توضيح: بطاقة رصيد من RAZI في محفظة الهاتف، وبجانبها بطاقة هدية وبطاقة أختام لصالون حلاقة",
    wallet: { title: "المحفظة", balance: "رصيدي", back: "5% تعود من كل شراء", member: "عضوة", memberName: "ليان", scan: "امسحوا عند الصندوق", stamps: "7/10 أختام", gift: "بطاقة هدية", giftFrom: "من: سلمى", giftTo: "إلى ليان، عيد ميلاد سعيد" },
    myCard: "بطاقتي",
    qrCaption: "اعرض الرمز عند الصندوق",
  },
  start: {
    eyebrow: "كيف نبدأ؟",
    title: "أربع خطوات قصيرة من الهاتف.",
    steps: [
      { title: "تتركون التفاصيل", text: "الاسم والهاتف واسم المشروع، لنتمكن من المساعدة إن تعثّر شيء." },
      { title: "تختارون البطاقة", text: "حسب نوع المشروع: أختام، مواعيد، بطاقة دخولات، رصيد وغيرها." },
      { title: "تصممون", text: "الاسم والمكافأة والألوان، مع عرض حي للبطاقة في الهاتف." },
      { title: "تبدأون العمل", text: "تفتحون حساباً، تعلّقون رمز QR عند الصندوق، والزبائن ينضمون." },
    ],
    cta: "لنبدأ",
    help: "تفضّلون أن نساعدكم؟ راسلونا عبر واتساب",
  },
  how: {
    eyebrow: "كيف يعمل",
    title: "ثلاث خطوات وتنطلقون.",
    steps: [
      { title: "تنشئون البرنامج", text: "تحددون المكافأة وعدد الأختام. تُصمَّم البطاقة بألوان وشعار مشروعكم، وترونها قبل النشر." },
      { title: "الزبائن ينضمون", text: "الزبون يمسح رمز QR عند الصندوق، يدخل اسمه وهاتفه ويحصل على بطاقة شخصية. بدون تطبيق، ويمكن حفظها في محفظة الهاتف." },
      { title: "الطاقم يختم", text: "الموظف يمسح رمز الزبون أو يبحث بالاسم، ويؤكد بنقرة. عند امتلاء البطاقة تُستبدل المكافأة من الشاشة نفسها." },
    ],
    ruleTitle: "كيف تُحسب الأختام",
    rule: "المشروع يحدد عدد الأختام التي تملأ البطاقة، مثلاً 10. في كل زيارة مؤهلة يضيف الموظف ختماً. عندما تمتلئ البطاقة تكون المكافأة جاهزة، واستبدال المكافأة نفسه لا يُحسب ختماً.",
    tabs: { label: "عرض المنتج", try: "جرّبوا بأنفسكم", video: "فيديو قصير" },
  },
  demo: {
    badge: "عرض توضيحي · لا يُحفظ شيء",
    intro: "هكذا يبدو الأمر عندما يضيف الموظف ختماً:",
    add: "أضيفوا ختماً",
    added: "تمت إضافة ختم",
    readyTitle: "المكافأة جاهزة!",
    readyText: "في هذه المرحلة يؤكد الموظف الاستبدال، ويبدأ الزبون بطاقة جديدة.",
    reset: "إعادة العرض",
    of: "من",
    left: (k: number, reward: string) => (k === 1 ? `باقي ختم واحد على ${reward}` : `باقي ${k} على ${reward}`),
    ready: "المكافأة جاهزة",
    live: (n: number, t: number) => `تمت إضافة ختم. ${n} من ${t}.`,
    liveReady: "البطاقة ممتلئة. المكافأة جاهزة.",
    liveReset: "تمت إعادة العرض.",
    stampsOf: (n: number, t: number) => `${n} من ${t} أختام`,
  },
  video: {
    play: "تشغيل الفيديو: Perkly في 20 ثانية",
    caption: "فيديو بدون صوت، بالعبرية.",
    error: "لم يتم تحميل الفيديو. يمكنكم تجربة العرض في التبويب الآخر.",
  },
  examples: {
    eyebrow: "لمن يناسب",
    title: "لكل مشروع بطاقته.",
    text: "اختاروا نوع المشروع وشاهدوا كيف يمكن أن تبدو البطاقة. كل مشروع يختار الشعار والألوان ورمز الختم والنصوص وصورة الخلفية.",
    pick: "اختيار نوع المشروع",
    prev: "المثال السابق",
    next: "المثال التالي",
    position: (i: number, n: number) => `${i} من ${n}`,
    rewardLine: (t: number, reward: string) => `${t} أختام = ${reward}`,
    note: "أسماء المشاريع في الأمثلة وهمية.",
    list: [
      { key: "cafe", kind: "مقهى", name: "مقهى أيقون", reward: "قهوة مجانية", target: 10, filled: 7 },
      { key: "barber", kind: "صالون حلاقة", name: "صالون سامي", reward: "قصة شعر مجانية", target: 10, filled: 9 },
      { key: "pizza", kind: "بيتزا", name: "بيتزا نونا", reward: "بيتزا مجانية", target: 6, filled: 4 },
      { key: "icecream", kind: "بوظة", name: "بوظة ميكا", reward: "كرة بوظة مجانية", target: 8, filled: 5 },
      { key: "studio", kind: "ستوديو", name: "ستوديو مايا", reward: "حصة مجانية", target: 8, filled: 3 },
      { key: "bakery", kind: "مخبز", name: "مخبز رحاب", reward: "معجنات مجانية", target: 10, filled: 6 },
    ] as Example[],
  },
  products: {
    eyebrow: "أنواع البطاقات",
    title: "12 بطاقة، لكل نوع مشروع.",
    text: "كل مشروع يختار نوع البطاقة المناسب له. في جميعها: تصميم بألوانك وشعارك، انضمام عبر QR، Apple Wallet وGoogle Wallet، محطة للموظفين ولوحة تحكم.",
    forLabel: "لمن:",
    memberLabel: "العضو",
    member: "ليان",
    prev: "السابق",
    next: "التالي",
    scrollHint: "مرّر جانباً لرؤية كل البطاقات",
    items: [
      { key: "stamps", biz: "مقهى نور", fields: [{ label: "أختام", value: "7/10" }, { label: "مكافآت جاهزة", value: "1" }], name: "بطاقة أختام", fits: "مقاهٍ، صالونات حلاقة، مطاعم، محلات بوظة", text: "ختم في كل زيارة، وعندما تمتلئ البطاقة تكون المكافأة جاهزة.", points: ["أنتم تحددون عدد الأختام والمكافأة", "يمكن حفظ المكافآت واستخدامها لاحقاً"], face: { label: "أختام", value: "7/10", sub: "بقي 3 لقهوة مجانية" } },
      { key: "cashback", biz: "سوبر الحي", fields: [{ label: "من كل شراء", value: "4.5%" }, { label: "مشتريات الشهر", value: "3" }], name: "بطاقة رصيد", fits: "سوبرماركت، متاجر، بقالات", text: "نسبة من كل شراء تعود للزبون كرصيد يستخدمه في الشراء التالي.", points: ["أنتم تحددون النسبة", "حد أدنى للرصيد للاستخدام، حسب اختياركم"], face: { label: "رصيدي", value: "{$bal}", sub: "4.5% من كل شراء" } },
      { key: "average", biz: "مخبز السنابل", fields: [{ label: "المتوسط حتى الآن", value: "{$avg}" }, { label: "الشراء القادم", value: "مجاني بعد 2" }], name: "اشترِ X والتالية مجاناً", fits: "سوبرماركت، مخابز، متاجر غذائية", text: "يُكتب مبلغ كل شراء. بعد X مشتريات، التالية مجاناً بقيمة متوسطها.", points: ["يمكن تحديد سقف للمكافأة", "الزبون يرى كم شراءً بقي"], face: { label: "شراء", value: "3/5", sub: "المتوسط حتى الآن: {$avg}" } },
      { key: "appointments", biz: "عيادة تجميل", fields: [{ label: "الخدمة", value: "علاج للوجه" }, { label: "تذكير", value: "قبل يوم" }], name: "بطاقة مواعيد", fits: "عيادات، مراكز تجميل، معالجون", text: "الموعد القادم يظهر في البطاقة، ويصل تذكير إلى الهاتف قبل يوم، في الصباح وقبل ساعة.", points: ["مفكرة بالساعات المتاحة والخدمات", "إضافة اختيارية: أختام أو نقاط أو رصيد"], face: { label: "الموعد القادم", value: "الثلاثاء 10:30", sub: "تذكير قبل يوم" } },
      { key: "library", biz: "مكتبة المدينة", fields: [{ label: "كتب لديك", value: "2" }, { label: "التمديد", value: "من البطاقة" }], name: "بطاقة مكتبة", fits: "مكتبات، إعارة معدات", text: "الكتب التي لدى القارئ وتاريخ الإرجاع في البطاقة، مع تذكير قبل أسبوع وقبل يوم وفي اليوم نفسه.", points: ["القارئ يمدد من البطاقة حتى حدكم", "قائمة كل الكتب المعارة والمتأخرة"], face: { label: "الإرجاع حتى", value: "الأربعاء 3.12", sub: "كتابان لديك" } },
      { key: "entry", biz: "مسبح القرية", fields: [{ label: "في البطاقة", value: "3 أفراد" }, { label: "ضيوف", value: "دخولان" }], name: "بطاقة دخول واشتراك", fits: "مسابح، نوادٍ رياضية، كانتري، نوادي رياضة", text: "اشتراك حتى تاريخ أو دخولات مسبقة، كل العائلة في بطاقة واحدة ودخولات ضيوف. عند المدخل يمسحون ويرون الصورة وهل الاشتراك ساري.", points: ["صورة لكل مشترك، أيضاً في محفظة الآيفون", "تحذير عند دخول نفس البطاقة مجدداً خلال وقت قصير"], face: { label: "الاشتراك ساري حتى", value: "30.9", sub: "دخولان للضيوف" } },
      { key: "pass", biz: "استوديو بيلاتس", fields: [{ label: "صالحة حتى", value: "1.3" }, { label: "في البطاقة", value: "10 دخولات" }], name: "بطاقة دخولات مسبقة", fits: "نوادٍ رياضية، استوديوهات، غسيل سيارات، مغاسل", text: "الزبون يشتري عدة دخولات مسبقاً، والبطاقة تعد تنازلياً حتى تنتهي أو حتى تاريخ الصلاحية.", points: ["تذكير عندما يبقى دخولان", "وقبل أسبوع من انتهاء الصلاحية"], face: { label: "الدخولات المتبقية", value: "7", sub: "صالحة حتى 1.3" } },
      { key: "gift", biz: "بيسترو 8", fields: [{ label: "من", value: "ريم" }, { label: "الاستخدام", value: "في الصندوق" }], name: "بطاقة هدية", fits: "مطاعم، سبا، محلات ملابس", text: "تُشترى في الصندوق، يُشحن مبلغ، وتُرسل البطاقة لمتلقي الهدية. الرصيد ينقص مع كل شراء.", points: ["تُحفظ في محفظة المتلقي", "يرى المتبقي في كل لحظة"], face: { label: "رصيد الهدية", value: "{$gift}", sub: "يُستخدم عند الشراء" } },
      { key: "club", biz: "فارم بلس", fields: [{ label: "عضو منذ", value: "2026" }, { label: "أظهرها", value: "عند كل شراء" }], name: "عضو النادي", fits: "متاجر، صيدليات، سلاسل صغيرة", text: "الزبون يُظهر البطاقة ويحصل على خصم ثابت في كل شراء.", points: ["أنتم تحددون نسبة الخصم", "الأسهل للشرح للطاقم"], face: { label: "عضو النادي", value: "خصم 10%", sub: "تُظهر عند كل شراء" } },
      { key: "service", biz: "كراج الأمل", fields: [{ label: "الخدمة", value: "10,000 كم" }, { label: "تذكير", value: "قبل شهر وأسبوع" }], name: "خدمة دورية", fits: "كراجات، أطباء بيطريون، بصريات، فنيون", text: "موعد الخدمة القادمة في البطاقة، مع تذكير قبل شهر وقبل أسبوع.", points: ["\"تمت اليوم\" يحدد القادمة تلقائياً", "اسم الخدمة حسب اختياركم"], face: { label: "الخدمة القادمة", value: "3.2027", sub: "تذكير قبل شهر وأسبوع" } },
      { key: "coupon", biz: "برغر بار", fields: [{ label: "صالحة حتى", value: "31.12" }, { label: "الاستخدام", value: "مرة واحدة" }], name: "قسيمة لمرة واحدة", fits: "حملات، افتتاح مشروع، زبائن جدد", text: "كل من ينضم من الرابط أو QR يحصل على قسيمة لاستخدام واحد، حتى تاريخ تحددونه.", points: ["استُخدمت؟ تظهر في البطاقة", "زبون جديد ينضم لقائمتكم"], face: { label: "قسيمتك", value: "قهوة مجانية", sub: "صالحة حتى 31.12" } },
      { key: "attendance", biz: "دورة جودو", fields: [{ label: "اللقاء القادم", value: "الثلاثاء 17:00" }, { label: "الدفعة القادمة", value: "1.12" }], name: "الدورات والورشات (Perkly Workshops)", fits: "دورات، ورشات، نوادٍ بعد المدرسة، استوديوهات للأطفال", text: "مجموعات بجدول لقاءات. في بطاقة كل مشارك: اللقاء القادم، الحضور، اللقاءات المتبقية وموعد الدفعة القادمة.", points: ["تذكير قبل كل لقاء وقبل الدفع بيوم", "الحضور بقائمة أو بالمسح، ورسائل للمجموعة"], face: { label: "جودو للصغار", value: "الثلاثاء 17:00", sub: "الحضور 8 من 9 · بقي 5" } },
    ],
  },
  fit: {
    title: "يناسب المشاريع التي يعود إليها زبائنها.",
    items: [
      { key: "cafe", title: "مقهى", text: "القهوة العاشرة هدية. الختم يُعطى عند الصندوق في ثوانٍ، حتى في وقت الذروة." },
      { key: "barber", title: "صالون حلاقة", text: "قصة مجانية بعد عدد من الزيارات. الزبون يرى في هاتفه كم بقي له." },
      { key: "pizza", title: "مطعم", text: "وجبة أو حلوى هدية للزبائن الدائمين. عدة فروع، بطاقة واحدة." },
    ],
  },
  journey: {
    eyebrow: "ما يراه الزبون",
    title: "دقيقة واحدة عند الصندوق، والبطاقة معه.",
    steps: [
      { title: "ينضم", text: "يمسح رمز QR ويدخل اسمه وهاتفه." },
      { title: "يحفظ", text: "يضيفها إلى محفظة الهاتف أو يحفظ الرابط." },
      { title: "يجمع", text: "يعرض الرمز عند كل شراء ويحصل على ختم." },
      { title: "يحصل", text: "عند امتلاء البطاقة تُستبدل المكافأة عند الصندوق." },
    ],
  },
  manage: {
    eyebrow: "لأصحاب المشاريع",
    title: "ترى من يعود، ومن توقف عن المجيء.",
    text: "لوحة تحكم واحدة للمشروع كله: الزبائن، الأختام، المكافآت ونشاط الموظفين.",
    points: [
      "إحصائيات حسب الفترة الزمنية",
      "سجل لكل ختم وكل استبدال، مع اسم الموظف",
      "تنبيه عند نشاط غير اعتيادي لزبون أو موظف",
      "تصدير قائمة الزبائن إلى CSV",
    ],
    controlsTitle: "رقابة على الأختام",
    controls: [
      "لكل موظف دخول شخصي، وإلغاء الصلاحية يسري فوراً",
      "الطلب الذي يُرسل مجدداً بعد انقطاع الاتصال لا يُحسب مرتين",
      "الموظفون لا يرون قائمة الزبائن ولا يغيّرون الإعدادات",
    ],
    demoLabel: "بيانات توضيحية",
    range: ["اليوم", "30 يوماً", "الكل"],
    stats: [
      { label: "الزبائن", value: "312" },
      { label: "انضموا هذا الشهر", value: "47" },
      { label: "الأختام", value: "1,186" },
      { label: "مكافآت بالانتظار", value: "23" },
    ],
    alert: "نشاط غير اعتيادي: 4 أختام لزبون واحد في الساعة الأخيرة",
    staffTitle: "نشاط الموظفين اليوم",
    staff: [
      { name: "رنا", detail: "18 ختماً · 3 استبدالات" },
      { name: "يوسف", detail: "11 ختماً · استبدال واحد" },
    ],
    recentTitle: "آخر النشاطات",
    recent: [
      { text: "نور ك. حصلت على ختم", time: "قبل دقيقتين" },
      { text: "زبون جديد انضم عبر QR", time: "قبل 31 دقيقة" },
    ],
  },
  trust: {
    title: "نحن جدد، ونبحث عن المشاريع الأولى.",
    text: "لا توجد لدينا توصيات للنشر بعد، ولن نختلقها. هل تريدون أن تروا كيف سيبدو ذلك عندكم؟ نستعرض النظام معاً في محادثة قصيرة.",
    cta: "تحدثوا معنا عبر واتساب",
    waText: "مرحباً، أود أن أعرف المزيد عن Perkly",
  },
  pricing: {
    eyebrow: "السعر",
    title: "سعر بسيط، بلا مفاجآت.",
    sub: {
      name: "اشتراك Perkly",
      price: "{$m}",
      was: "{$was}",
      wasLabel: "بدلاً من",
      per: "شهرياً",
      note: "تجربة مجانية لمدة 14 يوماً · بدون رسوم تأسيس",
      desc: "لمحل يريد أن يعود زبائنه",
      monthlySub: "بدون التزام، الإلغاء في أي وقت",
      features: ["زبائن بلا حدود", "تصميم كامل: الشعار وصورة خلفية وختم خاص بكم", "بانر بتصميمكم في Google Wallet", "واجهة موظف ودعوة موظفين", "لوحة تحكم، سجل وتنبيهات", "العبرية والعربية والإنجليزية"],
      cta: "ابدأوا الآن",
    },
    launch: { tag: "عرض الإطلاق", text: "أول 20 مشروعاً يدفعون {$launch} شهرياً، للأبد. اكتبوا الرمز في صفحة الدفع:", copy: "نسخ الرمز", copied: "تم نسخ الرمز" },
    cycle: { label: "فترة الدفع", monthly: "شهري", yearly: "سنوي", save: "وفّروا {$save}%", commit: "التزام لسنة", noCommit: "بدون التزام", commitSave: "نصف السعر مع التزام لسنة" },
    commit: { price: "{$c}", per: "شهرياً", sub: "بدفع شهري، مع التزام لمدة 12 شهراً", cancel: "الإلغاء قبل نهاية السنة: يستمر الدفع شهرين إضافيين (أو حتى نهاية السنة إن بقي أقل)، ثم ينتهي الاشتراك." },
    free: { name: "مجاني", desc: "لبداية صغيرة", price: "{$0}", sub: "بدون بطاقة ائتمان", features: ["حتى 10 زبائن", "تصاميم وألوان وأيقونات جاهزة", "رمز QR للانضمام وأختام عند الصندوق"], cta: "ابدؤوا مجاناً" },
    yearly: { badge: "موصى به", price: "{$ym}", per: "شهرياً", sub: "{$y} بدفعة سنوية" },
    kit: {
      tag: "هدية للمشتركين",
      name: "طقم الصندوق",
      was: "{$k}",
      wasLabel: "بدلاً من",
      price: "هدية",
      per: "لكل اشتراك مدفوع",
      items: ["ملصقان (بوستر) بشعار ورمز QR المشروع", "حامل QR للكاونتر"],
      noSub: "هدية من Perkly لكل مشروع باشتراك مدفوع، في أي خطة. يُرسل إليكم بعد الدفعة الأولى.",
      cta: "أسئلة عن الطقم عبر واتساب",
      waText: "مرحباً، لدي سؤال عن طقم الصندوق من Perkly",
      sceneLabel: "توضيح لطقم الصندوق: ملصقان وحامل QR على الكاونتر",
      poster1: "اجمعوا الأختام. احصلوا على مكافأة.",
      poster2: "10 أختام = قهوة مجانية",
      stand: "امسحوا للبطاقة",
      scan: "امسحوا وانضموا",
    },
  },
  faq: {
    eyebrow: "أسئلة شائعة",
    title: "أسئلة يطرحها أصحاب المشاريع",
    items: [
      { q: "هل يحتاج الزبائن إلى تنزيل تطبيق؟", a: "لا. الزبون يمسح رمز QR، يسجّل باسمه وهاتفه ويحصل على رابط شخصي للبطاقة. يمكن إضافتها إلى الشاشة الرئيسية." },
      { q: "هل يجب شراء معدات؟", a: "لا. واجهة الموظف تعمل في متصفح هاتف أو جهاز لوحي فيه كاميرا. يمكن طباعة رمز QR بأنفسكم، ونرسل طقم الصندوق هدية لكل اشتراك مدفوع." },
      { q: "كيف نمنع أختاماً غير مبررة؟", a: "لكل موظف دخول شخصي، وكل عملية تُسجّل باسمه. النظام ينبّه عند نشاط غير اعتيادي، وصاحب المشروع يستطيع إلغاء صلاحية موظف فوراً." },
      { q: "ماذا يحدث عندما تمتلئ البطاقة؟", a: "تكون المكافأة جاهزة. تختارون استبدالها فوراً، أو حفظها والسماح للزبون بالاستمرار في الجمع على بطاقة جديدة. يمكن أيضاً تحديد صلاحية للمكافأة." },
      { q: "كم يكلّف؟", a: "{$m} شهرياً، بدون رسوم تأسيس، مع تجربة مجانية لمدة 14 يوماً. يمكن أيضاً البدء بدون اشتراك: حتى 10 زبائن، مع التصاميم والألوان والأيقونات الجاهزة. الشعار وصورة الخلفية والختم من صورتكم تُفتح بالاشتراك. طقم الصندوق (ملصقان وحامل QR) يُرسل هدية لكل اشتراك مدفوع." },
      { q: "هل يوجد ربط مع Apple Wallet وGoogle Wallet؟", a: "نعم، للاثنين. الزبون يضيف البطاقة إلى Apple Wallet في الآيفون أو إلى Google Wallet في أندرويد، وتتحدث تلقائياً مع كل عملية. الرسائل والتذكيرات من المشروع تصل كإشعار في الهاتف." },
      { q: "كيف نبدأ؟", a: "تفتحون حساباً وتدخلون تفاصيل المشروع والمكافأة. تحصلون على رمز QR للطباعة ويمكن البدء مجاناً، حتى 10 زبائن، بدون بطاقة ائتمان. الاشتراك يشمل تجربة مجانية 14 يوماً، ثم {$m} شهرياً. يمكن الإلغاء في أي وقت." },
    ],
  },
  final: {
    title: "جاهزون لعودة الزبائن؟",
    text: "تفتحون حساباً، تصممون البطاقة وتبدؤون اليوم. بدون التزام.",
    cta: "ابدأوا الآن",
    support: "أسئلة؟ راسلونا عبر واتساب",
  },
  footer: {
    tagline: "بطاقة ولاء رقمية للمشاريع",
    support: "الدعم عبر واتساب",
    nav: "روابط",
    terms: "شروط الاستخدام (بالعبرية)",
    privacy: "سياسة الخصوصية (بالعبرية)",
    accessibility: "بيان الإتاحة (بالعبرية)",
    login: "دخول أصحاب المشاريع",
    contact: "تحدثوا معنا",
    links: "كل الروابط",
    rights: "© 2026 Perkly",
  },
};

const en: Copy = {
  dir: "ltr",
  meta: {
    title: "Perkly — Digital loyalty cards for small businesses",
    description: "Digital loyalty cards in your business's own design: stamps, balance, buy X get the next free, appointments, library loans, prepaid passes, gift cards, club discounts, periodic service, coupons and classes. QR sign-up, Apple Wallet and Google Wallet, and a dashboard. 14-day free trial.",
    ogAlt: "Perkly: a digital loyalty card on a customer's phone",
  },
  nav: { skip: "Skip to content", products: "Card types", how: "How it works", examples: "Who it's for", pricing: "Pricing", faq: "FAQ", login: "Sign in", cta: "Get started", menu: "Menu", close: "Close menu", lang: "Language", home: "Perkly, home page" },
  hero: {
    badge: "Digital cards for businesses",
    title: "A digital card that fits your business.",
    titleAccent: "that fits your business.",
    text: "Loyalty cards, appointments, passes and libraries, in your design and on your customers' phones. No app to download, and staff update it with a scan.",
    cta: "Let's start",
    demo: "See how it works",
    price: "{$m} a month",
    priceNote: "14-day free trial · no setup fee",
    bigPrice: "{$c}", bigPer: "a month", bigNote: "with a one-year commitment", orMonthly: "or {$m} a month with no commitment", sticker: "Only", stickerPer: "a month",
    points: ["No app for customers to download", "Any phone or tablet at the counter", "Hebrew, Arabic and English"],
    sceneLabel: "Illustration: a RAZI balance card in the phone's wallet, with a gift card and a barbershop stamp card beside it",
    wallet: { title: "Wallet", balance: "My balance", back: "5% back on every purchase", member: "Member", memberName: "Noa", scan: "Scan at the counter", stamps: "7/10 stamps", gift: "Gift card", giftFrom: "From: Maya", giftTo: "For Noa, happy birthday" },
    myCard: "My card",
    qrCaption: "Show this code at the counter",
  },
  start: {
    eyebrow: "How do I start?",
    title: "Four short steps, from your phone.",
    steps: [
      { title: "Leave your details", text: "Name, phone and business name, so we can help if anything gets stuck." },
      { title: "Choose a card", text: "By type of business: stamps, appointments, passes, balance and more." },
      { title: "Design it", text: "Name, reward and colors, with a live preview of the card on a phone." },
      { title: "Start working", text: "Create an account, put the QR by the register, and customers join." },
    ],
    cta: "Let's start",
    help: "Rather have us help? Message us on WhatsApp",
  },
  how: {
    eyebrow: "How it works",
    title: "Three steps and you're live.",
    steps: [
      { title: "Create your program", text: "Set the reward and how many stamps it takes. The card is designed in your colours and logo, and you see it before it goes live." },
      { title: "Customers join", text: "They scan a QR code at the counter, enter a name and phone number, and get a personal card. No app, and it can live in their phone wallet." },
      { title: "Staff stamp", text: "Staff scan the customer's code or search by name, and confirm with one tap. When the card is full, the reward is redeemed on the same screen." },
    ],
    ruleTitle: "How stamps are counted",
    rule: "The business decides how many stamps fill a card, for example 10. Staff add a stamp on each qualifying visit. When the card is full the reward is ready, and redeeming the reward does not count as a stamp.",
    tabs: { label: "Product demo", try: "Try it yourself", video: "Short video" },
  },
  demo: {
    badge: "Demo · nothing is saved",
    intro: "This is what staff see when they add a stamp:",
    add: "Add a stamp",
    added: "Stamp added",
    readyTitle: "The reward is ready!",
    readyText: "At this point staff confirm the redemption, and the customer starts a new card.",
    reset: "Reset and try again",
    of: "of",
    left: (k: number, reward: string) => (k === 1 ? `1 more for a ${reward}` : `${k} more for a ${reward}`),
    ready: "Reward ready",
    live: (n: number, t: number) => `Stamp added. ${n} of ${t}.`,
    liveReady: "The card is full. The reward is ready.",
    liveReset: "The demo was reset.",
    stampsOf: (n: number, t: number) => `${n} of ${t} stamps`,
  },
  video: {
    play: "Play the video: Perkly in 20 seconds",
    caption: "Silent video, in Hebrew.",
    error: "The video didn't load. You can try the demo in the other tab.",
  },
  examples: {
    eyebrow: "Who it's for",
    title: "Every business gets its own card.",
    text: "Pick a type of business to see how its card could look. Each business chooses its logo, colours, stamp icon, texts and background image.",
    pick: "Choose a type of business",
    prev: "Previous example",
    next: "Next example",
    position: (i: number, n: number) => `${i} of ${n}`,
    rewardLine: (t: number, reward: string) => `${t} stamps = ${reward}`,
    note: "The business names in these examples are made up.",
    list: [
      { key: "cafe", kind: "Café", name: "Café Icon", reward: "free coffee", target: 10, filled: 7 },
      { key: "barber", kind: "Barbershop", name: "Alon Barbers", reward: "free haircut", target: 10, filled: 9 },
      { key: "pizza", kind: "Pizzeria", name: "Nona Pizza", reward: "free pizza", target: 6, filled: 4 },
      { key: "icecream", kind: "Ice cream", name: "Mika's Ice Cream", reward: "free scoop", target: 8, filled: 5 },
      { key: "studio", kind: "Studio", name: "Maya Studio", reward: "free class", target: 8, filled: 3 },
      { key: "bakery", kind: "Bakery", name: "Rachel's Bakery", reward: "free pastry", target: 10, filled: 6 },
    ] as Example[],
  },
  products: {
    eyebrow: "Card types",
    title: "12 cards, for every kind of business.",
    text: "Each business picks the card that fits it. All of them come with your colours and logo, QR sign-up, Apple Wallet and Google Wallet, a staff station and a dashboard.",
    forLabel: "For:",
    memberLabel: "Member",
    member: "Dana",
    prev: "Previous",
    next: "Next",
    scrollHint: "Swipe sideways for every card",
    items: [
      { key: "stamps", biz: "Noam Café", fields: [{ label: "Stamps", value: "7/10" }, { label: "Rewards ready", value: "1" }], name: "Stamp card", fits: "Cafés, barbers, restaurants, ice cream shops", text: "A stamp on every visit; when the card is full, the reward is ready.", points: ["You set the stamps and the reward", "Rewards can be saved for later"], face: { label: "Stamps", value: "7/10", sub: "3 more to a free coffee" } },
      { key: "cashback", biz: "Corner Market", fields: [{ label: "On every purchase", value: "4.5%" }, { label: "Purchases this month", value: "3" }], name: "Balance card", fits: "Supermarkets, shops, grocers", text: "A percentage of every purchase comes back as balance for the next one.", points: ["You set the percentage", "An optional minimum balance to use"], face: { label: "My balance", value: "{$bal}", sub: "4.5% of every purchase" } },
      { key: "average", biz: "Grain Bakery", fields: [{ label: "Average so far", value: "{$avg}" }, { label: "Next purchase", value: "Free in 2" }], name: "Buy X, next one free", fits: "Supermarkets, bakeries, food shops", text: "Staff type each purchase amount. After X purchases, the next is free, worth their average.", points: ["An optional cap on the reward", "Customers see how many purchases are left"], face: { label: "Purchase", value: "3/5", sub: "Average so far: {$avg}" } },
      { key: "appointments", biz: "Glow Clinic", fields: [{ label: "Service", value: "Facial" }, { label: "Reminder", value: "Day before" }], name: "Appointment card", fits: "Clinics, beauty salons, therapists", text: "The next appointment is on the card, with reminders the day before, that morning and an hour before.", points: ["A calendar with free slots and services", "Optional add-on: stamps, points or balance"], face: { label: "Next appointment", value: "Tue 10:30", sub: "Reminder the day before" } },
      { key: "library", biz: "City Library", fields: [{ label: "Books with you", value: "2" }, { label: "Extend", value: "From the card" }], name: "Library card", fits: "Libraries, equipment lending", text: "The reader's books and return dates are on the card, with reminders a week before, the day before and on the day.", points: ["Readers extend from the card, within your limit", "Every book out, and who is late"], face: { label: "Return by", value: "Wed 3.12", sub: "2 books with you" } },
      { key: "entry", biz: "Village Pool", fields: [{ label: "On the card", value: "3 family" }, { label: "Guests", value: "2 entries" }], name: "Entry & membership", fits: "Pools, gyms, country clubs, sports clubs", text: "A membership until a date or prepaid entries, the whole family on one card, and guest entries. At the gate, scan and see the photo and whether it's valid.", points: ["A photo of every member, also in iPhone Wallet", "A warning when the same card comes in again soon after"], face: { label: "Member until", value: "30.9", sub: "2 guest entries" } },
      { key: "pass", biz: "Pilates Studio", fields: [{ label: "Valid until", value: "1.3" }, { label: "Pass", value: "10 entries" }], name: "Prepaid pass", fits: "Gyms, studios, car washes, laundromats", text: "Customers buy a number of entries upfront; the card counts down until they run out or expire.", points: ["A reminder when 2 entries are left", "And a week before it expires"], face: { label: "Entries left", value: "7", sub: "Valid until 1.3" } },
      { key: "gift", biz: "Bistro 8", fields: [{ label: "From", value: "Maya" }, { label: "Use it", value: "At the counter" }], name: "Gift card", fits: "Restaurants, spas, clothing shops", text: "Bought at the counter: load an amount and send the card to the person receiving it. The balance goes down with every purchase.", points: ["Saved in the recipient's wallet", "Always shows what is left"], face: { label: "Gift balance", value: "{$gift}", sub: "Use it when you buy here" } },
      { key: "club", biz: "Pharm Plus", fields: [{ label: "Member since", value: "2026" }, { label: "Show it", value: "Every purchase" }], name: "Club card", fits: "Shops, pharmacies, small chains", text: "Customers show the card and get a fixed discount on every purchase.", points: ["You set the discount", "The easiest one to explain to staff"], face: { label: "Club member", value: "10% off", sub: "Show it with every purchase" } },
      { key: "service", biz: "Cohen Garage", fields: [{ label: "Service", value: "10,000 km" }, { label: "Reminder", value: "Month & week before" }], name: "Periodic service", fits: "Garages, vets, opticians, technicians", text: "The next service date is on the card, with reminders a month and a week before.", points: ["\"Done today\" sets the next one", "Name the service your way"], face: { label: "Next service", value: "3.2027", sub: "Reminders a month and a week before" } },
      { key: "coupon", biz: "Burger Bar", fields: [{ label: "Valid until", value: "31.12" }, { label: "Use", value: "Once" }], name: "One-time coupon", fits: "Campaigns, openings, new customers", text: "Everyone who joins from the link or QR gets a coupon for one use, until a date you set.", points: ["Used? The card shows it", "New customers join your list"], face: { label: "Your coupon", value: "Free coffee", sub: "Valid until 31.12" } },
      { key: "attendance", biz: "Judo Class", fields: [{ label: "Next session", value: "Tue 17:00" }, { label: "Next payment", value: "1.12" }], name: "Classes and workshops (Perkly Workshops)", fits: "Classes, workshops, after-school clubs, kids' studios", text: "Groups with a schedule of sessions. Each participant's card shows the next session, attendance, the sessions left and the next payment.", points: ["A reminder before every session and the day before payment", "Attendance by list or by scan, messages to the group"], face: { label: "Kids judo", value: "Tue 17:00", sub: "Attended 8 of 9 · 5 left" } },
    ],
  },
  fit: {
    title: "Made for businesses customers come back to.",
    items: [
      { key: "cafe", title: "Café", text: "The tenth coffee is free. A stamp takes seconds at the counter, even at rush hour." },
      { key: "barber", title: "Barbershop", text: "A free haircut after a set number of visits. Customers see what's left on their phone." },
      { key: "pizza", title: "Restaurant", text: "A dish or dessert on the house for regulars. Several branches, one card." },
    ],
  },
  journey: {
    eyebrow: "What the customer sees",
    title: "One minute at the counter, and the card is theirs.",
    steps: [
      { title: "Join", text: "Scan the QR code, enter a name and phone number." },
      { title: "Save", text: "Add it to the phone wallet or keep the link." },
      { title: "Collect", text: "Show the code with each purchase and get a stamp." },
      { title: "Enjoy", text: "When the card is full, the reward is redeemed at the counter." },
    ],
  },
  manage: {
    eyebrow: "For business owners",
    title: "See who comes back, and who stopped coming.",
    text: "One dashboard for the whole business: customers, stamps, rewards and staff activity.",
    points: [
      "Stats for any time range",
      "History of every stamp and redemption, with the staff member's name",
      "Alerts on unusual activity by a customer or a staff member",
      "Export your customer list to CSV",
    ],
    controlsTitle: "Stamp controls",
    controls: [
      "Each staff member has a personal login, and removing access takes effect immediately",
      "A request sent again after a dropped connection is not counted twice",
      "Staff can't see the customer list or change settings",
    ],
    demoLabel: "Demo data",
    range: ["Today", "30 days", "All"],
    stats: [
      { label: "Customers", value: "312" },
      { label: "Joined this month", value: "47" },
      { label: "Stamps", value: "1,186" },
      { label: "Rewards waiting", value: "23" },
    ],
    alert: "Unusual activity: 4 stamps for one customer in the last hour",
    staffTitle: "Staff activity today",
    staff: [
      { name: "Dana", detail: "18 stamps · 3 redemptions" },
      { name: "Yossi", detail: "11 stamps · 1 redemption" },
    ],
    recentTitle: "Recent activity",
    recent: [
      { text: "Noa K. got a stamp", time: "2 min ago" },
      { text: "New customer joined via QR", time: "31 min ago" },
    ],
  },
  trust: {
    title: "We're new, and looking for our first businesses.",
    text: "We don't have testimonials to show yet, so we won't make any up. Want to see how it would look for your business? We'll walk through it together in a short call.",
    cta: "Talk to us on WhatsApp",
    waText: "Hi, I'd like to hear about Perkly",
  },
  pricing: {
    eyebrow: "Pricing",
    title: "Simple pricing, no surprises.",
    sub: {
      name: "Perkly subscription",
      price: "{$m}",
      was: "{$was}",
      wasLabel: "instead of",
      per: "a month",
      note: "14-day free trial · no setup fee",
      desc: "For a business that wants customers back",
      monthlySub: "No commitment, cancel any time",
      features: ["Unlimited customers", "Full design: your logo, background image and stamp", "Your own banner in Google Wallet", "Staff station and staff invites", "Dashboard, history and alerts", "Hebrew, Arabic and English"],
      cta: "Get started",
    },
    launch: { tag: "Launch offer", text: "The first 20 businesses pay {$launch} a month, for good. Type the code on the payment page:", copy: "Copy code", copied: "Code copied" },
    cycle: { label: "Billing period", monthly: "Monthly", yearly: "Yearly", save: "Save {$save}%", commit: "One-year commitment", noCommit: "No commitment", commitSave: "Half price with a one-year commitment" },
    commit: { price: "{$c}", per: "a month", sub: "Charged monthly, committed for 12 months", cancel: "Cancel before the year ends and the charge continues for two more months (or until the year ends, if less is left), then the subscription ends." },
    free: { name: "Free", desc: "For a small start", price: "{$0}", sub: "No credit card", features: ["Up to 10 customers", "Ready designs, colors and icons", "QR sign-up and stamps at the counter"], cta: "Start for free" },
    yearly: { badge: "Recommended", price: "{$ym}", per: "a month", sub: "{$y} billed yearly" },
    kit: {
      tag: "Gift for subscribers",
      name: "Counter kit",
      was: "{$k}",
      wasLabel: "Instead of",
      price: "Free",
      per: "with any paid plan",
      items: ["2 posters with your logo and QR code", "A QR stand for the counter"],
      noSub: "A gift from Perkly to every business with a paid subscription, on any plan. We send it after the first charge.",
      cta: "Questions about the kit on WhatsApp",
      waText: "Hi, I have a question about the Perkly counter kit",
      sceneLabel: "Illustration of the counter kit: two posters and a QR stand on a counter",
      poster1: "Collect stamps. Get a reward.",
      poster2: "10 stamps = free coffee",
      stand: "Scan for your card",
      scan: "Scan to join",
    },
  },
  faq: {
    eyebrow: "FAQ",
    title: "Questions business owners ask",
    items: [
      { q: "Do customers need to download an app?", a: "No. Customers scan a QR code, sign up with a name and phone number, and get a personal link to their card. They can add it to their home screen." },
      { q: "Do I need to buy equipment?", a: "No. The staff station runs in the browser of any phone or tablet with a camera. You can print the QR code yourself, and paid subscribers get a counter kit as a gift." },
      { q: "How do you prevent unearned stamps?", a: "Each staff member has a personal login, and every action is logged with their name. The system flags unusual activity, and a staff member's access can be removed immediately." },
      { q: "What happens when the card is full?", a: "The reward is ready. You choose whether it's redeemed right away, or saved while the customer keeps collecting on a new card. You can also set an expiry for rewards." },
      { q: "How much does it cost?", a: "{$m} a month, no setup fee, with a 14-day free trial. You can also start without a subscription: up to 10 customers, with the ready designs, colors and icons. Your logo, a background image and a stamp from your own image come with a subscription. The counter kit (2 posters and a QR stand) is a gift with any paid subscription." },
      { q: "Does it work with Apple Wallet and Google Wallet?", a: "Yes, both. Customers add the card to Apple Wallet on iPhone or Google Wallet on Android, and it updates by itself with every action. Messages and reminders from the business arrive as phone notifications." },
      { q: "How do I get started?", a: "Open an account and enter your business and reward details. You get a QR code to print and can start free, up to 10 customers, with no payment card. A subscription starts with a 14-day free trial, then {$m} a month. Cancel anytime." },
    ],
  },
  final: {
    title: "Ready for customers to come back?",
    text: "Open an account, design your card and start today. No commitment.",
    cta: "Get started",
    support: "Questions? Message us on WhatsApp",
  },
  footer: {
    tagline: "Digital loyalty cards for businesses",
    support: "WhatsApp support",
    nav: "Links",
    terms: "Terms of use (Hebrew)",
    privacy: "Privacy policy (Hebrew)",
    accessibility: "Accessibility statement (Hebrew)",
    login: "Business sign-in",
    contact: "Talk to us",
    links: "All links",
    rights: "© 2026 Perkly",
  },
};

const RAW: Record<Lang, Copy> = { he, ar, en };
export type { Copy };

/** Texts with prices for one market (lib/pricing.ts), made once per language and currency. */
const filled = new Map<string, Copy>();
// Abroad (dollar prices) there is no counter kit (it is shipped from Israel) and, for now, no yearly plan:
// these answers replace the ones that mention them. The site abroad is English only.
const ABROAD_FAQ: Partial<Record<Lang, Record<string, string>>> = {
  en: {
    "Do I need to buy equipment?": "No. The staff station runs in the browser of any phone or tablet with a camera. You print the QR code sign yourself, straight from the dashboard.",
    "How much does it cost?": "{$m} a month, no setup fee, with a 14-day free trial. You can also start without a subscription: up to 10 customers, with the ready designs, colors and icons. Your logo, a background image and a stamp from your own image come with a subscription.",
  },
};
function abroad(c: Copy, lang: Lang): Copy {
  const answers = ABROAD_FAQ[lang];
  if (!answers) return c;
  return { ...c, faq: { ...c.faq, items: c.faq.items.map((it) => (answers[it.q] ? { ...it, a: answers[it.q] } : it)) } };
}

/** Whether the counter kit and the yearly plan are sold in this currency (only in Israel for now). */
export function kitOffered(currency: Currency): boolean {
  return currency === "ILS";
}

export function copyFor(lang: Lang, currency: Currency): Copy {
  const key = `${lang}:${currency}`;
  let c = filled.get(key);
  if (!c) { c = withPrices(kitOffered(currency) ? RAW[lang] : abroad(RAW[lang], lang), currency, lang); filled.set(key, c); }
  return c;
}
/** Shekel prices (Israel). Components that show prices use copyFor with the visitor's currency. */
export const COPY: Record<Lang, Copy> = { he: copyFor("he", "ILS"), ar: copyFor("ar", "ILS"), en: copyFor("en", "ILS") };

export function waLink(text: string) {
  return `https://wa.me/${WHATSAPP_INTL}?text=${encodeURIComponent(text)}`;
}

/** Links that keep the chosen language. */
export const HOME: Record<Lang, string> = { he: "/", ar: "/ar", en: "/en" };

export function hrefs(lang: Lang) {
  const q = lang === "he" ? "" : `?lang=${lang}`;
  return {
    home: HOME[lang],
    signup: `/start${q}`,
    contact: `/contact${q}`,
    login: `/login${q}`,
    terms: `/terms${q}`,
    privacy: `/privacy${q}`,
    accessibility: `/accessibility${q}`,
  };
}
