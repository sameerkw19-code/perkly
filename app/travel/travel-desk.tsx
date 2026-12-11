"use client";
// Perkly Travel: the agency's screens. Trips and passengers, messages to a group, scheduled reminders, settings.
// Built for a computer first (a table, a side panel), and works on a phone.
import { useCallback, useEffect, useMemo, useState } from "react";
import { copyText, post, type ApiResult } from "../../lib/api";
import { PASSENGERS_MAX, showDate, type Reminder, type TravelFilter, type Trip } from "../../lib/travel";

type Passenger = { id: string; name: string; email: string | null; trip_key: string; trip_sent: string | null; google_wallet: string | null; apple: number };
type TripRow = Trip & { passengers: Passenger[]; file_name: string | null };
type Message = { id: string; text: string; filter: TravelFilter; recipients: number; emailed: number; created: string };
type Data = {
  me: { name: string; email: string };
  agency: { id: string; name: string; phone: string | null; lang: string };
  role: string;
  agencies: { id: string; name: string }[];
  trips: TripRow[];
  when: "upcoming" | "past";
  today: string;
  reminders: Reminder[];
  messages: Message[];
  mail: boolean;
};

type Lang = "he" | "ar" | "en";
type Act = (b: Record<string, unknown>) => Promise<ApiResult>;

