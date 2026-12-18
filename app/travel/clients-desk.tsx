"use client";
// Perkly Travel around the client: the list of client files, one file (the family and their passports, the deals and
// their flights with live data, the account, documents, and everything sent), the flights board, and what has to be
// set up for live data and SMS. Used inside the agency's screens (travel-desk.tsx).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { post, type ApiResult } from "../../lib/api";
import { showDate } from "../../lib/travel";
import { crmWords, DEAL_STATUSES, LEDGER_KINDS, PAY_METHODS, RELATIONS, shekels, shortClock } from "../../lib/travel-crm";

type Lang = "he" | "ar" | "en";
type Act = (b: Record<string, unknown>) => Promise<ApiResult>;

type ClientRow = { id: string; number: number; name: string; phone: string | null; email: string | null; address: string | null; notes: string | null; sms: number; marketing: number; people: number; next_flight: string | null; next_dest: string | null; balance: number; changes: number };
type Setup = { vault: boolean; sources: string[]; sms: boolean; mail: boolean; usage: Record<string, number>; sms_from: string | null };
type ListData = { clients: ClientRow[]; today: string; lang: string; setup: Setup };
type Person = { id: string; relation: string; name: string; name_latin: string | null; birth_date: string | null; phone: string | null; email: string | null; id_last4: string | null; passport_last4: string | null; passport_country: string | null; passport_expiry: string | null; passport_photo: string | null; photo_delete_after: string | null };
type Deal = { id: string; dest: string; ref: string | null; status: string; price: number | null; insurance: string | null; insurer: string | null; policy: string | null; hotel: string | null; notes: string | null; out_date: string; ret_date: string | null };
type Flight = {
  id: string; trip: string; leg: string; ident: string; dep_date: string; dep_time: string | null; from_code: string | null; to_code: string | null; arr_date: string | null; arr_time: string | null;
  status: string; dep_sched: string | null; dep_est: string | null; dep_act: string | null; arr_sched: string | null; arr_est: string | null; arr_act: string | null;
  dep_terminal: string | null; dep_gate: string | null; arr_terminal: string | null; baggage: string | null; source: string | null; checked: string | null; changed: string | null; people: string[];
};
type FlightEvent = { id: string; flight: string; kind: string; text: string; told: number; seen: string | null; at: string };
type Ledger = { id: string; trip: string | null; kind: string; amount: number; method: string | null; date: string; reference: string | null; note: string | null; voided: string | null };
type FileRow = { id: string; person: string | null; trip: string | null; kind: string; name: string; mime: string; bytes: number; created: string; delete_after: string | null };
type Notice = { id: string; person: string | null; channel: string; dest: string | null; status: string; error: string | null; text: string; at: string };
type Card = { id: string; trip: string; trv_person: string | null; trip_key: string; google_wallet: string | null; apple: number };
type FileData = {
  client: ClientRow; people: Person[]; deals: Deal[]; flights: Flight[]; events: FlightEvent[]; ledger: Ledger[]; account: { charged: number; paid: number; balance: number };
  files: FileRow[]; notices: Notice[]; access: { what: string; person: string | null; at: string; who: string }[]; cards: Card[];
  warnings: { person: string; trip: string; kind: "expired" | "short" | "missing" }[]; vault: boolean;
};

