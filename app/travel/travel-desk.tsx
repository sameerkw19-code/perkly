"use client";
// Perkly Travel: the agency's screens. Client files (the family, passports, deals, flights with live data, the
// account), the flights board, messages to a group, scheduled reminders, settings. Built for a computer first (a
// table, a side panel), and works on a phone.
import { useCallback, useEffect, useMemo, useState } from "react";
import { post, type ApiResult } from "../../lib/api";
import { BoardTab, ClientsTab, CrmSetup } from "./clients-desk";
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
    clients: "לקוחות", board: "לוח טיסות", trips: "נסיעות", messages: "הודעות", reminders: "תזכורות", settings: "הגדרות", signOut: "יציאה", loading: "טוען...",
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
    clients: "العملاء", board: "لوحة الرحلات", trips: "الرحلات", messages: "الرسائل", reminders: "التذكيرات", settings: "الإعدادات", signOut: "خروج", loading: "جارٍ التحميل...",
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
    clients: "Clients", board: "Flights board", trips: "Trips", messages: "Messages", reminders: "Reminders", settings: "Settings", signOut: "Sign out", loading: "Loading...",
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

export default function TravelDesk({ business }: { business: string | null }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState("");
  const [tab, setTab] = useState<"clients" | "board" | "messages" | "reminders" | "settings">("clients");
  const [notice, setNotice] = useState("");
  const lang: Lang = data?.agency.lang === "ar" ? "ar" : data?.agency.lang === "en" ? "en" : "he";
  const s = S[lang];

  // The agency, its trips (for messages to a group), reminders and settings.
  const load = useCallback(async () => {
    const params = new URLSearchParams({ when: "upcoming" });
    if (business) params.set("business", business);
    const r = await fetch(`/api/travel?${params}`, { credentials: "same-origin" });
    if (r.status === 401) { window.location.href = "/travel/login"; return; }
    if (!r.ok) { setFailed(((await r.json().catch(() => null)) as { code?: string } | null)?.code ?? "generic"); return; }
    setData(await r.json());
  }, [business]);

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

  if (failed) return <main className="trv trv-center"><p>{failed === "no_agency" ? "אין כאן סוכנות. אם זו טעות, כתבו לנו." : S.he.errors.generic}</p></main>;
  if (!data) return <main className="trv trv-center" aria-busy="true"><p>{S.he.loading}</p></main>;
  const dir = lang === "en" ? "ltr" : "rtl";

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
          {(["clients", "board", "messages", "reminders", "settings"] as const).map((k) => (
            <button key={k} type="button" aria-current={tab === k ? "page" : undefined} className={tab === k ? "is-on" : ""} onClick={() => {
              // The clients tab always opens the list, even when a client's file was open.
              if (k === "clients" && window.location.hash) {
                window.history.pushState(null, "", window.location.pathname + window.location.search);
                window.dispatchEvent(new HashChangeEvent("hashchange"));
              }
              setTab(k);
            }}>{s[k]}</button>
          ))}
        </nav>
      </header>
      {notice && <p className="trv-toast" role="status">{notice}</p>}
      <main id="main" className="trv-main">
        {tab === "clients" && <ClientsTab business={data.agency.id} lang={lang} notify={setNotice} />}
        {tab === "board" && <BoardTab business={data.agency.id} lang={lang} onOpen={(c) => { window.history.pushState(null, "", `#client-${c}`); setTab("clients"); }} />}
        {tab === "messages" && <MessagesTab s={s} data={data} act={act} onSent={(m) => { setNotice(m); load(); }} />}
        {tab === "reminders" && <RemindersTab s={s} data={data} act={act} reload={() => load()} notify={setNotice} />}
        {tab === "settings" && (
          <div className="trc-settings">
            <SettingsTab s={s} data={data} act={act} notify={setNotice} reload={() => load()} />
            <CrmSetup business={data.agency.id} lang={lang} owner={data.role === "owner"} notify={setNotice} />
          </div>
        )}
      </main>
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