const S = {
  he: {
    trips: "נסיעות", messages: "הודעות", reminders: "תזכורות", settings: "הגדרות", signOut: "יציאה", loading: "טוען...",
    newTrip: "נסיעה חדשה", upcoming: "קרובות", past: "שהסתיימו", search: "חיפוש לפי שם, יעד, טיסה או מספר הזמנה",
    noTrips: "עוד אין נסיעות. מוסיפים נסיעה, הנוסעים מקבלים כרטיס לארנק, וכל התזכורות יוצאות לבד.", noMatch: "אין נסיעות שמתאימות לחיפוש.",
    colOut: "יציאה", colDest: "יעד", colFlight: "טיסה", colRet: "חזרה", colPeople: "נוסעים", colCard: "בארנק", colPdf: "PDF", colActions: "",
    edit: "עריכה", sendMail: "שליחה במייל", copyLinks: "העתקת קישורים", copied: "הועתק", saved: "נשמר",
    trip: "נסיעה", ref: "מספר הזמנה (פנימי)", dest: "יעד", outTitle: "טיסה הלוך", retTitle: "טיסה חזור (לא חובה)", flight: "מספר טיסה", from: "משדה (קוד)", to: "לשדה (קוד)", date: "תאריך", time: "שעה",
    hotel: "מלון / לינה", notes: "הערות לנוסעים", passengers: "נוסעים", passenger: "שם מלא", email: "אימייל (לא חובה)", addPassenger: "הוספת נוסע", remove: "הסרה",
    pdf: "PDF של הכרטיסייה והפרטים", pdfHint: "עד 8MB. נמחק 30 יום אחרי סוף הנסיעה. לא מעלים צילומי דרכון.", pdfPick: "בחירת קובץ PDF", pdfRemove: "הסרת הקובץ", pdfAfterSave: "הקובץ יעלה אחרי השמירה",
    save: "שמירה", saving: "שומר...", cancel: "ביטול", deleteTrip: "מחיקת הנסיעה", confirmDelete: "למחוק? הכרטיסים של הנוסעים יפסיקו לעבוד.", yesDelete: "כן, למחוק",
    link: "קישור", openCard: "פתיחת הכרטיס", inWallet: "בארנק", notYet: "עוד לא", sent: "נשלח",
    mailOff: "שליחת אימייל עוד לא מחוברת. אפשר להעתיק את הקישורים ולשלוח בוואטסאפ.", mailDone: (n: number, m: number) => `נשלחו ${n} אימיילים${m ? ` · ל־${m} נוסעים אין אימייל` : ""}`,
    whatsapp: "וואטסאפ",
    msgTitle: "הודעה לנוסעים", msgIntro: "ההודעה מגיעה לכרטיס בארנק כהתראה, ובאימייל אם מסמנים. ריק = כל הנוסעים בנסיעות קרובות.",
    byFlight: "לפי טיסה", byOut: "תאריך המראה", byRet: "תאריך חזרה", byDest: "יעד", text: "נוסח ההודעה", vars: "אפשר לכתוב {name} (שם פרטי), {dest}, {flight}, {date}, {time}.",
    alsoEmail: "לשלוח גם באימייל", reach: (p: number, t: number, e: number) => `יגיע ל־${p} נוסעים ב־${t} נסיעות (${e} עם אימייל)`, nobody: "אין נוסעים שמתאימים",
    send: "שליחה", sending: "שולח...", confirmSend: (p: number) => `לשלוח ל־${p} נוסעים?`, yesSend: "כן, לשלוח", sentTo: (n: number) => `נשלח ל־${n} נוסעים`,
    history: "הודעות שנשלחו", everyone: "כולם",
    remTitle: "תזכורות מתוזמנות", remIntro: "כל תזכורת יוצאת לכל נסיעה בזמן שלה, לכל הנוסעים: התראה בכרטיס בארנק, ובאימייל אם מסומן.",
    remDays: "ימים", remBefore: "לפני", remAfter: "אחרי", remOut: "ההמראה", remRet: "החזרה", remAt: "בשעה", remHours: "שעות לפני הטיסה", remDayOf: "ביום",
    remKind: "מתי", kindDays: "לפי ימים ושעה", kindHours: "שעות לפני הטיסה", active: "פעילה", addReminder: "תזכורת חדשה", noReminders: "אין תזכורות.",
    phone: "טלפון הסוכנות לנוסעים", phoneHint: "מופיע בגב הכרטיס ובדף הנסיעה.", errors: {
      dest_required: "חסר יעד", out_date_required: "חסר תאריך המראה", bad_out_time: "שעת המראה לא תקינה (למשל 06:15)", bad_ret_time: "שעת חזרה לא תקינה",
      bad_out_from: "קוד שדה: 3 אותיות (למשל TLV)", bad_out_to: "קוד שדה: 3 אותיות (למשל FCO)", bad_ret_from: "קוד שדה: 3 אותיות", bad_ret_to: "קוד שדה: 3 אותיות",
      bad_out_flight: "מספר טיסה לא תקין (למשל LY 385)", bad_ret_flight: "מספר טיסה לא תקין", bad_ret_date: "תאריך חזרה לא תקין", ret_before_out: "החזרה לפני ההמראה",
      passengers_required: "צריך לפחות נוסע אחד", passenger_name_required: "לכל נוסע צריך שם", bad_email: "אימייל לא תקין", too_many_passengers: `עד ${PASSENGERS_MAX} נוסעים בנסיעה`,
      not_pdf: "רק קובצי PDF", too_large: "הקובץ גדול מ־8MB", text_required: "חסר נוסח", bad_days: "מספר ימים לא תקין", bad_at: "שעה לא תקינה", bad_hours: "1 עד 72 שעות",
      no_recipients: "אין נוסעים שמתאימים", rate_limited: "יותר מדי פעולות, נסו שוב בעוד כמה דקות", mail_off: "אימייל לא מחובר", generic: "משהו השתבש, נסו שוב", network: "אין חיבור, נסו שוב",
    } as Record<string, string>,
  },
  ar: {
    trips: "الرحلات", messages: "الرسائل", reminders: "التذكيرات", settings: "الإعدادات", signOut: "خروج", loading: "جارٍ التحميل...",
    newTrip: "رحلة جديدة", upcoming: "القادمة", past: "المنتهية", search: "بحث بالاسم، الوجهة، الرحلة أو رقم الحجز",
    noTrips: "لا توجد رحلات بعد. أضيفوا رحلة، فيحصل المسافرون على بطاقة للمحفظة، وتخرج التذكيرات وحدها.", noMatch: "لا توجد رحلات مطابقة.",
    colOut: "الذهاب", colDest: "الوجهة", colFlight: "الرحلة", colRet: "العودة", colPeople: "المسافرون", colCard: "في المحفظة", colPdf: "PDF", colActions: "",
    edit: "تعديل", sendMail: "إرسال بالبريد", copyLinks: "نسخ الروابط", copied: "تم النسخ", saved: "تم الحفظ",
    trip: "رحلة", ref: "رقم الحجز (داخلي)", dest: "الوجهة", outTitle: "رحلة الذهاب", retTitle: "رحلة العودة (اختياري)", flight: "رقم الرحلة", from: "من مطار (رمز)", to: "إلى مطار (رمز)", date: "التاريخ", time: "الساعة",
    hotel: "الفندق / الإقامة", notes: "ملاحظات للمسافرين", passengers: "المسافرون", passenger: "الاسم الكامل", email: "البريد (اختياري)", addPassenger: "إضافة مسافر", remove: "إزالة",
    pdf: "PDF للتذاكر والتفاصيل", pdfHint: "حتى 8MB. يُحذف بعد 30 يوماً من نهاية الرحلة. لا ترفعوا صور جوازات.", pdfPick: "اختيار ملف PDF", pdfRemove: "إزالة الملف", pdfAfterSave: "سيُرفع الملف بعد الحفظ",
    save: "حفظ", saving: "جارٍ الحفظ...", cancel: "إلغاء", deleteTrip: "حذف الرحلة", confirmDelete: "الحذف؟ ستتوقف بطاقات المسافرين عن العمل.", yesDelete: "نعم، احذف",
    link: "رابط", openCard: "فتح البطاقة", inWallet: "في المحفظة", notYet: "ليس بعد", sent: "أُرسل",
    mailOff: "إرسال البريد غير متصل بعد. يمكن نسخ الروابط وإرسالها بواتساب.", mailDone: (n: number, m: number) => `أُرسلت ${n} رسائل${m ? ` · ${m} مسافرين بلا بريد` : ""}`,
    whatsapp: "واتساب",
    msgTitle: "رسالة للمسافرين", msgIntro: "تصل الرسالة إلى البطاقة في المحفظة كإشعار، وبالبريد إن اخترتم. فارغ = كل المسافرين في الرحلات القادمة.",
    byFlight: "حسب الرحلة", byOut: "تاريخ الذهاب", byRet: "تاريخ العودة", byDest: "الوجهة", text: "نص الرسالة", vars: "يمكن كتابة {name} (الاسم الأول)، {dest}، {flight}، {date}، {time}.",
    alsoEmail: "إرسال بالبريد أيضاً", reach: (p: number, t: number, e: number) => `تصل إلى ${p} مسافرين في ${t} رحلات (${e} مع بريد)`, nobody: "لا يوجد مسافرون مطابقون",
    send: "إرسال", sending: "جارٍ الإرسال...", confirmSend: (p: number) => `الإرسال إلى ${p} مسافرين؟`, yesSend: "نعم، أرسل", sentTo: (n: number) => `أُرسلت إلى ${n} مسافرين`,
    history: "الرسائل المرسلة", everyone: "الجميع",
    remTitle: "تذكيرات مجدولة", remIntro: "كل تذكير يخرج لكل رحلة في وقته، لكل المسافرين: إشعار في البطاقة، وبالبريد إن اخترتم.",
    remDays: "أيام", remBefore: "قبل", remAfter: "بعد", remOut: "الإقلاع", remRet: "العودة", remAt: "الساعة", remHours: "ساعات قبل الرحلة", remDayOf: "يوم",
    remKind: "متى", kindDays: "حسب الأيام والساعة", kindHours: "ساعات قبل الرحلة", active: "مفعّل", addReminder: "تذكير جديد", noReminders: "لا توجد تذكيرات.",
    phone: "هاتف الوكالة للمسافرين", phoneHint: "يظهر خلف البطاقة وفي صفحة الرحلة.", errors: {"dest_required": "الوجهة ناقصة", "out_date_required": "تاريخ الذهاب ناقص", "bad_out_time": "ساعة الذهاب غير صحيحة (مثلاً 06:15)", "bad_ret_time": "ساعة العودة غير صحيحة", "bad_out_from": "رمز المطار: 3 أحرف (مثلاً TLV)", "bad_out_to": "رمز المطار: 3 أحرف", "bad_ret_from": "رمز المطار: 3 أحرف", "bad_ret_to": "رمز المطار: 3 أحرف", "bad_out_flight": "رقم الرحلة غير صحيح (مثلاً LY 385)", "bad_ret_flight": "رقم الرحلة غير صحيح", "bad_ret_date": "تاريخ العودة غير صحيح", "ret_before_out": "العودة قبل الذهاب", "passengers_required": "يجب مسافر واحد على الأقل", "passenger_name_required": "لكل مسافر اسم", "bad_email": "البريد غير صحيح", "too_many_passengers": "حتى 12 مسافراً في الرحلة", "not_pdf": "ملفات PDF فقط", "too_large": "الملف أكبر من 8MB", "text_required": "النص ناقص", "bad_days": "عدد أيام غير صحيح", "bad_at": "ساعة غير صحيحة", "bad_hours": "من 1 إلى 72 ساعة", "no_recipients": "لا يوجد مسافرون مطابقون", "rate_limited": "عمليات كثيرة، حاولوا بعد دقائق", "mail_off": "البريد غير متصل", "generic": "حدث خطأ، حاولوا مجدداً", "network": "لا اتصال، حاولوا مجدداً"} as Record<string, string>,
  },
  en: {
    trips: "Trips", messages: "Messages", reminders: "Reminders", settings: "Settings", signOut: "Sign out", loading: "Loading...",
    newTrip: "New trip", upcoming: "Upcoming", past: "Ended", search: "Search by name, destination, flight or booking number",
    noTrips: "No trips yet. Add a trip, the passengers get a wallet card, and the reminders go out by themselves.", noMatch: "No trips match the search.",
    colOut: "Departs", colDest: "Destination", colFlight: "Flight", colRet: "Returns", colPeople: "Passengers", colCard: "In wallet", colPdf: "PDF", colActions: "",
    edit: "Edit", sendMail: "Email links", copyLinks: "Copy links", copied: "Copied", saved: "Saved",
    trip: "Trip", ref: "Booking number (internal)", dest: "Destination", outTitle: "Outbound flight", retTitle: "Return flight (optional)", flight: "Flight number", from: "From (code)", to: "To (code)", date: "Date", time: "Time",
    hotel: "Hotel / stay", notes: "Notes for the passengers", passengers: "Passengers", passenger: "Full name", email: "Email (optional)", addPassenger: "Add passenger", remove: "Remove",
    pdf: "PDF with tickets and details", pdfHint: "Up to 8MB. Deleted 30 days after the trip ends. Don't upload passport scans.", pdfPick: "Choose a PDF", pdfRemove: "Remove the file", pdfAfterSave: "The file uploads after saving",
    save: "Save", saving: "Saving...", cancel: "Cancel", deleteTrip: "Delete trip", confirmDelete: "Delete? The passengers' cards will stop working.", yesDelete: "Yes, delete",
    link: "Link", openCard: "Open card", inWallet: "In wallet", notYet: "Not yet", sent: "Sent",
    mailOff: "Email isn't connected yet. Copy the links and send them on WhatsApp.", mailDone: (n: number, m: number) => `${n} emails sent${m ? ` · ${m} passengers have no email` : ""}`,
    whatsapp: "WhatsApp",
    msgTitle: "Message to passengers", msgIntro: "The message reaches the wallet card as a notification, and by email if ticked. Empty = every passenger on upcoming trips.",
    byFlight: "By flight", byOut: "Departure date", byRet: "Return date", byDest: "Destination", text: "Message", vars: "You can write {name} (first name), {dest}, {flight}, {date}, {time}.",
    alsoEmail: "Also send by email", reach: (p: number, t: number, e: number) => `Reaches ${p} passengers on ${t} trips (${e} with email)`, nobody: "No passengers match",
    send: "Send", sending: "Sending...", confirmSend: (p: number) => `Send to ${p} passengers?`, yesSend: "Yes, send", sentTo: (n: number) => `Sent to ${n} passengers`,
    history: "Sent messages", everyone: "Everyone",
    remTitle: "Scheduled reminders", remIntro: "Each reminder goes out for every trip at its time, to all its passengers: a wallet notification, and email if ticked.",
    remDays: "days", remBefore: "before", remAfter: "after", remOut: "departure", remRet: "return", remAt: "at", remHours: "hours before the flight", remDayOf: "on the day of",
    remKind: "When", kindDays: "By days and time", kindHours: "Hours before the flight", active: "On", addReminder: "New reminder", noReminders: "No reminders.",
    phone: "The agency's phone for travelers", phoneHint: "On the back of the card and on the trip page.", errors: {"dest_required": "Destination is missing", "out_date_required": "Departure date is missing", "bad_out_time": "Departure time isn't valid (e.g. 06:15)", "bad_ret_time": "Return time isn't valid", "bad_out_from": "Airport code: 3 letters (e.g. TLV)", "bad_out_to": "Airport code: 3 letters", "bad_ret_from": "Airport code: 3 letters", "bad_ret_to": "Airport code: 3 letters", "bad_out_flight": "Flight number isn't valid (e.g. LY 385)", "bad_ret_flight": "Flight number isn't valid", "bad_ret_date": "Return date isn't valid", "ret_before_out": "The return is before the departure", "passengers_required": "At least one passenger", "passenger_name_required": "Every passenger needs a name", "bad_email": "Email isn't valid", "too_many_passengers": "Up to 12 passengers per trip", "not_pdf": "PDF files only", "too_large": "The file is over 8MB", "text_required": "The text is missing", "bad_days": "Number of days isn't valid", "bad_at": "Time isn't valid", "bad_hours": "1 to 72 hours", "no_recipients": "No passengers match", "rate_limited": "Too many actions, try again in a few minutes", "mail_off": "Email isn't connected", "generic": "Something went wrong, try again", "network": "No connection, try again"} as Record<string, string>,
  },
};