const T = {
  he: {
    clients: "לקוחות", board: "לוח טיסות", newClient: "לקוח חדש", search: "חיפוש: שם, מס׳ לקוח, טלפון, 4 ספרות אחרונות של ת״ז או דרכון",
    noClients: "עוד אין לקוחות. פותחים תיק לקוח, מוסיפים את בני המשפחה ואת הדרכונים, ואז עסקה וטיסות.", noMatch: "אין לקוחות שמתאימים לחיפוש.",
    colNo: "מס׳", colName: "לקוח", colPeople: "נפשות", colNext: "טיסה קרובה", colBalance: "יתרה", colChanges: "שינויים", open: "פתיחה", back: "← כל הלקוחות",
    fileTabs: { people: "משפחה ודרכונים", deals: "עסקאות וטיסות", account: "כרטסת", docs: "מסמכים", log: "יומן" } as Record<string, string>,
    clientNo: "תיק", edit: "עריכה", save: "שמירה", saving: "שומר...", cancel: "ביטול", close: "סגירה", remove: "הסרה", saved: "נשמר", add: "הוספה",
    name: "שם מלא", phone: "טלפון", email: "אימייל", address: "כתובת", notes: "הערות פנימיות", smsOk: "עדכוני טיסה ב־SMS", marketingOk: "מסכים/ה לקבל דיוור",
    archiveClient: "סגירת התיק", confirmArchive: "לסגור את התיק? אי אפשר כשיש עסקה עתידית.", yesArchive: "כן, לסגור",
    person: "בן משפחה", newPerson: "הוספת בן משפחה", relation: "קרבה", latin: "שם באנגלית (כמו בדרכון)", birth: "תאריך לידה", idNo: "ת״ז", passportNo: "מס׳ דרכון", country: "מדינה (ISR)", expiry: "תוקף הדרכון",
    sealedHint: "ת״ז ומספר דרכון נשמרים מוצפנים. רואים רק 4 ספרות אחרונות; הצגה מלאה נרשמת ביומן.", keepHint: "ריק = בלי שינוי", show: "הצגה", hide: "הסתרה",
    photo: "צילום דרכון", upload: "העלאה", view: "צפייה", deletePhoto: "מחיקת הצילום", photoUntil: (d: string) => `יימחק אוטומטית ב־${d}`,
    vaultOff: "מפתח ההצפנה (TRAVEL_DATA_KEY) לא מוגדר: אי אפשר לשמור ת״ז, דרכונים וצילומים.",
    warn: { expired: "הדרכון פג לפני הטיסה", short: "הדרכון בתוקף פחות מ־6 חודשים אחרי החזרה", missing: "חסר תוקף דרכון" } as Record<string, string>,
    deals: "עסקאות", newDeal: "עסקה חדשה", dest: "יעד", status: "סטטוס", ref: "מס׳ הזמנה", price: "מחיר ללקוח (₪)", insurance: "ביטוח נסיעות", insYes: "יש", insNo: "אין", insUnknown: "לא ידוע",
    insurer: "חברת ביטוח", policy: "מס׳ פוליסה", hotel: "מלון / לינה", dealNotes: "הערות", start: "תאריך יציאה", end: "תאריך חזרה", datesHint: "אחרי שמוסיפים טיסות, התאריכים נקבעים לפיהן.",
    dealStatus: { quote: "הצעה", booked: "הוזמן", paid: "שולם", traveling: "בנסיעה", done: "הסתיים", canceled: "בוטל" } as Record<string, string>,
    removeDeal: "מחיקת העסקה", confirmRemoveDeal: "למחוק את העסקה? הכרטיסים בארנק של הנוסעים יפסיקו לעבוד.", yesRemove: "כן, למחוק",
    flights: "טיסות", addFlight: "הוספת טיסה", flight: "טיסה", leg: "כיוון", legOut: "הלוך", legRet: "חזור", legOther: "אחר", ident: "מספר טיסה (LY 381)", depDate: "תאריך המראה", depTime: "שעה (לא חובה)",
    from: "משדה", to: "לשדה", travelers: "מי טס", flightHint: "מקלידים מספר טיסה ותאריך: השדות והשעות מגיעים ממקור הנתונים, והטיסה במעקב עד הנחיתה.",
    refresh: "בדיקה עכשיו", checked: "נבדק", noData: "אין עדיין נתונים חיים", sched: "מתוכנן", est: "משוער", terminal: "טרמינל", gate: "שער", baggage: "מסוע",
    cards: "כרטיסים בארנק", inWallet: "בארנק", notInWallet: "עוד לא", openCard: "פתיחה", sendCards: "שליחת הכרטיסים במייל", sentCards: (n: number) => `נשלחו ${n} מיילים`,
    noDeals: "אין עסקאות. פותחים עסקה (יעד, מחיר, ביטוח) ומוסיפים לה טיסות.", noPeopleToFly: "קודם מוסיפים בני משפחה",
    changes: "שינויים בטיסות", markSeen: "ראיתי", told: (n: number) => `נשלח ל־${n}`, keptOnly: "נשמר בתיק בלבד",
    account: "כרטסת", charged: "חיובים", paid: "שולם", balance: "יתרה לתשלום", credit: "זכות ללקוח", kind: "סוג", amount: "סכום (₪)", method: "אמצעי", date: "תאריך", reference: "אסמכתא", note: "הערה", forDeal: "עסקה",
    kinds: { charge: "חיוב", payment: "תשלום", refund: "החזר" } as Record<string, string>,
    methods: { cash: "מזומן", transfer: "העברה", card: "אשראי", bit: "ביט", check: "צ׳ק", other: "אחר" } as Record<string, string>,
    voidRow: "ביטול שורה", voided: "בוטל", ledgerHint: "רישום בלבד: לא מחייב כרטיס ולא מפיק חשבונית.", noLedger: "אין עדיין תנועות.",
    docs: "מסמכים", uploadDoc: "העלאת מסמך (PDF או תמונה, עד 8MB)", docFor: "שייך לעסקה", none: "—", noDocs: "אין מסמכים.", deleteFile: "מחיקה",
    log: "נשלח ללקוח", access: "מי צפה בפרטים רגישים", channel: { wallet: "ארנק", email: "מייל", sms: "SMS" } as Record<string, string>,
    nstatus: { sent: "נשלח", failed: "נכשל", skipped: "לא נשלח" } as Record<string, string>, noLog: "עוד לא נשלח דבר.",
    boardTitle: "טיסות ב־14 הימים הקרובים", boardEmpty: "אין טיסות בימים הקרובים.", recent: "שינויים אחרונים", colClient: "לקוח", colFlight: "טיסה", colRoute: "מסלול", colTime: "שעה", colStatus: "מצב", colTravelers: "נוסעים",
    setup: "חיבורים", setupIntro: "כדי שהטיסות יתעדכנו לבד והלקוחות יקבלו SMS, צריך להגדיר את המפתחות האלה כ־secrets ב־Cloudflare.",
    sVault: "הצפנת ת״ז, דרכונים ומסמכים (TRAVEL_DATA_KEY)", sSources: "נתוני טיסות חיים (AEROAPI_KEY / AVIATIONSTACK_KEY / AERODATABOX_KEY)", sSms: "SMS דרך Pulseem (PULSEEM_API_KEY)", sMail: "מייל",
    on: "מחובר", off: "לא מחובר", usage: (n: number) => `${n} בדיקות החודש`, smsFrom: "שם השולח ב־SMS (3–11 אותיות באנגלית או ספרות, רשום ב־Pulseem)",
    errors: {
      name_required: "חסר שם", bad_phone: "טלפון לא תקין", bad_email: "אימייל לא תקין", bad_relation: "קרבה לא תקינה", bad_latin: "שם באנגלית: אותיות לטיניות בלבד", bad_birth: "תאריך לידה לא תקין",
      bad_id: "ת״ז לא תקינה (ספרת ביקורת)", bad_passport: "מס׳ דרכון: 5–12 אותיות וספרות", bad_country: "מדינה: קוד של 2–3 אותיות", bad_expiry: "תוקף לא תקין", vault_not_configured: "ההצפנה לא מוגדרת: אי אפשר לשמור פרטים רגישים",
      self: "אי אפשר להסיר את הלקוח עצמו", has_trips: "יש לתיק עסקה עתידית", dest_required: "חסר יעד", bad_status: "סטטוס לא תקין", bad_price: "מחיר לא תקין", bad_date: "תאריך לא תקין",
      bad_ident: "מספר טיסה לא תקין (למשל LY 381)", bad_time: "שעה לא תקינה", bad_airport: "קוד שדה: 3 אותיות (TLV)", no_travelers: "בוחרים לפחות נוסע אחד", no_sources: "לא מוגדר מקור נתוני טיסות",
      bad_kind: "סוג לא תקין", bad_amount: "סכום לא תקין", bad_type: "רק PDF או תמונה", too_large: "הקובץ גדול מדי", bad_sender: "שם שולח: 3–11 אותיות באנגלית או ספרות",
      rate_limited: "יותר מדי פעולות, נסו שוב בעוד כמה דקות", forbidden: "רק לבעלים", not_found: "לא נמצא", generic: "משהו השתבש, נסו שוב", network: "אין חיבור, נסו שוב",
    } as Record<string, string>,
  },
  ar: {
    clients: "العملاء", board: "لوحة الرحلات", newClient: "عميل جديد", search: "بحث: اسم، رقم العميل، هاتف، آخر 4 أرقام من الهوية أو الجواز",
    noClients: "لا يوجد عملاء بعد. افتحوا ملف عميل، أضيفوا أفراد العائلة وجوازاتهم، ثم صفقة ورحلات.", noMatch: "لا يوجد عملاء مطابقون.",
    colNo: "رقم", colName: "العميل", colPeople: "أفراد", colNext: "رحلة قريبة", colBalance: "الرصيد", colChanges: "تغييرات", open: "فتح", back: "← كل العملاء",
    fileTabs: { people: "العائلة والجوازات", deals: "الصفقات والرحلات", account: "الحساب", docs: "المستندات", log: "السجل" } as Record<string, string>,
    clientNo: "ملف", edit: "تعديل", save: "حفظ", saving: "جارٍ الحفظ...", cancel: "إلغاء", close: "إغلاق", remove: "إزالة", saved: "تم الحفظ", add: "إضافة",
    name: "الاسم الكامل", phone: "الهاتف", email: "البريد", address: "العنوان", notes: "ملاحظات داخلية", smsOk: "تحديثات الرحلة عبر SMS", marketingOk: "موافق/ة على تلقي رسائل تسويقية",
    archiveClient: "إغلاق الملف", confirmArchive: "إغلاق الملف؟ غير ممكن مع صفقة مستقبلية.", yesArchive: "نعم، أغلق",
    person: "فرد من العائلة", newPerson: "إضافة فرد", relation: "القرابة", latin: "الاسم بالإنجليزية (كما في الجواز)", birth: "تاريخ الميلاد", idNo: "الهوية", passportNo: "رقم الجواز", country: "الدولة (ISR)", expiry: "صلاحية الجواز",
    sealedHint: "رقم الهوية ورقم الجواز محفوظان مشفّرين. تظهر آخر 4 أرقام فقط؛ العرض الكامل يُسجَّل.", keepHint: "فارغ = بلا تغيير", show: "عرض", hide: "إخفاء",
    photo: "صورة الجواز", upload: "رفع", view: "عرض", deletePhoto: "حذف الصورة", photoUntil: (d: string) => `تُحذف تلقائياً في ${d}`,
    vaultOff: "مفتاح التشفير (TRAVEL_DATA_KEY) غير مُعرّف: لا يمكن حفظ الهويات والجوازات والصور.",
    warn: { expired: "الجواز منتهٍ قبل الرحلة", short: "الجواز صالح أقل من 6 أشهر بعد العودة", missing: "صلاحية الجواز ناقصة" } as Record<string, string>,
    deals: "الصفقات", newDeal: "صفقة جديدة", dest: "الوجهة", status: "الحالة", ref: "رقم الحجز", price: "السعر للعميل (₪)", insurance: "تأمين السفر", insYes: "يوجد", insNo: "لا يوجد", insUnknown: "غير معروف",
    insurer: "شركة التأمين", policy: "رقم البوليصة", hotel: "الفندق / الإقامة", dealNotes: "ملاحظات", start: "تاريخ الذهاب", end: "تاريخ العودة", datesHint: "بعد إضافة الرحلات تُحدَّد التواريخ حسبها.",
    dealStatus: { quote: "عرض", booked: "محجوز", paid: "مدفوع", traveling: "في السفر", done: "انتهى", canceled: "أُلغي" } as Record<string, string>,
    removeDeal: "حذف الصفقة", confirmRemoveDeal: "حذف الصفقة؟ ستتوقف بطاقات المسافرين في المحفظة.", yesRemove: "نعم، احذف",
    flights: "الرحلات", addFlight: "إضافة رحلة", flight: "رحلة", leg: "الاتجاه", legOut: "ذهاب", legRet: "عودة", legOther: "أخرى", ident: "رقم الرحلة (LY 381)", depDate: "تاريخ الإقلاع", depTime: "الساعة (اختياري)",
    from: "من مطار", to: "إلى مطار", travelers: "من يسافر", flightHint: "اكتبوا رقم الرحلة والتاريخ: المطارات والأوقات تأتي من مصدر البيانات، والرحلة متابَعة حتى الهبوط.",
    refresh: "فحص الآن", checked: "فُحص", noData: "لا معطيات حية بعد", sched: "مجدول", est: "متوقع", terminal: "مبنى", gate: "بوابة", baggage: "حزام الأمتعة",
    cards: "البطاقات في المحفظة", inWallet: "في المحفظة", notInWallet: "ليس بعد", openCard: "فتح", sendCards: "إرسال البطاقات بالبريد", sentCards: (n: number) => `أُرسلت ${n} رسائل`,
    noDeals: "لا صفقات. افتحوا صفقة (وجهة، سعر، تأمين) وأضيفوا لها رحلات.", noPeopleToFly: "أضيفوا أفراد العائلة أولاً",
    changes: "تغييرات الرحلات", markSeen: "رأيت", told: (n: number) => `أُرسل إلى ${n}`, keptOnly: "محفوظ في الملف فقط",
    account: "الحساب", charged: "الرسوم", paid: "مدفوع", balance: "المتبقي للدفع", credit: "رصيد للعميل", kind: "النوع", amount: "المبلغ (₪)", method: "الوسيلة", date: "التاريخ", reference: "مرجع", note: "ملاحظة", forDeal: "الصفقة",
    kinds: { charge: "رسوم", payment: "دفعة", refund: "استرداد" } as Record<string, string>,
    methods: { cash: "نقداً", transfer: "تحويل", card: "بطاقة", bit: "Bit", check: "شيك", other: "أخرى" } as Record<string, string>,
    voidRow: "إلغاء السطر", voided: "أُلغي", ledgerHint: "تسجيل فقط: لا يخصم من بطاقة ولا يُصدر فاتورة.", noLedger: "لا حركات بعد.",
    docs: "المستندات", uploadDoc: "رفع مستند (PDF أو صورة، حتى 8MB)", docFor: "تابع للصفقة", none: "—", noDocs: "لا مستندات.", deleteFile: "حذف",
    log: "ما أُرسل للعميل", access: "من اطّلع على التفاصيل الحساسة", channel: { wallet: "المحفظة", email: "بريد", sms: "SMS" } as Record<string, string>,
    nstatus: { sent: "أُرسل", failed: "فشل", skipped: "لم يُرسل" } as Record<string, string>, noLog: "لم يُرسل شيء بعد.",
    boardTitle: "الرحلات في الأيام الـ14 القادمة", boardEmpty: "لا رحلات في الأيام القادمة.", recent: "آخر التغييرات", colClient: "العميل", colFlight: "الرحلة", colRoute: "المسار", colTime: "الساعة", colStatus: "الحالة", colTravelers: "المسافرون",
    setup: "الاتصالات", setupIntro: "لكي تتحدّث الرحلات وحدها ويتلقى العملاء SMS، يجب تعريف هذه المفاتيح كـ secrets في Cloudflare.",
    sVault: "تشفير الهويات والجوازات والمستندات (TRAVEL_DATA_KEY)", sSources: "معطيات رحلات حية (AEROAPI_KEY / AVIATIONSTACK_KEY / AERODATABOX_KEY)", sSms: "SMS عبر Pulseem (PULSEEM_API_KEY)", sMail: "البريد",
    on: "متصل", off: "غير متصل", usage: (n: number) => `${n} فحصاً هذا الشهر`, smsFrom: "اسم المرسل في SMS (3–11 حرفاً لاتينياً أو أرقام، مسجّل في Pulseem)",
    errors: {} as Record<string, string>,
  },
  en: {
    clients: "Clients", board: "Flights board", newClient: "New client", search: "Search: name, client no., phone, last 4 digits of an ID or passport",
    noClients: "No clients yet. Open a client file, add the family and their passports, then a deal and its flights.", noMatch: "No clients match the search.",
    colNo: "No.", colName: "Client", colPeople: "People", colNext: "Next flight", colBalance: "Balance", colChanges: "Changes", open: "Open", back: "← All clients",
    fileTabs: { people: "Family and passports", deals: "Deals and flights", account: "Account", docs: "Documents", log: "Log" } as Record<string, string>,
    clientNo: "File", edit: "Edit", save: "Save", saving: "Saving...", cancel: "Cancel", close: "Close", remove: "Remove", saved: "Saved", add: "Add",
    name: "Full name", phone: "Phone", email: "Email", address: "Address", notes: "Internal notes", smsOk: "Flight updates by SMS", marketingOk: "Agrees to marketing messages",
    archiveClient: "Close the file", confirmArchive: "Close the file? Not possible with an upcoming deal.", yesArchive: "Yes, close",
    person: "Family member", newPerson: "Add a family member", relation: "Relation", latin: "Name in English (as in the passport)", birth: "Date of birth", idNo: "ID no.", passportNo: "Passport no.", country: "Country (ISR)", expiry: "Passport expiry",
    sealedHint: "ID and passport numbers are kept encrypted. Only the last 4 digits show; showing them in full is logged.", keepHint: "Empty = no change", show: "Show", hide: "Hide",
    photo: "Passport photo", upload: "Upload", view: "View", deletePhoto: "Delete photo", photoUntil: (d: string) => `Deleted automatically on ${d}`,
    vaultOff: "The encryption key (TRAVEL_DATA_KEY) isn't set: IDs, passports and photos can't be kept.",
    warn: { expired: "The passport expires before the flight", short: "The passport is valid less than 6 months after the return", missing: "Passport expiry is missing" } as Record<string, string>,
    deals: "Deals", newDeal: "New deal", dest: "Destination", status: "Status", ref: "Booking no.", price: "Price to the client (₪)", insurance: "Travel insurance", insYes: "Yes", insNo: "No", insUnknown: "Unknown",
    insurer: "Insurer", policy: "Policy no.", hotel: "Hotel / stay", dealNotes: "Notes", start: "Departure date", end: "Return date", datesHint: "Once flights are added, the dates follow them.",
    dealStatus: { quote: "Quote", booked: "Booked", paid: "Paid", traveling: "Traveling", done: "Done", canceled: "Canceled" } as Record<string, string>,
    removeDeal: "Delete deal", confirmRemoveDeal: "Delete the deal? The travelers' wallet cards stop working.", yesRemove: "Yes, delete",
    flights: "Flights", addFlight: "Add flight", flight: "Flight", leg: "Direction", legOut: "Outbound", legRet: "Return", legOther: "Other", ident: "Flight no. (LY 381)", depDate: "Departure date", depTime: "Time (optional)",
    from: "From", to: "To", travelers: "Who flies", flightHint: "Type the flight number and date: airports and times come from the flight data, and the flight is watched until it lands.",
    refresh: "Check now", checked: "Checked", noData: "No live data yet", sched: "Scheduled", est: "Estimated", terminal: "Terminal", gate: "Gate", baggage: "Belt",
    cards: "Wallet cards", inWallet: "In wallet", notInWallet: "Not yet", openCard: "Open", sendCards: "Email the cards", sentCards: (n: number) => `${n} emails sent`,
    noDeals: "No deals. Open a deal (destination, price, insurance) and add its flights.", noPeopleToFly: "Add family members first",
    changes: "Flight changes", markSeen: "Seen", told: (n: number) => `Sent to ${n}`, keptOnly: "Kept on the file only",
    account: "Account", charged: "Charges", paid: "Paid", balance: "Balance due", credit: "Credit to client", kind: "Type", amount: "Amount (₪)", method: "Method", date: "Date", reference: "Reference", note: "Note", forDeal: "Deal",
    kinds: { charge: "Charge", payment: "Payment", refund: "Refund" } as Record<string, string>,
    methods: { cash: "Cash", transfer: "Transfer", card: "Card", bit: "Bit", check: "Check", other: "Other" } as Record<string, string>,
    voidRow: "Void line", voided: "Voided", ledgerHint: "A record only: no card is charged and no invoice is issued.", noLedger: "No entries yet.",
    docs: "Documents", uploadDoc: "Upload a document (PDF or picture, up to 8MB)", docFor: "For deal", none: "—", noDocs: "No documents.", deleteFile: "Delete",
    log: "Sent to the client", access: "Who viewed sensitive details", channel: { wallet: "Wallet", email: "Email", sms: "SMS" } as Record<string, string>,
    nstatus: { sent: "Sent", failed: "Failed", skipped: "Not sent" } as Record<string, string>, noLog: "Nothing sent yet.",
    boardTitle: "Flights in the next 14 days", boardEmpty: "No flights in the coming days.", recent: "Latest changes", colClient: "Client", colFlight: "Flight", colRoute: "Route", colTime: "Time", colStatus: "Status", colTravelers: "Travelers",
    setup: "Connections", setupIntro: "For flights to update by themselves and clients to get SMS, set these keys as Cloudflare secrets.",
    sVault: "Encryption of IDs, passports and documents (TRAVEL_DATA_KEY)", sSources: "Live flight data (AEROAPI_KEY / AVIATIONSTACK_KEY / AERODATABOX_KEY)", sSms: "SMS through Pulseem (PULSEEM_API_KEY)", sMail: "Email",
    on: "Connected", off: "Not connected", usage: (n: number) => `${n} checks this month`, smsFrom: "SMS sender name (3–11 Latin letters or digits, registered with Pulseem)",
    errors: {
      name_required: "Name is missing", bad_phone: "Phone isn't valid", bad_email: "Email isn't valid", bad_relation: "Invalid relation", bad_latin: "English name: Latin letters only", bad_birth: "Date of birth isn't valid",
      bad_id: "ID number isn't valid (check digit)", bad_passport: "Passport no.: 5–12 letters and digits", bad_country: "Country: a 2–3 letter code", bad_expiry: "Expiry isn't valid", vault_not_configured: "Encryption isn't set up: sensitive details can't be kept",
      self: "The client himself can't be removed", has_trips: "The file has an upcoming deal", dest_required: "Destination is missing", bad_status: "Invalid status", bad_price: "Price isn't valid", bad_date: "Date isn't valid",
      bad_ident: "Flight number isn't valid (e.g. LY 381)", bad_time: "Time isn't valid", bad_airport: "Airport code: 3 letters (TLV)", no_travelers: "Choose at least one traveler", no_sources: "No flight data source is set up",
      bad_kind: "Invalid type", bad_amount: "Amount isn't valid", bad_type: "PDF or picture only", too_large: "The file is too large", bad_sender: "Sender name: 3–11 Latin letters or digits",
      rate_limited: "Too many actions, try again in a few minutes", forbidden: "Owner only", not_found: "Not found", generic: "Something went wrong, try again", network: "No connection, try again",
    } as Record<string, string>,
  },
};
type Str = (typeof T)["he"];
const errOf = (t: Str, code: string) => t.errors[code] ?? T.he.errors[code] ?? T.he.errors.generic;
const ddmm = (d: string | null) => (d ? showDate(d) : "—");

/** The client list, or one client file when the address says so (#client-<id>). */
export function ClientsTab({ business, lang, notify }: { business: string; lang: Lang; notify: (m: string) => void }) {
  const t = T[lang];
  const [data, setData] = useState<ListData | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const act: Act = useCallback((b) => post("/api/travel/clients", { business, ...b }), [business]);

  const load = useCallback(async (term = "") => {
    const p = new URLSearchParams({ business });
    if (term) p.set("q", term);
    const r = await fetch(`/api/travel/clients?${p}`, { credentials: "same-origin" });
    if (r.ok) setData(await r.json());
  }, [business]);
  useEffect(() => {
    let stop = false;
    (async () => { if (!stop) await load(); })();
    return () => { stop = true; };
  }, [load]);
  useEffect(() => {
    const fromHash = () => { const m = /^#client-([0-9a-f-]{36})$/.exec(window.location.hash); setOpen(m ? m[1] : null); };
    (async () => fromHash())();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  const go = (id: string | null) => { window.history.pushState(null, "", id ? `#client-${id}` : window.location.pathname + window.location.search); setOpen(id); };

  if (open) return <ClientFile t={t} lang={lang} business={business} id={open} act={act} notify={notify} onBack={() => { go(null); load(q); }} />;
  if (!data) return <p aria-busy="true">…</p>;
  return (
    <section aria-labelledby="trc-title">
      <div className="trv-toolbar">
        <h1 id="trc-title">{t.clients}</h1>
        <form className="trc-search" role="search" onSubmit={(e) => { e.preventDefault(); load(q.trim()); }}>
          <input className="trv-search" type="search" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) load(); }} placeholder={t.search} aria-label={t.search} />
        </form>
        <button className="trv-btn" type="button" onClick={() => setCreating(true)}>+ {t.newClient}</button>
      </div>
      {!data.setup.vault && <p className="trc-warn" role="note">{t.vaultOff}</p>}
      {!data.clients.length ? <p className="trv-empty">{q ? t.noMatch : t.noClients}</p> : (
        <div className="trv-table-wrap">
          <table className="trv-table">
            <thead><tr><th>{t.colNo}</th><th>{t.colName}</th><th>{t.colPeople}</th><th>{t.colNext}</th><th>{t.colBalance}</th><th>{t.colChanges}</th><th><span className="trv-sr">{t.open}</span></th></tr></thead>
            <tbody>
              {data.clients.map((c) => (
                <tr key={c.id}>
                  <td className="trv-num">{c.number}</td>
                  <td><b>{c.name}</b>{c.phone && <small className="trv-sub trv-num">{c.phone}</small>}</td>
                  <td className="trv-num">{c.people}</td>
                  <td>{c.next_flight ? <><span className="trv-num">{ddmm(c.next_flight)}</span>{c.next_dest && <small className="trv-sub">{c.next_dest}</small>}</> : "—"}</td>
                  <td className={`trv-num${c.balance > 0 ? " trc-owe" : ""}`}>{c.balance ? shekels(c.balance) : "—"}</td>
                  <td>{c.changes > 0 ? <span className="trc-badge is-alert">{c.changes}</span> : ""}</td>
                  <td className="trv-row-acts"><button className="trv-btn-soft" type="button" onClick={() => go(c.id)}>{t.open}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {creating && (
        <Panel title={t.newClient} close={t.close} onClose={() => setCreating(false)}>
          <ClientForm t={t} act={act} client={null} onSaved={(id) => { setCreating(false); notify(t.saved); go(id); }} onCancel={() => setCreating(false)} />
        </Panel>
      )}
    </section>
  );
}

function Panel({ title, close, onClose, children }: { title: string; close: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="trv-panel-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="trv-panel" role="dialog" aria-modal="true" aria-label={title}>
        <div className="trv-panel-head"><h2>{title}</h2><button type="button" className="trv-x" onClick={onClose} aria-label={close}>×</button></div>
        {children}
      </div>
    </div>
  );
}

function ClientForm({ t, act, client, onSaved, onCancel }: { t: Str; act: Act; client: ClientRow | null; onSaved: (id: string) => void; onCancel: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError("");
    const r = await act({ action: "save_client", id: client?.id, client: { name: f.get("name"), phone: f.get("phone"), email: f.get("email"), address: f.get("address"), notes: f.get("notes"), sms: f.get("sms") === "on", marketing: f.get("marketing") === "on" } });
    setBusy(false);
    if (r.ok) onSaved((r.data as { id: string }).id); else setError(errOf(t, r.network ? "network" : r.code));
  }
  return (
    <form className="trc-form" onSubmit={submit}>
      <div className="trv-grid">
        <label className="trv-span2">{t.name}<input name="name" required minLength={2} maxLength={80} defaultValue={client?.name ?? ""} autoComplete="off" /></label>
        <label>{t.phone}<input name="phone" type="tel" dir="ltr" inputMode="tel" defaultValue={client?.phone ?? ""} /></label>
        <label>{t.email}<input name="email" type="email" dir="ltr" defaultValue={client?.email ?? ""} /></label>
        <label className="trv-span2">{t.address}<input name="address" maxLength={160} defaultValue={client?.address ?? ""} /></label>
        <label className="trv-span3">{t.notes}<textarea name="notes" rows={3} maxLength={2000} defaultValue={client?.notes ?? ""} /></label>
      </div>
      <label className="trv-check"><input type="checkbox" name="sms" defaultChecked={client ? !!client.sms : true} />{t.smsOk}</label>
      <label className="trv-check"><input type="checkbox" name="marketing" defaultChecked={!!client?.marketing} />{t.marketingOk}</label>
      {error && <p className="trv-error" role="alert">{error}</p>}
      <div className="trv-panel-foot"><button className="trv-btn" disabled={busy}>{busy ? t.saving : t.save}</button><button type="button" className="trv-btn-soft" onClick={onCancel}>{t.cancel}</button></div>
    </form>
  );
}

type FileTab = "people" | "deals" | "account" | "docs" | "log";

function ClientFile({ t, lang, business, id, act, notify, onBack }: { t: Str; lang: Lang; business: string; id: string; act: Act; notify: (m: string) => void; onBack: () => void }) {
  const [d, setD] = useState<FileData | null>(null);
  const [tab, setTab] = useState<FileTab>("deals");
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch(`/api/travel/clients?${new URLSearchParams({ business, client: id })}`, { credentials: "same-origin" });
    if (r.status === 404) { onBack(); return; }
    if (r.ok) setD(await r.json());
  }, [business, id, onBack]);
  useEffect(() => {
    let stop = false;
    (async () => { if (!stop) await load(); })();
    return () => { stop = true; };
  }, [load]);
  const fileAct: Act = useCallback((b) => act({ client: id, ...b }), [act, id]);
  if (!d) return <p aria-busy="true">…</p>;
  const c = d.client;
  const unseen = d.events.filter((e) => !e.seen && e.told > 0);
  const names = Object.fromEntries(d.people.map((p) => [p.id, p.name]));
  const w = crmWords(lang);
  return (
    <section className="trc-file" aria-labelledby="trc-file-title">
      <p><button type="button" className="trv-link" onClick={onBack}>{t.back}</button></p>
      <div className="trc-head">
        <div>
          <span className="trc-no">{t.clientNo} <b className="trv-num">{c.number}</b></span>
          <h1 id="trc-file-title">{c.name}</h1>
          <p className="trc-contact">{[c.phone, c.email, c.address].filter(Boolean).map((v, i) => <span key={i} className={i < 2 ? "trv-num" : ""}>{v}</span>)}</p>
        </div>
        <div className="trc-head-acts">
          <div className="trc-sum"><span>{t.balance}</span><b className={`trv-num${d.account.balance > 0 ? " trc-owe" : ""}`}>{shekels(d.account.balance)}</b></div>
          <button type="button" className="trv-btn-soft" onClick={() => setEditing(true)}>{t.edit}</button>
          {!confirm ? <button type="button" className="trv-link trv-danger" onClick={() => setConfirm(true)}>{t.archiveClient}</button> : (
            <span className="trv-confirm">{t.confirmArchive}
              <button type="button" className="trv-btn trv-btn-danger" onClick={async () => { const r = await fileAct({ action: "archive_client" }); if (r.ok) onBack(); else { notify(errOf(t, r.code)); setConfirm(false); } }}>{t.yesArchive}</button>
              <button type="button" className="trv-btn-soft" onClick={() => setConfirm(false)}>{t.cancel}</button></span>
          )}
        </div>
      </div>
      {unseen.length > 0 && (
        <div className="trc-alert" role="status">
          <b>{t.changes}</b>
          <ul>{unseen.slice(0, 5).map((e) => <li key={e.id}>{e.text} <small>{t.told(e.told)}</small></li>)}</ul>
          <button type="button" className="trv-btn-soft" onClick={async () => { await fileAct({ action: "seen" }); load(); }}>{t.markSeen}</button>
        </div>
      )}
      {d.warnings.length > 0 && (
        <ul className="trc-warns" aria-label="passport">
          {d.warnings.map((x, i) => <li key={i} className={`is-${x.kind}`}><b>{names[x.person]}</b> · {t.warn[x.kind]} · {d.deals.find((dl) => dl.id === x.trip)?.dest}</li>)}
        </ul>
      )}
      <nav className="trv-tabs trc-tabs" aria-label={c.name}>
        {(["deals", "people", "account", "docs", "log"] as const).map((k) => (
          <button key={k} type="button" aria-current={tab === k ? "page" : undefined} className={tab === k ? "is-on" : ""} onClick={() => setTab(k)}>
            {t.fileTabs[k]}{k === "people" ? ` (${d.people.length})` : k === "deals" ? ` (${d.deals.length})` : ""}
          </button>
        ))}
      </nav>
      {tab === "people" && <PeopleTab t={t} lang={lang} d={d} business={business} act={fileAct} notify={notify} reload={load} />}
      {tab === "deals" && <DealsTab t={t} lang={lang} d={d} act={fileAct} notify={notify} reload={load} />}
      {tab === "account" && <AccountTab t={t} d={d} act={fileAct} notify={notify} reload={load} />}
      {tab === "docs" && <DocsTab t={t} d={d} business={business} notify={notify} reload={load} />}
      {tab === "log" && (
        <div className="trc-cols">
          <div className="trv-card">
            <h2>{t.log}</h2>
            {!d.notices.length ? <p className="trv-empty">{t.noLog}</p> : (
              <ul className="trc-log">
                {d.notices.map((n) => (
                  <li key={n.id}><span className={`trc-badge is-${n.status}`}>{t.channel[n.channel] ?? n.channel} · {t.nstatus[n.status] ?? n.status}</span>
                    <span>{n.person ? names[n.person] ?? "" : ""}{n.dest ? <span className="trv-num"> · {n.dest}</span> : null}</span>
                    <small className="trv-sub">{fmtAt(n.at, lang)}{n.error ? ` · ${n.error}` : ""}</small><p>{n.text}</p></li>
                ))}
              </ul>
            )}
          </div>
          <div className="trv-card">
            <h2>{t.access}</h2>
            {!d.access.length ? <p className="trv-empty">—</p> : (
              <ul className="trc-log">{d.access.map((a, i) => <li key={i}><span>{a.who}</span><span>{a.person ? names[a.person] ?? "" : ""} · {a.what.replace("document:", "📄 ")}</span><small className="trv-sub">{fmtAt(a.at, lang)}</small></li>)}</ul>
            )}
          </div>
          <div className="trv-card">
            <h2>{w.flightStatus}</h2>
            {!d.events.length ? <p className="trv-empty">—</p> : (
              <ul className="trc-log">{d.events.map((e) => <li key={e.id}><span>{e.text}</span><small className="trv-sub">{fmtAt(e.at, lang)} · {e.told ? t.told(e.told) : t.keptOnly}</small></li>)}</ul>
            )}
          </div>
        </div>
      )}
      {editing && (
        <Panel title={c.name} close={t.close} onClose={() => setEditing(false)}>
          <ClientForm t={t} act={(b) => act({ ...b })} client={c} onSaved={() => { setEditing(false); notify(t.saved); load(); }} onCancel={() => setEditing(false)} />
        </Panel>
      )}
    </section>
  );
}

function fmtAt(iso: string, lang: Lang) {
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang === "ar" ? "ar" : "he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

function PeopleTab({ t, lang, d, business, act, notify, reload }: { t: Str; lang: Lang; d: FileData; business: string; act: Act; notify: (m: string) => void; reload: () => void }) {
  const [edit, setEdit] = useState<Person | "new" | null>(null);
  const [shown, setShown] = useState<Record<string, string>>({});
  const photoInput = useRef<HTMLInputElement>(null);
  const [photoFor, setPhotoFor] = useState<string | null>(null);
  const relation = crmWords(lang).relation;
  const fileUrl = (fid: string) => `/api/travel/clients/file?${new URLSearchParams({ business, client: d.client.id, id: fid })}`;
  async function reveal(p: Person, what: "id" | "passport") {
    const key = `${p.id}:${what}`;
    if (shown[key]) { setShown((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== key))); return; }
    const r = await act({ action: "reveal", person: p.id, what });
    if (r.ok) setShown((s) => ({ ...s, [key]: (r.data as { value: string }).value })); else notify(errOf(t, r.code));
  }
  async function upload(file: File) {
    if (!photoFor) return;
    const p = new URLSearchParams({ business, client: d.client.id, kind: "passport", person: photoFor, name: file.name });
    const r = await fetch(`/api/travel/clients/file?${p}`, { method: "POST", body: file, headers: { "content-type": file.type || "application/octet-stream" }, credentials: "same-origin" }).catch(() => null);
    const j = r ? ((await r.json().catch(() => ({}))) as { code?: string }) : { code: "network" };
    notify(r?.ok ? t.saved : errOf(t, j.code ?? "generic"));
    setPhotoFor(null);
    reload();
  }
  return (
    <div className="trc-people">
      <div className="trv-toolbar"><p className="trv-hint">{t.sealedHint}</p><button type="button" className="trv-btn" onClick={() => setEdit("new")}>+ {t.newPerson}</button></div>
      {!d.vault && <p className="trc-warn" role="note">{t.vaultOff}</p>}
      <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" hidden aria-label={t.photo} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
      <ul className="trc-cards">
        {d.people.map((p) => {
          const warn = d.warnings.find((x) => x.person === p.id);
          return (
            <li key={p.id} className="trv-card trc-person">
              <div className="trc-person-head">
                <span className="trc-badge">{relation[p.relation] ?? p.relation}</span>
                <h3>{p.name}</h3>
                {p.name_latin && <span className="trv-num trc-latin">{p.name_latin}</span>}
                <button type="button" className="trv-btn-soft trv-push" onClick={() => setEdit(p)}>{t.edit}</button>
              </div>
              <dl className="trc-dl">
                {p.birth_date && <div><dt>{t.birth}</dt><dd className="trv-num">{ddmm(p.birth_date)}</dd></div>}
                {p.phone && <div><dt>{t.phone}</dt><dd className="trv-num">{p.phone}</dd></div>}
                {p.email && <div><dt>{t.email}</dt><dd className="trv-num">{p.email}</dd></div>}
                <div><dt>{t.idNo}</dt><dd className="trv-num">{p.id_last4 ? (shown[`${p.id}:id`] ?? `•••• ${p.id_last4}`) : "—"}
                  {p.id_last4 && <button type="button" className="trv-link" onClick={() => reveal(p, "id")}>{shown[`${p.id}:id`] ? t.hide : t.show}</button>}</dd></div>
                <div><dt>{t.passportNo}</dt><dd className="trv-num">{p.passport_last4 ? (shown[`${p.id}:passport`] ?? `•••• ${p.passport_last4}`) : "—"}{p.passport_last4 && p.passport_country ? ` · ${p.passport_country}` : ""}
                  {p.passport_last4 && <button type="button" className="trv-link" onClick={() => reveal(p, "passport")}>{shown[`${p.id}:passport`] ? t.hide : t.show}</button>}</dd></div>
                <div><dt>{t.expiry}</dt><dd className={`trv-num${warn && warn.kind !== "missing" ? " trc-owe" : ""}`}>{ddmm(p.passport_expiry)}</dd></div>
                <div className="trc-wide"><dt>{t.photo}</dt><dd>
                  {p.passport_photo ? (
                    <>
                      <a className="trv-link" href={fileUrl(p.passport_photo)} target="_blank" rel="noreferrer">{t.view}</a>
                      <button type="button" className="trv-link trv-danger" onClick={async () => { await fetch(fileUrl(p.passport_photo!), { method: "DELETE", credentials: "same-origin" }); reload(); }}>{t.deletePhoto}</button>
                      {p.photo_delete_after && <small className="trv-sub">{t.photoUntil(ddmm(p.photo_delete_after))}</small>}
                    </>
                  ) : d.vault ? <button type="button" className="trv-btn-soft" onClick={() => { setPhotoFor(p.id); photoInput.current?.click(); }}>{t.upload}</button> : "—"}
                </dd></div>
              </dl>
              {warn && <p className={`trc-warn is-${warn.kind}`}>{t.warn[warn.kind]}</p>}
            </li>
          );
        })}
      </ul>
      {edit && (
        <Panel title={edit === "new" ? t.newPerson : edit.name} close={t.close} onClose={() => setEdit(null)}>
          <PersonForm t={t} lang={lang} person={edit === "new" ? null : edit} vault={d.vault} act={act} onDone={(m) => { setEdit(null); notify(m); reload(); }} onCancel={() => setEdit(null)} />
        </Panel>
      )}
    </div>
  );
}

function PersonForm({ t, lang, person, vault, act, onDone, onCancel }: { t: Str; lang: Lang; person: Person | null; vault: boolean; act: Act; onDone: (m: string) => void; onCancel: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const rel = crmWords(lang).relation;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const p: Record<string, unknown> = { relation: f.relation ?? person?.relation ?? "self", name: f.name, name_latin: f.name_latin, birth_date: f.birth_date, phone: f.phone, email: f.email, passport_country: f.passport_country, passport_expiry: f.passport_expiry };
    // Sealed numbers are sent only when typed (an empty box keeps what is there).
    if (f.id_number?.trim()) p.id_number = f.id_number;
    if (f.passport_no?.trim()) p.passport_no = f.passport_no;
    setBusy(true); setError("");
    const r = await act({ action: "save_person", id: person?.id, person: p });
    setBusy(false);
    if (r.ok) onDone(t.saved); else setError(errOf(t, r.network ? "network" : r.code));
  }
  return (
    <form className="trc-form" onSubmit={submit} autoComplete="off">
      <div className="trv-grid">
        <label>{t.relation}<select name="relation" defaultValue={person?.relation ?? "spouse"} disabled={person?.relation === "self"}>
          {RELATIONS.filter((r) => r !== "self" || person?.relation === "self").map((r) => <option key={r} value={r}>{rel[r]}</option>)}</select></label>
        <label className="trv-span2">{t.name}<input name="name" required minLength={2} maxLength={80} defaultValue={person?.name ?? ""} /></label>
        <label className="trv-span2">{t.latin}<input name="name_latin" dir="ltr" maxLength={80} defaultValue={person?.name_latin ?? ""} style={{ textTransform: "uppercase" }} /></label>
        <label>{t.birth}<input name="birth_date" type="date" defaultValue={person?.birth_date ?? ""} /></label>
        <label>{t.phone}<input name="phone" type="tel" dir="ltr" inputMode="tel" defaultValue={person?.phone ?? ""} /></label>
        <label className="trv-span2">{t.email}<input name="email" type="email" dir="ltr" defaultValue={person?.email ?? ""} /></label>
      </div>
      <fieldset className="trv-fs" disabled={!vault}>
        <legend>{t.passportNo} · {t.idNo}</legend>
        <p className="trv-hint">{vault ? t.sealedHint : t.vaultOff}</p>
        <div className="trv-grid">
          <label>{t.idNo}<input name="id_number" dir="ltr" inputMode="numeric" maxLength={9} placeholder={person?.id_last4 ? `•••• ${person.id_last4} · ${t.keepHint}` : ""} /></label>
          <label>{t.passportNo}<input name="passport_no" dir="ltr" maxLength={12} placeholder={person?.passport_last4 ? `•••• ${person.passport_last4} · ${t.keepHint}` : ""} style={{ textTransform: "uppercase" }} /></label>
          <label>{t.country}<input name="passport_country" dir="ltr" maxLength={3} defaultValue={person?.passport_country ?? "ISR"} style={{ textTransform: "uppercase" }} /></label>
          <label>{t.expiry}<input name="passport_expiry" type="date" defaultValue={person?.passport_expiry ?? ""} /></label>
        </div>
      </fieldset>
      {error && <p className="trv-error" role="alert">{error}</p>}
      <div className="trv-panel-foot">
        <button className="trv-btn" disabled={busy}>{busy ? t.saving : t.save}</button>
        <button type="button" className="trv-btn-soft" onClick={onCancel}>{t.cancel}</button>
        {person && person.relation !== "self" && (!confirm
          ? <button type="button" className="trv-link trv-danger trv-push" onClick={() => setConfirm(true)}>{t.remove}</button>
          : <button type="button" className="trv-btn trv-btn-danger trv-push" onClick={async () => { const r = await act({ action: "remove_person", id: person.id }); if (r.ok) onDone(t.saved); else setError(errOf(t, r.code)); }}>{t.remove} ✓</button>)}
      </div>
    </form>
  );
}

function DealsTab({ t, lang, d, act, notify, reload }: { t: Str; lang: Lang; d: FileData; act: Act; notify: (m: string) => void; reload: () => void }) {
  const [deal, setDeal] = useState<Deal | "new" | null>(null);
  const [flight, setFlight] = useState<{ deal: Deal; f: Flight | null } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const w = crmWords(lang);
  const names = Object.fromEntries(d.people.map((p) => [p.id, p.name]));
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return (
    <div className="trc-deals">
      <div className="trv-toolbar"><span className="trv-push" /><button type="button" className="trv-btn" onClick={() => setDeal("new")}>+ {t.newDeal}</button></div>
      {!d.deals.length && <p className="trv-empty">{t.noDeals}</p>}
      {d.deals.map((dl) => {
        const flights = d.flights.filter((f) => f.trip === dl.id);
        const cards = d.cards.filter((c) => c.trip === dl.id);
        return (
          <article key={dl.id} className="trv-card trc-deal" aria-label={dl.dest}>
            <div className="trc-deal-head">
              <h2>{dl.dest}</h2>
              <span className={`trc-badge is-${dl.status}`}>{t.dealStatus[dl.status] ?? dl.status}</span>
              <span className="trv-num trc-dates">{ddmm(dl.out_date)}{dl.ret_date ? ` – ${ddmm(dl.ret_date)}` : ""}</span>
              <span className="trv-push" />
              <button type="button" className="trv-btn-soft" onClick={() => setDeal(dl)}>{t.edit}</button>
            </div>
            <dl className="trc-dl">
              {dl.ref && <div><dt>{t.ref}</dt><dd className="trv-num">{dl.ref}</dd></div>}
              <div><dt>{t.price}</dt><dd className="trv-num">{shekels(dl.price)}</dd></div>
              <div><dt>{t.insurance}</dt><dd><span className={`trc-badge is-ins-${dl.insurance ?? "unknown"}`}>{dl.insurance === "yes" ? t.insYes : dl.insurance === "no" ? t.insNo : t.insUnknown}</span>
                {dl.insurance === "yes" && (dl.insurer || dl.policy) ? <span> {[dl.insurer, dl.policy].filter(Boolean).join(" · ")}</span> : null}</dd></div>
              {dl.hotel && <div><dt>{t.hotel}</dt><dd>{dl.hotel}</dd></div>}
              {dl.notes && <div className="trc-wide"><dt>{t.dealNotes}</dt><dd>{dl.notes}</dd></div>}
            </dl>
            <div className="trc-sub-head"><h3>{t.flights}</h3><button type="button" className="trv-btn-soft" disabled={!d.people.length} onClick={() => setFlight({ deal: dl, f: null })}>+ {t.addFlight}</button></div>
            {flights.length > 0 && (
              <div className="trv-table-wrap">
                <table className="trv-table trc-flights">
                  <thead><tr><th>{t.flight}</th><th>{t.colRoute}</th><th>{t.depDate}</th><th>{t.colTime}</th><th>{t.colStatus}</th><th>{t.travelers}</th><th><span className="trv-sr">{t.edit}</span></th></tr></thead>
                  <tbody>
                    {flights.map((f) => {
                      const shownTime = f.dep_act ?? f.dep_est ?? f.dep_sched;
                      const moved = f.dep_est && f.dep_sched && f.dep_est !== f.dep_sched && !f.dep_act;
                      return (
                        <tr key={f.id} className={f.status === "canceled" ? "trc-canceled" : ""}>
                          <td><b className="trv-num">{f.ident}</b><small className="trv-sub">{f.leg === "ret" ? t.legRet : f.leg === "out" ? t.legOut : t.legOther}</small></td>
                          <td className="trv-num">{f.from_code && f.to_code ? `${f.from_code} → ${f.to_code}` : "—"}</td>
                          <td className="trv-num">{ddmm(shownTime?.slice(0, 10) ?? f.dep_date)}</td>
                          <td className="trv-num">{shownTime ? shortClock(shownTime) : f.dep_time ?? "—"}{moved && <small className="trv-sub"><s>{shortClock(f.dep_sched)}</s></small>}</td>
                          <td><span className={`trc-badge is-f-${f.status}`}>{f.source ? w.status[f.status] ?? f.status : t.noData}</span>
                            {(f.dep_terminal || f.dep_gate) && <small className="trv-sub">{[f.dep_terminal ? `${t.terminal} ${f.dep_terminal}` : null, f.dep_gate ? `${t.gate} ${f.dep_gate}` : null].filter(Boolean).join(" · ")}</small>}
                            {f.checked && <small className="trv-sub">{t.checked} {fmtAt(f.checked, lang)}</small>}</td>
                          <td>{f.people.map((p) => names[p]?.split(" ")[0] ?? "").join(", ")}</td>
                          <td className="trv-row-acts"><span className="trc-row-acts">
                            <button type="button" className="trv-link" disabled={busy === f.id} onClick={async () => { setBusy(f.id); const r = await act({ action: "refresh_flight", id: f.id }); setBusy(null); notify(r.ok ? t.saved : errOf(t, r.code)); reload(); }}>{t.refresh}</button>
                            <button type="button" className="trv-link" onClick={() => setFlight({ deal: dl, f })}>{t.edit}</button>
                          </span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {cards.length > 0 && (
              <div className="trc-cards-row">
                <h3>{t.cards}</h3>
                <ul>
                  {cards.map((c) => (
                    <li key={c.id}><span>{c.trv_person ? names[c.trv_person] : ""}</span>
                      <span className={`trc-badge${c.apple || c.google_wallet ? " is-paid" : ""}`}>{c.apple || c.google_wallet ? t.inWallet : t.notInWallet}</span>
                      <a className="trv-link" href={`${origin}/t/${c.trip_key}`} target="_blank" rel="noreferrer">{t.openCard}</a></li>
                  ))}
                </ul>
                <button type="button" className="trv-btn-soft" onClick={async () => { const r = await act({ action: "send_cards", deal: dl.id }); notify(r.ok ? t.sentCards((r.data as { sent?: number }).sent ?? 0) : errOf(t, r.code)); reload(); }}>{t.sendCards}</button>
              </div>
            )}
            <div className="trc-deal-foot">
              {confirm !== dl.id ? <button type="button" className="trv-link trv-danger" onClick={() => setConfirm(dl.id)}>{t.removeDeal}</button> : (
                <span className="trv-confirm">{t.confirmRemoveDeal}
                  <button type="button" className="trv-btn trv-btn-danger" onClick={async () => { await act({ action: "remove_deal", id: dl.id }); setConfirm(null); reload(); }}>{t.yesRemove}</button>
                  <button type="button" className="trv-btn-soft" onClick={() => setConfirm(null)}>{t.cancel}</button></span>
              )}
            </div>
          </article>
        );
      })}
      {deal && (
        <Panel title={deal === "new" ? t.newDeal : deal.dest} close={t.close} onClose={() => setDeal(null)}>
          <DealForm t={t} deal={deal === "new" ? null : deal} hasFlights={deal !== "new" && d.flights.some((f) => f.trip === deal.id)} act={act} onDone={() => { setDeal(null); notify(t.saved); reload(); }} onCancel={() => setDeal(null)} />
        </Panel>
      )}
      {flight && (
        <Panel title={flight.f ? flight.f.ident : t.addFlight} close={t.close} onClose={() => setFlight(null)}>
          <FlightForm t={t} deal={flight.deal} flight={flight.f} people={d.people} act={act} onDone={(m) => { setFlight(null); notify(m); reload(); }} onCancel={() => setFlight(null)} />
        </Panel>
      )}
    </div>
  );
}

function DealForm({ t, deal, hasFlights, act, onDone, onCancel }: { t: Str; deal: Deal | null; hasFlights: boolean; act: Act; onDone: () => void; onCancel: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ins, setIns] = useState(deal?.insurance ?? "");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true); setError("");
    const r = await act({ action: "save_deal", id: deal?.id, deal: { ...f, insurance: ins || null } });
    setBusy(false);
    if (r.ok) onDone(); else setError(errOf(t, r.network ? "network" : r.code));
  }
  return (
    <form className="trc-form" onSubmit={submit}>
      <div className="trv-grid">
        <label className="trv-span2">{t.dest}<input name="dest" required maxLength={60} defaultValue={deal?.dest ?? ""} /></label>
        <label>{t.status}<select name="status" defaultValue={deal?.status ?? "booked"}>{DEAL_STATUSES.map((s) => <option key={s} value={s}>{t.dealStatus[s]}</option>)}</select></label>
        <label>{t.ref}<input name="ref" dir="ltr" maxLength={30} defaultValue={deal?.ref ?? ""} /></label>
        <label>{t.price}<input name="price" dir="ltr" inputMode="decimal" defaultValue={deal?.price != null ? String(deal.price / 100) : ""} /></label>
        <label>{t.hotel}<input name="hotel" maxLength={120} defaultValue={deal?.hotel ?? ""} /></label>
        {!hasFlights && <>
          <label>{t.start}<input name="start" type="date" required={!deal} defaultValue={deal?.out_date ?? ""} /></label>
          <label>{t.end}<input name="end" type="date" defaultValue={deal?.ret_date ?? ""} /></label>
          <p className="trv-hint trv-span3">{t.datesHint}</p>
        </>}
      </div>
      <fieldset className="trv-fs">
        <legend>{t.insurance}</legend>
        <div className="trv-seg" role="radiogroup" aria-label={t.insurance}>
          {[["yes", t.insYes], ["no", t.insNo], ["", t.insUnknown]].map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={ins === v} className={ins === v ? "is-on" : ""} onClick={() => setIns(v)}>{l}</button>
          ))}
        </div>
        {ins === "yes" && <div className="trv-grid">
          <label>{t.insurer}<input name="insurer" maxLength={60} defaultValue={deal?.insurer ?? ""} /></label>
          <label>{t.policy}<input name="policy" dir="ltr" maxLength={40} defaultValue={deal?.policy ?? ""} /></label>
        </div>}
      </fieldset>
      <label>{t.dealNotes}<textarea name="notes" rows={2} maxLength={600} defaultValue={deal?.notes ?? ""} /></label>
      {error && <p className="trv-error" role="alert">{error}</p>}
      <div className="trv-panel-foot"><button className="trv-btn" disabled={busy}>{busy ? t.saving : t.save}</button><button type="button" className="trv-btn-soft" onClick={onCancel}>{t.cancel}</button></div>
    </form>
  );
}

function FlightForm({ t, deal, flight, people, act, onDone, onCancel }: { t: Str; deal: Deal; flight: Flight | null; people: Person[]; act: Act; onDone: (m: string) => void; onCancel: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [who, setWho] = useState<Set<string>>(() => new Set(flight ? flight.people : people.map((p) => p.id)));
  const [confirm, setConfirm] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true); setError("");
    const r = await act({ action: "save_flight", deal: deal.id, id: flight?.id, flight: f, people: [...who] });
    setBusy(false);
    if (r.ok) onDone(t.saved); else setError(errOf(t, r.network ? "network" : r.code));
  }
  return (
    <form className="trc-form" onSubmit={submit}>
      <p className="trv-hint">{t.flightHint}</p>
      <div className="trv-grid">
        <label>{t.leg}<select name="leg" defaultValue={flight?.leg ?? "out"}><option value="out">{t.legOut}</option><option value="ret">{t.legRet}</option><option value="other">{t.legOther}</option></select></label>
        <label>{t.ident}<input name="ident" required dir="ltr" maxLength={10} defaultValue={flight?.ident ?? ""} style={{ textTransform: "uppercase" }} autoComplete="off" /></label>
        <label>{t.depDate}<input name="dep_date" type="date" required defaultValue={flight?.dep_date ?? deal.out_date} /></label>
        <label>{t.depTime}<input name="dep_time" type="time" defaultValue={flight?.dep_time ?? ""} /></label>
        <label>{t.from}<input name="from_code" dir="ltr" maxLength={3} placeholder="TLV" defaultValue={flight?.from_code ?? ""} style={{ textTransform: "uppercase" }} /></label>
        <label>{t.to}<input name="to_code" dir="ltr" maxLength={3} defaultValue={flight?.to_code ?? ""} style={{ textTransform: "uppercase" }} /></label>
      </div>
      <fieldset className="trv-fs">
        <legend>{t.travelers}</legend>
        <div className="trc-who">
          {people.map((p) => (
            <label key={p.id} className="trv-check"><input type="checkbox" checked={who.has(p.id)} onChange={() => { const n = new Set(who); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); setWho(n); }} />{p.name}</label>
          ))}
        </div>
      </fieldset>
      {error && <p className="trv-error" role="alert">{error}</p>}
      <div className="trv-panel-foot">
        <button className="trv-btn" disabled={busy || !who.size}>{busy ? t.saving : t.save}</button>
        <button type="button" className="trv-btn-soft" onClick={onCancel}>{t.cancel}</button>
        {flight && (!confirm
          ? <button type="button" className="trv-link trv-danger trv-push" onClick={() => setConfirm(true)}>{t.remove}</button>
          : <button type="button" className="trv-btn trv-btn-danger trv-push" onClick={async () => { const r = await act({ action: "remove_flight", deal: deal.id, id: flight.id }); if (r.ok) onDone(t.saved); else setError(errOf(t, r.code)); }}>{t.remove} ✓</button>)}
      </div>
    </form>
  );
}

function AccountTab({ t, d, act, notify, reload }: { t: Str; d: FileData; act: Act; notify: (m: string) => void; reload: () => void }) {
  const [kind, setKind] = useState<string>("payment");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const today = useMemo(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date()), []);
  const deals = Object.fromEntries(d.deals.map((x) => [x.id, x.dest]));
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
    setBusy(true); setError("");
    const r = await act({ action: "add_ledger", row: { ...f, kind } });
    setBusy(false);
    if (r.ok) { form.reset(); notify(t.saved); reload(); } else setError(errOf(t, r.network ? "network" : r.code));
  }
  const a = d.account;
  return (
    <div className="trc-account">
      <div className="trc-sums">
        <div><span>{t.charged}</span><b className="trv-num">{shekels(a.charged)}</b></div>
        <div><span>{t.paid}</span><b className="trv-num">{shekels(a.paid)}</b></div>
        <div className={a.balance > 0 ? "is-owe" : ""}><span>{a.balance < 0 ? t.credit : t.balance}</span><b className="trv-num">{shekels(Math.abs(a.balance))}</b></div>
      </div>
      <form className="trv-card trc-ledger-form" onSubmit={submit}>
        <div className="trv-seg" role="radiogroup" aria-label={t.kind}>
          {LEDGER_KINDS.map((k) => <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? "is-on" : ""} onClick={() => setKind(k)}>{t.kinds[k]}</button>)}
        </div>
        <div className="trv-grid trv-grid-4">
          <label>{t.amount}<input name="amount" required dir="ltr" inputMode="decimal" /></label>
          <label>{t.date}<input name="date" type="date" required defaultValue={today} /></label>
          {kind !== "charge" && <label>{t.method}<select name="method" defaultValue="transfer">{PAY_METHODS.map((m) => <option key={m} value={m}>{t.methods[m]}</option>)}</select></label>}
          <label>{t.forDeal}<select name="trip" defaultValue=""><option value="">{t.none}</option>{d.deals.map((x) => <option key={x.id} value={x.id}>{x.dest} · {ddmm(x.out_date)}</option>)}</select></label>
          <label>{t.reference}<input name="reference" dir="ltr" maxLength={40} /></label>
          <label className="trv-span2">{t.note}<input name="note" maxLength={200} /></label>
        </div>
        <p className="trv-hint">{t.ledgerHint}</p>
        {error && <p className="trv-error" role="alert">{error}</p>}
        <div><button className="trv-btn" disabled={busy}>{busy ? t.saving : t.add}</button></div>
      </form>
      {!d.ledger.length ? <p className="trv-empty">{t.noLedger}</p> : (
        <div className="trv-table-wrap">
          <table className="trv-table">
            <thead><tr><th>{t.date}</th><th>{t.kind}</th><th>{t.amount}</th><th>{t.method}</th><th>{t.forDeal}</th><th>{t.reference}</th><th>{t.note}</th><th><span className="trv-sr">{t.voidRow}</span></th></tr></thead>
            <tbody>
              {d.ledger.map((l) => (
                <tr key={l.id} className={l.voided ? "trc-voided" : ""}>
                  <td className="trv-num">{ddmm(l.date)}</td>
                  <td><span className={`trc-badge is-l-${l.kind}`}>{t.kinds[l.kind]}</span>{l.voided && <small className="trv-sub">{t.voided}</small>}</td>
                  <td className="trv-num">{l.kind === "charge" ? "" : "−"}{shekels(l.amount)}</td>
                  <td>{l.method ? t.methods[l.method] ?? l.method : ""}</td>
                  <td>{l.trip ? deals[l.trip] ?? "" : ""}</td>
                  <td className="trv-num">{l.reference ?? ""}</td>
                  <td>{l.note ?? ""}</td>
                  <td className="trv-row-acts">{!l.voided && <button type="button" className="trv-link trv-danger" onClick={async () => { await act({ action: "void_ledger", id: l.id }); reload(); }}>{t.voidRow}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function DocsTab({ t, d, business, notify, reload }: { t: Str; d: FileData; business: string; notify: (m: string) => void; reload: () => void }) {
  const [deal, setDeal] = useState("");
  const names = Object.fromEntries(d.people.map((p) => [p.id, p.name]));
  const deals = Object.fromEntries(d.deals.map((x) => [x.id, x.dest]));
  const url = (id: string) => `/api/travel/clients/file?${new URLSearchParams({ business, client: d.client.id, id })}`;
  async function upload(file: File) {
    const p = new URLSearchParams({ business, client: d.client.id, kind: "doc", name: file.name });
    if (deal) p.set("trip", deal);
    const r = await fetch(`/api/travel/clients/file?${p}`, { method: "POST", body: file, headers: { "content-type": file.type || "application/octet-stream" }, credentials: "same-origin" }).catch(() => null);
    const j = r ? ((await r.json().catch(() => ({}))) as { code?: string }) : { code: "network" };
    notify(r?.ok ? t.saved : errOf(t, j.code ?? "generic"));
    reload();
  }
  return (
    <div className="trc-docs">
      {!d.vault ? <p className="trc-warn" role="note">{t.vaultOff}</p> : (
        <div className="trv-card">
          <label>{t.docFor}<select value={deal} onChange={(e) => setDeal(e.target.value)}><option value="">{t.none}</option>{d.deals.map((x) => <option key={x.id} value={x.id}>{x.dest} · {ddmm(x.out_date)}</option>)}</select></label>
          <label>{t.uploadDoc}<input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} /></label>
        </div>
      )}
      {!d.files.length ? <p className="trv-empty">{t.noDocs}</p> : (
        <ul className="trc-log">
          {d.files.map((f) => (
            <li key={f.id}>
              <a className="trv-link" href={url(f.id)} target="_blank" rel="noreferrer">{f.kind === "passport" ? `🛂 ${t.photo}` : `📄 ${f.name}`}</a>
              <span>{f.person ? names[f.person] ?? "" : ""}{f.trip ? ` · ${deals[f.trip] ?? ""}` : ""}</span>
              <small className="trv-sub trv-num">{Math.ceil(f.bytes / 1024)} KB · {ddmm(f.created.slice(0, 10))}</small>
              <button type="button" className="trv-link trv-danger" onClick={async () => { await fetch(url(f.id), { method: "DELETE", credentials: "same-origin" }); reload(); }}>{t.deleteFile}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type BoardRow = { id: string; ident: string; dep_date: string; dep_time: string | null; from_code: string | null; to_code: string | null; status: string; dep_sched: string | null; dep_est: string | null; dep_act: string | null; dep_gate: string | null; dep_terminal: string | null; source: string | null; dest: string; client: string; client_name: string; client_number: number; travelers: string | null; unseen: number };
type ChangeRow = { id: string; text: string; told: number; at: string; ident: string; client: string; client_name: string; client_number: number };

/** All the agency's flights in the coming two weeks, and the latest changes. */
export function BoardTab({ business, lang, onOpen }: { business: string; lang: Lang; onOpen: (client: string) => void }) {
  const t = T[lang];
  const w = crmWords(lang);
  const [data, setData] = useState<{ flights: BoardRow[]; changes: ChangeRow[] } | null>(null);
  useEffect(() => {
    let stop = false;
    (async () => {
      const r = await fetch(`/api/travel/clients?${new URLSearchParams({ business, board: "1" })}`, { credentials: "same-origin" });
      if (!stop && r.ok) setData(await r.json());
    })();
    return () => { stop = true; };
  }, [business]);
  const open = onOpen;
  if (!data) return <p aria-busy="true">…</p>;
  return (
    <div className="trc-cols trc-board">
      <section className="trv-card" aria-labelledby="trc-board-title">
        <h1 id="trc-board-title">{t.boardTitle}</h1>
        {!data.flights.length ? <p className="trv-empty">{t.boardEmpty}</p> : (
          <div className="trv-table-wrap">
            <table className="trv-table">
              <thead><tr><th>{t.depDate}</th><th>{t.colTime}</th><th>{t.colFlight}</th><th>{t.colRoute}</th><th>{t.colStatus}</th><th>{t.colClient}</th><th>{t.colTravelers}</th></tr></thead>
              <tbody>
                {data.flights.map((f) => {
                  const best = f.dep_act ?? f.dep_est ?? f.dep_sched;
                  return (
                    <tr key={f.id} className={f.status === "canceled" ? "trc-canceled" : ""}>
                      <td className="trv-num">{ddmm(best?.slice(0, 10) ?? f.dep_date)}</td>
                      <td className="trv-num">{best ? shortClock(best) : f.dep_time ?? "—"}{f.dep_est && f.dep_sched && f.dep_est !== f.dep_sched && !f.dep_act ? <small className="trv-sub"><s>{shortClock(f.dep_sched)}</s></small> : null}</td>
                      <td><b className="trv-num">{f.ident}</b></td>
                      <td className="trv-num">{f.from_code && f.to_code ? `${f.from_code} → ${f.to_code}` : f.dest}</td>
                      <td><span className={`trc-badge is-f-${f.status}`}>{f.source ? w.status[f.status] ?? f.status : t.noData}</span>{f.dep_gate && <small className="trv-sub">{t.gate} {f.dep_gate}</small>}</td>
                      <td><button type="button" className="trv-link" onClick={() => open(f.client)}>{f.client_number} · {f.client_name}</button>{f.unseen > 0 && <span className="trc-badge is-alert">!</span>}</td>
                      <td>{f.travelers}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="trv-card" aria-labelledby="trc-changes-title">
        <h2 id="trc-changes-title">{t.recent}</h2>
        {!data.changes.length ? <p className="trv-empty">—</p> : (
          <ul className="trc-log">
            {data.changes.map((c) => (
              <li key={c.id}><button type="button" className="trv-link" onClick={() => open(c.client)}>{c.client_number} · {c.client_name}</button><span>{c.text}</span>
                <small className="trv-sub">{fmtAt(c.at, lang)} · {c.told ? t.told(c.told) : t.keptOnly}</small></li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** What is connected (encryption, live flight data, SMS, email), and the agency's SMS sender name. */
export function CrmSetup({ business, lang, owner, notify }: { business: string; lang: Lang; owner: boolean; notify: (m: string) => void }) {
  const t = T[lang];
  const [setup, setSetup] = useState<Setup | null>(null);
  const [from, setFrom] = useState("");
  useEffect(() => {
    let stop = false;
    (async () => {
      const r = await fetch(`/api/travel/clients?${new URLSearchParams({ business })}`, { credentials: "same-origin" });
      if (!stop && r.ok) { const j = (await r.json()) as ListData; setSetup(j.setup); setFrom(j.setup.sms_from ?? ""); }
    })();
    return () => { stop = true; };
  }, [business]);
  if (!setup) return null;
  const row = (label: string, on: boolean, extra?: string) => <li><span className={`trc-badge${on ? " is-paid" : " is-alert"}`}>{on ? t.on : t.off}</span><span>{label}</span>{extra && <small className="trv-sub">{extra}</small>}</li>;
  return (
    <section className="trv-card trv-narrow" aria-labelledby="trc-setup-title">
      <h2 id="trc-setup-title">{t.setup}</h2>
      <p className="trv-hint">{t.setupIntro}</p>
      <ul className="trc-setup">
        {row(t.sVault, setup.vault)}
        {row(t.sSources, setup.sources.length > 0, setup.sources.map((s) => `${s}: ${t.usage(setup.usage[s] ?? 0)}`).join(" · "))}
        {row(t.sSms, setup.sms)}
        {row(t.sMail, setup.mail)}
      </ul>
      <form className="trc-form" onSubmit={async (e) => { e.preventDefault(); const r = await post("/api/travel/clients", { business, action: "settings", sms_from: from }); notify(r.ok ? t.saved : errOf(t, r.code)); }}>
        <label>{t.smsFrom}<input value={from} onChange={(e) => setFrom(e.target.value)} dir="ltr" maxLength={11} disabled={!owner} placeholder="MyAgency" /></label>
        {owner && <div><button className="trv-btn">{t.save}</button></div>}
      </form>
    </section>
  );
}