type Str = (typeof S)["he"];

function err(s: Str, code: string): string {
  return s.errors[code] ?? S.he.errors[code] ?? S.he.errors.generic;
}

const EMPTY_TRIP = { ref: "", dest: "", out_flight: "", out_from: "TLV", out_to: "", out_date: "", out_time: "", ret_flight: "", ret_from: "", ret_to: "TLV", ret_date: "", ret_time: "", hotel: "", notes: "" };
type TripForm = typeof EMPTY_TRIP;
type PForm = { id?: string; name: string; email: string; key?: string };

export default function TravelDesk({ business }: { business: string | null }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState("");
  const [tab, setTab] = useState<"trips" | "messages" | "reminders" | "settings">("trips");
  const [when, setWhen] = useState<"upcoming" | "past">("upcoming");
  const [editing, setEditing] = useState<TripRow | "new" | null>(null);
  const [notice, setNotice] = useState("");
  const [q, setQ] = useState("");
  const lang: Lang = data?.agency.lang === "ar" ? "ar" : data?.agency.lang === "en" ? "en" : "he";
  const s = S[lang];

  const load = useCallback(async (w: "upcoming" | "past" = when) => {
    const params = new URLSearchParams({ when: w });
    if (business) params.set("business", business);
    const r = await fetch(`/api/travel?${params}`, { credentials: "same-origin" });
    if (r.status === 401) { window.location.href = "/travel/login"; return; }
    if (!r.ok) { setFailed(((await r.json().catch(() => null)) as { code?: string } | null)?.code ?? "generic"); return; }
    setData(await r.json());
  }, [business, when]);

  useEffect(() => {
    let stop = false;
    (async () => { if (!stop) await load(); })();
    return () => { stop = true; };
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(id);
  }, [notice]);

  const act = useCallback(async (body: Record<string, unknown>) => post("/api/travel", { business: data?.agency.id, ...body }), [data?.agency.id]);

  const shown = useMemo(() => {
    if (!data) return [];
    const term = q.trim().toLowerCase();
    if (!term) return data.trips;
    return data.trips.filter((t) => [t.dest, t.ref, t.out_flight, t.ret_flight, ...t.passengers.map((p) => p.name)].some((v) => (v ?? "").toLowerCase().includes(term)));
  }, [data, q]);

  if (failed) return <main className="trv trv-center"><p>{failed === "no_agency" ? "אין כאן סוכנות. אם זו טעות, כתבו לנו." : S.he.errors.generic}</p></main>;
  if (!data) return <main className="trv trv-center" aria-busy="true"><p>{S.he.loading}</p></main>;
  const dir = lang === "en" ? "ltr" : "rtl";
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <div className="trv" dir={dir} lang={lang}>
      <header className="trv-header">
        <div className="trv-header-row">
          {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
          <img className="trv-logo" src="/travel/logo-960.png" alt="Perkly Travel" width={190} height={27} />
          {data.agencies.length > 1 ? (
            <select className="trv-agency" value={data.agency.id} onChange={(e) => { window.location.href = `/travel?business=${encodeURIComponent(e.target.value)}`; }} aria-label="סוכנות">
              {data.agencies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          ) : <strong className="trv-agency-name">{data.agency.name}</strong>}
          <span className="trv-me">{data.me.name}</span>
          <button className="trv-link" onClick={async () => { await post("/api/auth", { action: "logout" }); window.location.href = "/travel/login"; }}>{s.signOut}</button>
        </div>
        <nav className="trv-tabs" aria-label={data.agency.name}>
          {(["trips", "messages", "reminders", "settings"] as const).map((k) => (
            <button key={k} type="button" aria-current={tab === k ? "page" : undefined} className={tab === k ? "is-on" : ""} onClick={() => setTab(k)}>{s[k]}</button>
          ))}
        </nav>
      </header>
      {notice && <p className="trv-toast" role="status">{notice}</p>}
      <main id="main" className="trv-main">
        {tab === "trips" && (
          <section aria-labelledby="trv-trips-title">
            <div className="trv-toolbar">
              <h1 id="trv-trips-title">{s.trips}</h1>
              <div className="trv-seg" role="group">
                {(["upcoming", "past"] as const).map((w) => (
                  <button key={w} type="button" aria-pressed={when === w} className={when === w ? "is-on" : ""} onClick={() => { setWhen(w); load(w); }}>{s[w]}</button>
                ))}
              </div>
              <input className="trv-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.search} aria-label={s.search} />
              <button className="trv-btn" type="button" onClick={() => setEditing("new")}>+ {s.newTrip}</button>
            </div>
            {!data.trips.length ? <p className="trv-empty">{s.noTrips}</p> : !shown.length ? <p className="trv-empty">{s.noMatch}</p> : (
              <div className="trv-table-wrap">
                <table className="trv-table">
                  <thead><tr><th>{s.colOut}</th><th>{s.colDest}</th><th>{s.colFlight}</th><th>{s.colRet}</th><th>{s.colPeople}</th><th>{s.colCard}</th><th>{s.colPdf}</th><th><span className="trv-sr">{s.edit}</span></th></tr></thead>
                  <tbody>
                    {shown.map((t) => {
                      const inWallet = t.passengers.filter((p) => p.apple || p.google_wallet).length;
                      return (
                        <tr key={t.id}>
                          <td className="trv-num">{showDate(t.out_date)}{t.out_time ? ` · ${t.out_time}` : ""}</td>
                          <td><b>{t.dest}</b>{t.ref && <small className="trv-sub">{t.ref}</small>}</td>
                          <td className="trv-num">{t.out_flight ?? "—"}{t.out_from && t.out_to ? <small className="trv-sub">{t.out_from} → {t.out_to}</small> : null}</td>
                          <td className="trv-num">{t.ret_date ? `${showDate(t.ret_date)}${t.ret_time ? ` · ${t.ret_time}` : ""}` : "—"}{t.ret_flight && <small className="trv-sub">{t.ret_flight}</small>}</td>
                          <td>{t.passengers.map((p) => p.name).join(", ")}</td>
                          <td className="trv-num">{inWallet}/{t.passengers.length}</td>
                          <td>{t.file_name ? "✓" : "—"}</td>
                          <td className="trv-row-acts"><button className="trv-btn-soft" type="button" onClick={() => setEditing(t)}>{s.edit}</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
        {tab === "messages" && <MessagesTab s={s} data={data} act={act} onSent={(m) => { setNotice(m); load(); }} />}
        {tab === "reminders" && <RemindersTab s={s} data={data} act={act} reload={() => load()} notify={setNotice} />}
        {tab === "settings" && <SettingsTab s={s} data={data} act={act} notify={setNotice} reload={() => load()} />}
      </main>
      {editing && (
        <TripEditor s={s} trip={editing === "new" ? null : editing} agency={data.agency} mail={data.mail} origin={origin} act={act}
          onClose={() => setEditing(null)} onSaved={(m) => { setNotice(m); load(); }} />
      )}
    </div>
  );
}

function TripEditor({ s, trip, agency, mail, origin, act, onClose, onSaved }: {
  s: Str; trip: TripRow | null; agency: Data["agency"]; mail: boolean; origin: string;
  act: Act; onClose: () => void; onSaved: (m: string) => void;
}) {
  const [f, setF] = useState<TripForm>(() => trip ? Object.fromEntries(Object.keys(EMPTY_TRIP).map((k) => [k, (trip as unknown as Record<string, string | null>)[k] ?? ""])) as TripForm : { ...EMPTY_TRIP });
  const [people, setPeople] = useState<PForm[]>(() => trip ? trip.passengers.map((p) => ({ id: p.id, name: p.name, email: p.email ?? "", key: p.trip_key })) : [{ name: "", email: "" }]);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const [info, setInfo] = useState("");
  const set = (k: keyof TripForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function upload(id: string): Promise<string | null> {
    if (!file) return null;
    if (file.size > 8 * 1024 * 1024) return "too_large";
    const params = new URLSearchParams({ business: agency.id, trip: id, name: file.name });
    const r = await fetch(`/api/travel/file?${params}`, { method: "POST", body: file, headers: { "Content-Type": "application/pdf" }, credentials: "same-origin" }).catch(() => null);
    if (!r) return "network";
    if (!r.ok) return ((await r.json().catch(() => null)) as { code?: string } | null)?.code ?? "generic";
    return null;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const r = await act({ action: "save_trip", id: trip?.id, trip: f, passengers: people.map((p) => ({ id: p.id, name: p.name, email: p.email })) });
    if (!r.ok) { setError(err(s, r.code)); setBusy(false); return; }
    const up = await upload(r.data.id);
    setBusy(false);
    if (up) { setError(err(s, up)); return; }
    onSaved(s.saved);
    onClose();
  }

  async function removePdf() {
    if (!trip) return;
    await fetch(`/api/travel/file?${new URLSearchParams({ business: agency.id, trip: trip.id })}`, { method: "DELETE", credentials: "same-origin" });
    onSaved(s.saved);
    onClose();
  }

  async function sendLinks() {
    if (!trip) return;
    setBusy(true);
    const r = await act({ action: "send_links", id: trip.id });
    setBusy(false);
    setInfo(r.ok ? s.mailDone(r.data.sent, r.data.noEmail) : err(s, r.code));
  }

  const links = trip ? trip.passengers.map((p) => `${p.name}: ${origin}/t/${p.trip_key}`).join("\n") : "";

  return (
    <div className="trv-panel-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="trv-panel" role="dialog" aria-modal="true" aria-labelledby="trv-edit-title" onSubmit={save}>
        <div className="trv-panel-head">
          <h2 id="trv-edit-title">{trip ? `${s.trip}: ${trip.dest}` : s.newTrip}</h2>
          <button type="button" className="trv-x" onClick={onClose} aria-label={s.cancel}>×</button>
        </div>
        <div className="trv-grid">
          <label className="trv-span2">{s.dest}<input value={f.dest} onChange={set("dest")} required maxLength={60} /></label>
          <label>{s.ref}<input value={f.ref} onChange={set("ref")} maxLength={40} /></label>
        </div>
        <fieldset className="trv-fs">
          <legend>{s.outTitle}</legend>
          <div className="trv-grid trv-grid-5">
            <label>{s.flight}<input value={f.out_flight} onChange={set("out_flight")} placeholder="LY 385" dir="ltr" maxLength={10} /></label>
            <label>{s.from}<input value={f.out_from} onChange={set("out_from")} placeholder="TLV" dir="ltr" maxLength={3} /></label>
            <label>{s.to}<input value={f.out_to} onChange={set("out_to")} placeholder="FCO" dir="ltr" maxLength={3} /></label>
            <label>{s.date}<input type="date" value={f.out_date} onChange={set("out_date")} required /></label>
            <label>{s.time}<input type="time" value={f.out_time} onChange={set("out_time")} /></label>
          </div>
        </fieldset>
        <fieldset className="trv-fs">
          <legend>{s.retTitle}</legend>
          <div className="trv-grid trv-grid-5">
            <label>{s.flight}<input value={f.ret_flight} onChange={set("ret_flight")} placeholder="LY 386" dir="ltr" maxLength={10} /></label>
            <label>{s.from}<input value={f.ret_from} onChange={set("ret_from")} placeholder="FCO" dir="ltr" maxLength={3} /></label>
            <label>{s.to}<input value={f.ret_to} onChange={set("ret_to")} placeholder="TLV" dir="ltr" maxLength={3} /></label>
            <label>{s.date}<input type="date" value={f.ret_date} onChange={set("ret_date")} /></label>
            <label>{s.time}<input type="time" value={f.ret_time} onChange={set("ret_time")} /></label>
          </div>
        </fieldset>
        <div className="trv-grid">
          <label className="trv-span3">{s.hotel}<input value={f.hotel} onChange={set("hotel")} maxLength={120} /></label>
          <label className="trv-span3">{s.notes}<textarea value={f.notes} onChange={set("notes")} maxLength={600} rows={2} /></label>
        </div>
        <fieldset className="trv-fs">
          <legend>{s.passengers}</legend>
          <ul className="trv-people">
            {people.map((p, i) => (
              <li key={p.id ?? `new-${i}`}>
                <label>{s.passenger}<input value={p.name} onChange={(e) => setPeople(people.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} maxLength={60} required={i === 0} /></label>
                <label>{s.email}<input type="email" value={p.email} onChange={(e) => setPeople(people.map((x, j) => j === i ? { ...x, email: e.target.value } : x))} dir="ltr" maxLength={200} /></label>
                <div className="trv-person-acts">
                  {p.key && <a className="trv-link" href={`/t/${p.key}`} target="_blank" rel="noreferrer">{s.openCard}</a>}
                  {p.key && <button type="button" className="trv-link" onClick={async () => setInfo((await copyText(`${origin}/t/${p.key}`)) ? s.copied : "")}>{s.link}</button>}
                  {people.length > 1 && <button type="button" className="trv-link trv-danger" onClick={() => setPeople(people.filter((_, j) => j !== i))}>{s.remove}</button>}
                </div>
              </li>
            ))}
          </ul>
          {people.length < PASSENGERS_MAX && <button type="button" className="trv-btn-soft" onClick={() => setPeople([...people, { name: "", email: "" }])}>+ {s.addPassenger}</button>}
        </fieldset>
        <fieldset className="trv-fs">
          <legend>{s.pdf}</legend>
          {trip?.file_name && !file && <p className="trv-file">📄 {trip.file_name} <button type="button" className="trv-link trv-danger" onClick={removePdf}>{s.pdfRemove}</button></p>}
          <label className="trv-file-pick">{s.pdfPick}<input type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          {file && <p className="trv-file">📄 {file.name} · {s.pdfAfterSave}</p>}
          <small className="trv-hint">{s.pdfHint}</small>
        </fieldset>
        {trip && (
          <div className="trv-send">
            <button type="button" className="trv-btn-soft" disabled={busy || !mail} onClick={sendLinks}>{s.sendMail}</button>
            <button type="button" className="trv-btn-soft" onClick={async () => setInfo((await copyText(links)) ? s.copied : "")}>{s.copyLinks}</button>
            <a className="trv-btn-soft" href={`https://wa.me/?text=${encodeURIComponent(`${agency.name}: ${trip.dest}\n${links}`)}`} target="_blank" rel="noreferrer">{s.whatsapp}</a>
            {!mail && <small className="trv-hint">{s.mailOff}</small>}
          </div>
        )}
        {info && <p className="trv-info" role="status">{info}</p>}
        {error && <p className="trv-error" role="alert">{error}</p>}
        <div className="trv-panel-foot">
          <button className="trv-btn" disabled={busy}>{busy ? s.saving : s.save}</button>
          <button type="button" className="trv-btn-soft" onClick={onClose}>{s.cancel}</button>
          {trip && !confirmDel && <button type="button" className="trv-link trv-danger trv-push" onClick={() => setConfirmDel(true)}>{s.deleteTrip}</button>}
          {trip && confirmDel && (
            <span className="trv-push trv-confirm">{s.confirmDelete}
              <button type="button" className="trv-btn trv-btn-danger" onClick={async () => { const r = await act({ action: "remove_trip", id: trip.id }); if (r.ok) { onSaved(s.saved); onClose(); } }}>{s.yesDelete}</button>
            </span>
          )}
        </div>
      </form>
    </div>
  );
}

function MessagesTab({ s, data, act, onSent }: { s: Str; data: Data; act: Act; onSent: (m: string) => void }) {
  const [filter, setFilter] = useState<TravelFilter>({});
  const [text, setText] = useState("");
  const [email, setEmail] = useState(false);
  const [reach, setReach] = useState<{ people: number; trips: number; emails: number } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const flights = useMemo(() => [...new Set(data.trips.flatMap((t) => [t.out_flight, t.ret_flight]).filter((x): x is string => !!x))], [data.trips]);
  const dests = useMemo(() => [...new Set(data.trips.map((t) => t.dest))], [data.trips]);

  useEffect(() => {
    let stop = false;
    const id = setTimeout(async () => {
      const r = await act({ action: "count", filter });
      if (!stop && r.ok) setReach(r.data);
    }, 250);
    return () => { stop = true; clearTimeout(id); };
  }, [filter, act]);

  async function send() {
    setBusy(true);
    setError("");
    const r = await act({ action: "message", text, filter, email });
    setBusy(false);
    setConfirm(false);
    if (!r.ok) { setError(err(s, r.code)); return; }
    setText("");
    onSent(s.sentTo(r.data.count));
  }

  const describe = (f: TravelFilter) => [f.flight, f.out_date && `${s.byOut} ${showDate(f.out_date)}`, f.ret_date && `${s.byRet} ${showDate(f.ret_date)}`, f.dest].filter(Boolean).join(" · ") || s.everyone;

  return (
    <section className="trv-cols" aria-labelledby="trv-msg-title">
      <form className="trv-card" onSubmit={(e) => { e.preventDefault(); if (text.trim()) setConfirm(true); }}>
        <h1 id="trv-msg-title">{s.msgTitle}</h1>
        <p className="trv-hint">{s.msgIntro}</p>
        <div className="trv-grid trv-grid-4">
          <label>{s.byFlight}<input list="trv-flights" value={filter.flight ?? ""} onChange={(e) => setFilter({ ...filter, flight: e.target.value.toUpperCase().replace(/\s+/g, "") || undefined })} dir="ltr" /></label>
          <label>{s.byOut}<input type="date" value={filter.out_date ?? ""} onChange={(e) => setFilter({ ...filter, out_date: e.target.value || undefined })} /></label>
          <label>{s.byRet}<input type="date" value={filter.ret_date ?? ""} onChange={(e) => setFilter({ ...filter, ret_date: e.target.value || undefined })} /></label>
          <label>{s.byDest}<input list="trv-dests" value={filter.dest ?? ""} onChange={(e) => setFilter({ ...filter, dest: e.target.value || undefined })} /></label>
        </div>
        <datalist id="trv-flights">{flights.map((f) => <option key={f} value={f.replace(/\s+/g, "")} />)}</datalist>
        <datalist id="trv-dests">{dests.map((d) => <option key={d} value={d} />)}</datalist>
        <p className={"trv-reach" + (reach && !reach.people ? " is-none" : "")} aria-live="polite">{reach ? (reach.people ? s.reach(reach.people, reach.trips, reach.emails) : s.nobody) : ""}</p>
        <label>{s.text}<textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={300} rows={4} required /></label>
        <small className="trv-hint">{s.vars}</small>
        <label className="trv-check"><input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} disabled={!data.mail} />{s.alsoEmail}</label>
        {error && <p className="trv-error" role="alert">{error}</p>}
        {!confirm ? (
          <button className="trv-btn" disabled={busy || !text.trim() || !reach?.people}>{s.send}</button>
        ) : (
          <p className="trv-confirm">{s.confirmSend(reach?.people ?? 0)}
            <button type="button" className="trv-btn" onClick={send} disabled={busy}>{busy ? s.sending : s.yesSend}</button>
            <button type="button" className="trv-btn-soft" onClick={() => setConfirm(false)}>{s.cancel}</button>
          </p>
        )}
      </form>
      <div className="trv-card">
        <h2>{s.history}</h2>
        {!data.messages.length ? <p className="trv-hint">—</p> : (
          <ul className="trv-history">
            {data.messages.map((m) => (
              <li key={m.id}>
                <p>{m.text}</p>
                <small className="trv-hint">{new Date(m.created).toLocaleString(data.agency.lang === "en" ? "en-GB" : "he-IL", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jerusalem" })} · {describe(m.filter)} · {s.sentTo(m.recipients)}</small>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function RemindersTab({ s, data, act, reload, notify }: { s: Str; data: Data; act: Act; reload: () => void; notify: (m: string) => void }) {
  const [adding, setAdding] = useState(false);
  return (
    <section aria-labelledby="trv-rem-title">
      <div className="trv-toolbar">
        <h1 id="trv-rem-title">{s.remTitle}</h1>
        <button className="trv-btn" type="button" onClick={() => setAdding(true)}>+ {s.addReminder}</button>
      </div>
      <p className="trv-hint">{s.remIntro} {s.vars}</p>
      <ul className="trv-rems">
        {adding && <ReminderRow s={s} r={null} act={act} mail={data.mail} onDone={(m) => { setAdding(false); if (m) { notify(m); reload(); } }} />}
        {data.reminders.map((r) => <ReminderRow key={r.id} s={s} r={r} act={act} mail={data.mail} onDone={(m) => { if (m) { notify(m); reload(); } }} />)}
        {!data.reminders.length && !adding && <li className="trv-empty">{s.noReminders}</li>}
      </ul>
    </section>
  );
}

function ReminderRow({ s, r, act, mail, onDone }: { s: Str; r: Reminder | null; act: Act; mail: boolean; onDone: (m: string) => void }) {
  const [kind, setKind] = useState<"days" | "hours">(r?.hours != null ? "hours" : "days");
  const [anchor, setAnchor] = useState<"out" | "ret">(r?.anchor ?? "out");
  const [side, setSide] = useState<"before" | "after">((r?.days ?? -1) > 0 ? "after" : "before");
  const [days, setDays] = useState(String(Math.abs(r?.days ?? 1)));
  const [at, setAt] = useState(r?.at ?? "10:00");
  const [hours, setHours] = useState(String(r?.hours ?? 3));
  const [text, setText] = useState(r?.text ?? "");
  const [email, setEmail] = useState(!!r?.email);
  const [active, setActive] = useState(r ? !!r.active : true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const dirty = !r || text !== r.text || email !== !!r.email || active !== !!r.active || anchor !== r.anchor || kind !== (r.hours != null ? "hours" : "days")
    || (kind === "hours" ? Number(hours) !== r.hours : (side === "after" ? 1 : -1) * Number(days) !== r.days || at !== r.at);

  async function save(over?: { active?: boolean }) {
    setBusy(true);
    setError("");
    const reminder = kind === "hours"
      ? { anchor, hours: Number(hours), text, email, active: over?.active ?? active }
      : { anchor, days: (side === "after" ? 1 : -1) * Number(days), at, text, email, active: over?.active ?? active };
    const res = await act({ action: "save_reminder", id: r?.id, reminder });
    setBusy(false);
    if (!res.ok) { setError(err(s, res.code)); return; }
    onDone(s.saved);
  }

  return (
    <li className={"trv-rem" + (active ? "" : " is-off")}>
      <div className="trv-rem-when">
        <select value={kind} onChange={(e) => setKind(e.target.value as "days" | "hours")} aria-label={s.remKind}>
          <option value="days">{s.kindDays}</option><option value="hours">{s.kindHours}</option>
        </select>
        {kind === "days" ? (
          <>
            <input type="number" min={0} max={60} value={days} onChange={(e) => setDays(e.target.value)} aria-label={s.remDays} className="trv-n" />
            <span>{s.remDays}</span>
            <select value={side} onChange={(e) => setSide(e.target.value as "before" | "after")} aria-label={s.remBefore}><option value="before">{s.remBefore}</option><option value="after">{s.remAfter}</option></select>
            <select value={anchor} onChange={(e) => setAnchor(e.target.value as "out" | "ret")} aria-label={s.remOut}><option value="out">{s.remOut}</option><option value="ret">{s.remRet}</option></select>
            <span>{s.remAt}</span>
            <input type="time" value={at} onChange={(e) => setAt(e.target.value)} aria-label={s.remAt} />
          </>
        ) : (
          <>
            <input type="number" min={1} max={72} value={hours} onChange={(e) => setHours(e.target.value)} aria-label={s.remHours} className="trv-n" />
            <span>{s.remHours}</span>
            <select value={anchor} onChange={(e) => setAnchor(e.target.value as "out" | "ret")} aria-label={s.remOut}><option value="out">{s.remOut}</option><option value="ret">{s.remRet}</option></select>
          </>
        )}
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={300} rows={2} aria-label={s.text} />
      <div className="trv-rem-acts">
        <label className="trv-check"><input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} disabled={!mail && !email} />{s.alsoEmail}</label>
        <label className="trv-check"><input type="checkbox" checked={active} onChange={(e) => { setActive(e.target.checked); if (r && !dirty) save({ active: e.target.checked }); }} />{s.active}</label>
        {dirty && <button type="button" className="trv-btn" disabled={busy || !text.trim()} onClick={() => save()}>{busy ? s.saving : s.save}</button>}
        {!r && <button type="button" className="trv-btn-soft" onClick={() => onDone("")}>{s.cancel}</button>}
        {r && <button type="button" className="trv-link trv-danger trv-push" onClick={async () => { const res = await act({ action: "remove_reminder", id: r.id }); if (res.ok) onDone(s.saved); }}>{s.remove}</button>}
      </div>
      {error && <p className="trv-error" role="alert">{error}</p>}
    </li>
  );
}

function SettingsTab({ s, data, act, notify, reload }: { s: Str; data: Data; act: Act; notify: (m: string) => void; reload: () => void }) {
  const [phone, setPhone] = useState(data.agency.phone ?? "");
  const canEdit = data.role === "owner" || data.role === "manager";
  return (
    <section className="trv-card trv-narrow" aria-labelledby="trv-set-title">
      <h1 id="trv-set-title">{s.settings}</h1>
      <form onSubmit={async (e) => { e.preventDefault(); const r = await act({ action: "settings", phone }); if (r.ok) { notify(s.saved); reload(); } }}>
        <label>{s.phone}<input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" maxLength={24} disabled={!canEdit} inputMode="tel" /></label>
        <small className="trv-hint">{s.phoneHint}</small>
        {canEdit && <button className="trv-btn">{s.save}</button>}
      </form>
    </section>
  );
}
