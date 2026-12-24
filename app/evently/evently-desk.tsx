"use client";
// Evently: the organizer's screens. The events; for one event its sales (orders, payments, the box office), the hall
// (ticket sections, the seat map, held-back seats, the hall picture), the door (scanning tickets in), the details,
// and the share link. A computer first; the door and the orders work on a phone.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { copyText, post, type ApiResult } from "../../lib/api";
import { evWords, money, type EvEvent } from "../../lib/evently";
import { EventMap, type MapSeat, type MapSection } from "../../components/evently-map";
import { BookScanner } from "../../components/book-scanner";
import { QrImage } from "../../components/qr";

type Lang = "he" | "ar" | "en";
type EventRow = EvEvent & { capacity: number; sold: number; reserved: number; entered: number; paid_total: number; orders: number };
type Data = { me: { name: string; email: string }; business: { id: string; name: string; lang: string }; role: string; businesses: { id: string; name: string }[]; events: EventRow[]; mail: boolean; now: string; origin: string };
type Order = { id: string; ref: string; key: string; name: string; phone: string; email: string | null; status: string; total: number; tickets: number; hold_until: string | null; source: string; note: string | null; created: string; paid_at: string | null; entered: number; seats: string | null };
type Detail = { event: EvEvent; sections: (MapSection & { capacity: number | null; row_start: string; sold: number; left: number; position: number })[]; seats: MapSeat[]; orders: Order[]; door: { valid: number; entered: number }; origin: string };
type Act = (b: Record<string, unknown>) => Promise<ApiResult>;

const D = {
  he: {
    events: "אירועים", newEvent: "אירוע חדש", signOut: "יציאה", loading: "טוען...", noEvents: "עוד אין אירועים. בונים אירוע, מוסיפים אזורי כרטיסים (עמידה או מקומות ממוספרים) ופותחים למכירה.",
    colEvent: "אירוע", colWhen: "מתי", colSold: "נמכרו", colWaiting: "ממתינים לתשלום", colIn: "נכנסו", colIncome: "שולם", open: "פתיחה", back: "← כל האירועים",
    status: { draft: "טיוטה", on_sale: "במכירה", closed: "המכירה סגורה", canceled: "בוטל" } as Record<string, string>,
    tabs: { sales: "הזמנות", hall: "אולם ומקומות", door: "כניסה", details: "פרטי האירוע" } as Record<string, string>,
    openSale: "פתיחה למכירה", closeSale: "סגירת המכירה", reopen: "פתיחה מחדש", cancelEvent: "ביטול האירוע", confirmCancelEvent: "לבטל את האירוע? כל ההזמנות יבוטלו והקונים יקבלו הודעה בכרטיס.", yesCancel: "כן, לבטל", no: "לא",
    remove: "הסרת האירוע", confirmRemove: "להסיר את האירוע מהרשימה?", yesRemove: "כן, להסיר",
    share: "קישור למכירה", copy: "העתקה", copied: "הועתק", showQr: "QR", publicPage: "דף האירוע",
    title: "שם האירוע", subtitle: "שורת משנה", venue: "מקום", address: "כתובת", date: "תאריך", time: "שעת התחלה", doors: "פתיחת דלתות", about: "על האירוע",
    holdHours: "כמה שעות לשמור הזמנה שלא שולמה", maxPerOrder: "מקסימום כרטיסים בהזמנה", payNote: "איך משלמים (מופיע לקונה אחרי שמירת המקומות)", payNotePh: "למשל: ביט ל־050-0000000 עם מספר ההזמנה, או מזומן בקופה",
    save: "שמירה", saving: "שומר...", saved: "נשמר", cancel: "ביטול", close: "סגירה",
    filterAll: "הכל", search: "חיפוש לפי שם, טלפון או מספר הזמנה", colOrder: "הזמנה", colBuyer: "מזמין", colSeats: "כרטיסים", colTotal: "סכום", colStatus: "מצב",
    orderStatus: { reserved: "ממתין לתשלום", paid: "שולם", canceled: "בוטל", expired: "פג תוקף" } as Record<string, string>,
    markPaid: "סימון ששולם", cancelOrder: "ביטול", confirmCancelOrder: "לבטל את ההזמנה? המקומות יחזרו למכירה.", noOrders: "אין הזמנות.", until: "עד", boxOffice: "הזמנה בקופה", csv: "ייצוא הקהל (CSV)",
    box: "הזמנה בקופה / בטלפון", buyerName: "שם", phone: "טלפון", email: "אימייל (לא חובה)", paidNow: "שולם עכשיו", pickSeats: "בוחרים מקומות במפה או כמות לאזור", make: "יצירת ההזמנה", made: "ההזמנה נוצרה",
    sections: "אזורי כרטיסים", newSection: "אזור חדש", sectionName: "שם האזור", kind: "סוג", ga: "עמידה / ללא מקום", seatsKind: "מקומות ממוספרים", price: "מחיר (₪)", color: "צבע", capacity: "כמות", rows: "שורות", perRow: "כיסאות בשורה", rowStart: "סימון שורות", letters: "A, B, C", numbers: "1, 2, 3",
    place: "מיקום במפה", x: "מימין־שמאל", y: "למעלה־למטה", w: "רוחב", h: "גובה", sold: (n: number) => `${n} נמכרו/שמורים`, removeSection: "הסרת האזור", noSections: "עוד אין אזורים. מוסיפים עמידה או גוש של מקומות ממוספרים.",
    hold: "שמירת כיסאות בצד", holdHint: "לוחצים על כיסאות במפה (לאורחים, לטכני), ואז ״לא למכירה״. כיסא שנמכר לא משתנה.", holdOn: "לא למכירה", holdOff: "החזרה למכירה", picked: (n: number) => `${n} נבחרו`, clear: "ניקוי",
    picture: "תמונת האולם (לא חובה)", pictureHint: "PNG, JPEG או WebP עד 1.5MB. מופיעה מאחורי המפה, בדף המכירה.", removePicture: "הסרת התמונה",
    doorTitle: "סריקה בכניסה", scan: "סריקה במצלמה", typeNumber: "או מספר כרטיס", check: "בדיקה", entered: (a: number, b: number) => `${a} נכנסו מתוך ${b}`,
    result: { ok: "✓ אפשר להיכנס", already: "כבר נכנס", unpaid: "לא שולם", canceled: "כרטיס מבוטל", other_event: "כרטיס של אירוע אחר", unknown: "כרטיס לא מוכר" } as Record<string, string>,
    undo: "ביטול הכניסה", at: "ב־", recent: "סריקות אחרונות", scanBook: "סריקת כרטיס", scanBookHint: "מכוונים את המצלמה לקוד שבכרטיס", scanRead: "נקרא: {code}", cameraError: "אין גישה למצלמה. אפשר להקליד מספר כרטיס.",
    errors: {
      title_required: "חסר שם לאירוע", date_required: "חסר תאריך", bad_time: "שעה לא תקינה (למשל 21:00)", bad_doors: "שעת פתיחת דלתות לא תקינה", bad_hold: "שעות שמירה: 1 עד 336", bad_max: "כרטיסים בהזמנה: 1 עד 50",
      no_sections: "קודם מוסיפים אזור כרטיסים", section_name_required: "חסר שם לאזור", bad_kind: "סוג לא תקין", bad_price: "מחיר לא תקין", bad_capacity: "כמות: 1 עד 20,000", bad_rows: "שורות: 1 עד 60", bad_per_row: "כיסאות בשורה: 1 עד 80",
      too_many_seats: "עד 2,000 מקומות באזור", too_many_sections: "עד 30 אזורים", section_sold: "יש כרטיסים באזור: אי אפשר לשנות שורות או להסיר", below_sold: "הכמות נמוכה ממה שכבר נמכר", kind_fixed: "אי אפשר לשנות סוג של אזור קיים",
      has_tickets: "יש לאירוע כרטיסים. קודם מבטלים אותו.", taken: "המקום נמכר למישהו אחר בינתיים. אי אפשר לסמן ״שולם״.", seat_taken: "אחד המקומות כבר תפוס", sold_out: "לא נשארו מספיק מקומות", too_many: "יותר מדי כרטיסים", bad_item: "בחירה לא תקינה",
      bad_buyer: "בדקו שם וטלפון", empty: "לא נבחרו כרטיסים", canceled: "האירוע בוטל", over: "האירוע כבר התקיים", bad_status: "אי אפשר לשנות את המצב", not_image: "רק PNG, JPEG או WebP", too_large: "התמונה גדולה מדי",
      forbidden: "רק לבעלים", rate_limited: "יותר מדי פעולות, נסו שוב בעוד כמה דקות", generic: "משהו השתבש, נסו שוב", network: "אין חיבור, נסו שוב",
    } as Record<string, string>,
  },
  ar: {
    events: "الفعاليات", newEvent: "فعالية جديدة", signOut: "خروج", loading: "جارٍ التحميل...", noEvents: "لا توجد فعاليات بعد. أنشئوا فعالية، أضيفوا أقسام تذاكر (وقوف أو مقاعد مرقمة) وافتحوا البيع.",
    colEvent: "الفعالية", colWhen: "متى", colSold: "بيعت", colWaiting: "بانتظار الدفع", colIn: "دخلوا", colIncome: "مدفوع", open: "فتح", back: "← كل الفعاليات",
    status: { draft: "مسودة", on_sale: "في البيع", closed: "البيع مغلق", canceled: "أُلغيت" } as Record<string, string>,
    tabs: { sales: "الطلبات", hall: "القاعة والمقاعد", door: "الدخول", details: "تفاصيل الفعالية" } as Record<string, string>,
    openSale: "فتح البيع", closeSale: "إغلاق البيع", reopen: "إعادة الفتح", cancelEvent: "إلغاء الفعالية", confirmCancelEvent: "إلغاء الفعالية؟ تُلغى كل الطلبات ويتلقى المشترون رسالة في التذكرة.", yesCancel: "نعم، ألغِ", no: "لا",
    remove: "إزالة الفعالية", confirmRemove: "إزالة الفعالية من القائمة؟", yesRemove: "نعم، أزل",
    share: "رابط البيع", copy: "نسخ", copied: "تم النسخ", showQr: "QR", publicPage: "صفحة الفعالية",
    title: "اسم الفعالية", subtitle: "سطر فرعي", venue: "المكان", address: "العنوان", date: "التاريخ", time: "ساعة البدء", doors: "فتح الأبواب", about: "عن الفعالية",
    holdHours: "كم ساعة يُحجز طلب غير مدفوع", maxPerOrder: "أقصى عدد تذاكر في الطلب", payNote: "طريقة الدفع (تظهر للمشتري بعد الحجز)", payNotePh: "مثلاً: Bit إلى 050-0000000 مع رقم الطلب، أو نقداً في الصندوق",
    save: "حفظ", saving: "جارٍ الحفظ...", saved: "تم الحفظ", cancel: "إلغاء", close: "إغلاق",
    filterAll: "الكل", search: "بحث بالاسم أو الهاتف أو رقم الطلب", colOrder: "الطلب", colBuyer: "المشتري", colSeats: "التذاكر", colTotal: "المبلغ", colStatus: "الحالة",
    orderStatus: { reserved: "بانتظار الدفع", paid: "مدفوع", canceled: "أُلغي", expired: "انتهت المدة" } as Record<string, string>,
    markPaid: "تأكيد الدفع", cancelOrder: "إلغاء", confirmCancelOrder: "إلغاء الطلب؟ تعود المقاعد للبيع.", noOrders: "لا توجد طلبات.", until: "حتى", boxOffice: "طلب في الصندوق", csv: "تصدير الجمهور (CSV)",
    box: "طلب في الصندوق / بالهاتف", buyerName: "الاسم", phone: "الهاتف", email: "البريد (اختياري)", paidNow: "دُفع الآن", pickSeats: "اختاروا مقاعد على الخريطة أو عدداً للقسم", make: "إنشاء الطلب", made: "أُنشئ الطلب",
    sections: "أقسام التذاكر", newSection: "قسم جديد", sectionName: "اسم القسم", kind: "النوع", ga: "وقوف / بلا مقعد", seatsKind: "مقاعد مرقمة", price: "السعر (₪)", color: "اللون", capacity: "العدد", rows: "صفوف", perRow: "مقاعد في الصف", rowStart: "ترقيم الصفوف", letters: "A, B, C", numbers: "1, 2, 3",
    place: "الموقع على الخريطة", x: "يمين-يسار", y: "أعلى-أسفل", w: "العرض", h: "الارتفاع", sold: (n: number) => `${n} مباعة/محجوزة`, removeSection: "إزالة القسم", noSections: "لا توجد أقسام بعد. أضيفوا وقوفاً أو مجموعة مقاعد مرقمة.",
    hold: "حجز مقاعد جانباً", holdHint: "اضغطوا على مقاعد في الخريطة (للضيوف، للتقنيين)، ثم «غير متاح للبيع». المقعد المباع لا يتغير.", holdOn: "غير متاح للبيع", holdOff: "إرجاع للبيع", picked: (n: number) => `${n} مختارة`, clear: "مسح",
    picture: "صورة القاعة (اختياري)", pictureHint: "PNG أو JPEG أو WebP حتى 1.5MB. تظهر خلف الخريطة في صفحة البيع.", removePicture: "إزالة الصورة",
    doorTitle: "المسح عند الدخول", scan: "مسح بالكاميرا", typeNumber: "أو رقم التذكرة", check: "فحص", entered: (a: number, b: number) => `${a} دخلوا من ${b}`,
    result: { ok: "✓ يمكن الدخول", already: "دخل سابقاً", unpaid: "غير مدفوع", canceled: "تذكرة ملغاة", other_event: "تذكرة لفعالية أخرى", unknown: "تذكرة غير معروفة" } as Record<string, string>,
    undo: "إلغاء الدخول", at: "في ", recent: "آخر المسوحات", scanBook: "مسح تذكرة", scanBookHint: "وجّهوا الكاميرا إلى الرمز في التذكرة", scanRead: "قُرئ: {code}", cameraError: "لا وصول إلى الكاميرا. يمكن كتابة رقم التذكرة.",
    errors: {
      title_required: "اسم الفعالية ناقص", date_required: "التاريخ ناقص", bad_time: "ساعة غير صحيحة (مثلاً 21:00)", bad_doors: "ساعة فتح الأبواب غير صحيحة", bad_hold: "ساعات الحجز: 1 إلى 336", bad_max: "تذاكر في الطلب: 1 إلى 50",
      no_sections: "أضيفوا قسم تذاكر أولاً", section_name_required: "اسم القسم ناقص", bad_kind: "نوع غير صحيح", bad_price: "سعر غير صحيح", bad_capacity: "العدد: 1 إلى 20,000", bad_rows: "الصفوف: 1 إلى 60", bad_per_row: "مقاعد في الصف: 1 إلى 80",
      too_many_seats: "حتى 2,000 مقعد في القسم", too_many_sections: "حتى 30 قسماً", section_sold: "في القسم تذاكر: لا يمكن تغيير الصفوف أو إزالته", below_sold: "العدد أقل مما بيع", kind_fixed: "لا يمكن تغيير نوع قسم قائم",
      has_tickets: "للفعالية تذاكر. ألغوها أولاً.", taken: "بيع المقعد لشخص آخر في الأثناء. لا يمكن وضع «دُفع».", seat_taken: "أحد المقاعد محجوز", sold_out: "لم يبقَ ما يكفي من الأماكن", too_many: "تذاكر كثيرة", bad_item: "اختيار غير صحيح",
      bad_buyer: "تحققوا من الاسم والهاتف", empty: "لم تُختر تذاكر", canceled: "أُلغيت الفعالية", over: "انتهت الفعالية", bad_status: "لا يمكن تغيير الحالة", not_image: "PNG أو JPEG أو WebP فقط", too_large: "الصورة كبيرة جداً",
      forbidden: "للمالك فقط", rate_limited: "عمليات كثيرة، حاولوا بعد دقائق", generic: "حدث خطأ، حاولوا مجدداً", network: "لا اتصال، حاولوا مجدداً",
    } as Record<string, string>,
  },
  en: {
    events: "Events", newEvent: "New event", signOut: "Sign out", loading: "Loading...", noEvents: "No events yet. Make an event, add ticket sections (standing or numbered seats), and open the sale.",
    colEvent: "Event", colWhen: "When", colSold: "Sold", colWaiting: "Awaiting payment", colIn: "In", colIncome: "Paid", open: "Open", back: "← All events",
    status: { draft: "Draft", on_sale: "On sale", closed: "Sales closed", canceled: "Canceled" } as Record<string, string>,
    tabs: { sales: "Orders", hall: "Hall and seats", door: "Door", details: "Event details" } as Record<string, string>,
    openSale: "Open the sale", closeSale: "Close the sale", reopen: "Reopen", cancelEvent: "Cancel the event", confirmCancelEvent: "Cancel the event? Every order is canceled and buyers get a message on their ticket.", yesCancel: "Yes, cancel", no: "No",
    remove: "Remove the event", confirmRemove: "Remove the event from the list?", yesRemove: "Yes, remove",
    share: "Sale link", copy: "Copy", copied: "Copied", showQr: "QR", publicPage: "Event page",
    title: "Event name", subtitle: "Subtitle", venue: "Venue", address: "Address", date: "Date", time: "Start time", doors: "Doors open", about: "About the event",
    holdHours: "Hours to hold an unpaid order", maxPerOrder: "Max tickets per order", payNote: "How to pay (shown to the buyer after reserving)", payNotePh: "e.g. a bank transfer with the order number, or cash at the box office",
    save: "Save", saving: "Saving...", saved: "Saved", cancel: "Cancel", close: "Close",
    filterAll: "All", search: "Search by name, phone or order number", colOrder: "Order", colBuyer: "Buyer", colSeats: "Tickets", colTotal: "Total", colStatus: "Status",
    orderStatus: { reserved: "Awaiting payment", paid: "Paid", canceled: "Canceled", expired: "Expired" } as Record<string, string>,
    markPaid: "Mark paid", cancelOrder: "Cancel", confirmCancelOrder: "Cancel the order? The seats go back on sale.", noOrders: "No orders.", until: "until", boxOffice: "Box-office order", csv: "Export audience (CSV)",
    box: "Box-office / phone order", buyerName: "Name", phone: "Phone", email: "Email (optional)", paidNow: "Paid now", pickSeats: "Pick seats on the map or a number for a section", make: "Create the order", made: "Order created",
    sections: "Ticket sections", newSection: "New section", sectionName: "Section name", kind: "Type", ga: "Standing / no seat", seatsKind: "Numbered seats", price: "Price (₪)", color: "Color", capacity: "Capacity", rows: "Rows", perRow: "Seats per row", rowStart: "Row labels", letters: "A, B, C", numbers: "1, 2, 3",
    place: "Place on the map", x: "Left-right", y: "Up-down", w: "Width", h: "Height", sold: (n: number) => `${n} sold/held`, removeSection: "Remove section", noSections: "No sections yet. Add standing or a block of numbered seats.",
    hold: "Hold seats back", holdHint: "Tap seats on the map (guests, technical), then \"Not for sale\". A sold seat doesn't change.", holdOn: "Not for sale", holdOff: "Back on sale", picked: (n: number) => `${n} selected`, clear: "Clear",
    picture: "Hall picture (optional)", pictureHint: "PNG, JPEG or WebP up to 1.5MB. Shown behind the map on the sale page.", removePicture: "Remove picture",
    doorTitle: "Door check-in", scan: "Scan with camera", typeNumber: "or ticket number", check: "Check", entered: (a: number, b: number) => `${a} of ${b} in`,
    result: { ok: "✓ Let in", already: "Already in", unpaid: "Not paid", canceled: "Canceled ticket", other_event: "Ticket for another event", unknown: "Unknown ticket" } as Record<string, string>,
    undo: "Undo entry", at: "at ", recent: "Recent scans", scanBook: "Scan ticket", scanBookHint: "Point the camera at the ticket's code", scanRead: "Read: {code}", cameraError: "No camera access. Type the ticket number instead.",
    errors: {
      title_required: "The event needs a name", date_required: "Date is missing", bad_time: "Time isn't valid (e.g. 21:00)", bad_doors: "Doors time isn't valid", bad_hold: "Hold hours: 1 to 336", bad_max: "Tickets per order: 1 to 50",
      no_sections: "Add a ticket section first", section_name_required: "The section needs a name", bad_kind: "Invalid type", bad_price: "Invalid price", bad_capacity: "Capacity: 1 to 20,000", bad_rows: "Rows: 1 to 60", bad_per_row: "Seats per row: 1 to 80",
      too_many_seats: "Up to 2,000 seats per section", too_many_sections: "Up to 30 sections", section_sold: "The section has tickets: rows can't change and it can't be removed", below_sold: "Below what's already sold", kind_fixed: "A section's type can't change",
      has_tickets: "The event has tickets. Cancel it first.", taken: "The seat was sold to someone else meanwhile. Can't mark paid.", seat_taken: "A seat is already taken", sold_out: "Not enough places left", too_many: "Too many tickets", bad_item: "Invalid choice",
      bad_buyer: "Check name and phone", empty: "No tickets chosen", canceled: "The event is canceled", over: "The event has taken place", bad_status: "Can't change the status", not_image: "PNG, JPEG or WebP only", too_large: "The picture is too large",
      forbidden: "Owner only", rate_limited: "Too many actions, try again in a few minutes", generic: "Something went wrong, try again", network: "No connection, try again",
    } as Record<string, string>,
  },
};
type Str = (typeof D)["he"];
const err = (s: Str, code: string) => s.errors[code] ?? S0.errors[code] ?? S0.errors.generic;
const S0 = D.he;
const rid = () => crypto.randomUUID().replace(/-/g, "");

export default function EventlyDesk({ business }: { business: string | null }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState("");
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const lang: Lang = data?.business.lang === "ar" ? "ar" : data?.business.lang === "en" ? "en" : "he";
  const s = D[lang];

  const load = useCallback(async () => {
    const r = await fetch(`/api/evently${business ? `?business=${encodeURIComponent(business)}` : ""}`, { credentials: "same-origin" });
    if (r.status === 401) { window.location.href = "/evently/login"; return; }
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
  // The open event lives in the address (#e=<id> is not allowed by every host, so a plain #<id>).
  useEffect(() => {
    const fromHash = () => { const h = window.location.hash.slice(1); setOpenEvent(/^[0-9a-f-]{36}$/.test(h) ? h : null); };
    (async () => fromHash())();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  const go = (id: string | null) => { window.location.hash = id ?? ""; setOpenEvent(id); };

  const act: Act = useCallback(async (body) => post("/api/evently", { business: data?.business.id, ...body }), [data?.business.id]);

  if (failed) return <main className="trv trv-center"><p>{failed === "no_business" ? "אין כאן חשבון Evently. אם זו טעות, כתבו לנו." : S0.errors.generic}</p></main>;
  if (!data) return <main className="trv trv-center" aria-busy="true"><p>{S0.loading}</p></main>;
  const dir = lang === "en" ? "ltr" : "rtl";
  const owner = data.role === "owner";

  return (
    <div className="trv evd" dir={dir} lang={lang}>
      <header className="trv-header">
        <div className="trv-header-row">
          {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
          <a href="/evently" onClick={(e) => { e.preventDefault(); go(null); }}><img className="trv-logo evd-logo" src="/evently/logo-960.png" alt="Evently" width={104} height={33} /></a>
          {data.businesses.length > 1 ? (
            <select className="trv-agency" value={data.business.id} onChange={(e) => { window.location.href = `/evently?business=${encodeURIComponent(e.target.value)}`; }} aria-label={data.business.name}>
              {data.businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          ) : <strong className="trv-agency-name">{data.business.name}</strong>}
          <span className="trv-me">{data.me.name}</span>
          <button className="trv-link" onClick={async () => { await post("/api/auth", { action: "logout" }); window.location.href = "/evently/login"; }}>{s.signOut}</button>
        </div>
      </header>
      {notice && <p className="trv-toast" role="status">{notice}</p>}
      <main id="main" className="trv-main">
        {openEvent ? (
          <EventView key={openEvent} s={s} lang={lang} id={openEvent} business={data.business.id} owner={owner} act={act} notify={setNotice}
            onBack={() => { go(null); load(); }} onGone={() => { go(null); load(); }} />
        ) : (
          <section aria-labelledby="evd-events-title">
            <div className="trv-toolbar">
              <h1 id="evd-events-title">{s.events}</h1>
              {owner && <button className="trv-btn" type="button" onClick={() => setCreating(true)}>+ {s.newEvent}</button>}
            </div>
            {!data.events.length ? <p className="trv-empty">{s.noEvents}</p> : (
              <div className="trv-table-wrap">
                <table className="trv-table">
                  <thead><tr><th>{s.colEvent}</th><th>{s.colWhen}</th><th>{s.colStatus}</th><th>{s.colSold}</th><th>{s.colWaiting}</th><th>{s.colIn}</th><th>{s.colIncome}</th><th><span className="trv-sr">{s.open}</span></th></tr></thead>
                  <tbody>
                    {data.events.map((e) => (
                      <tr key={e.id} className={Date.parse(e.starts_at) < Date.parse(data.now) - 6 * 3_600_000 ? "evd-past" : ""}>
                        <td><b>{e.title}</b>{e.venue && <small className="trv-sub">{e.venue}</small>}</td>
                        <td className="trv-num">{e.date.split("-").reverse().join(".")} · {e.time}</td>
                        <td><span className={`evd-badge is-${e.status}`}>{s.status[e.status]}</span></td>
                        <td className="trv-num">{e.sold} / {e.capacity}</td>
                        <td className="trv-num">{e.reserved}</td>
                        <td className="trv-num">{e.entered}</td>
                        <td className="trv-num">{money(e.paid_total, lang)}</td>
                        <td className="trv-row-acts"><button className="trv-btn-soft" type="button" onClick={() => go(e.id)}>{s.open}</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
      {creating && (
        <div className="trv-panel-back" onClick={(e) => { if (e.target === e.currentTarget) setCreating(false); }}>
          <div className="trv-panel" role="dialog" aria-modal="true" aria-labelledby="evd-new-title">
            <div className="trv-panel-head"><h2 id="evd-new-title">{s.newEvent}</h2><button type="button" className="trv-x" onClick={() => setCreating(false)} aria-label={s.close}>×</button></div>
            <EventForm s={s} act={act} event={null} onSaved={(id) => { setCreating(false); setNotice(s.saved); load(); go(id); }} onCancel={() => setCreating(false)} />
          </div>
        </div>
      )}
    </div>
  );
}

function EventForm({ s, act, event, onSaved, onCancel }: { s: Str; act: Act; event: EvEvent | null; onSaved: (id: string) => void; onCancel?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true); setError("");
    const r = await act({ action: "save_event", id: event?.id, event: { ...f, hold_hours: Number(f.hold_hours), max_per_order: Number(f.max_per_order) } });
    setBusy(false);
    if (r.ok) onSaved((r.data as { id: string }).id); else setError(err(s, r.code));
  }
  return (
    <form className="evd-form" onSubmit={submit}>
      <div className="trv-grid">
        <label className="trv-span2">{s.title}<input name="title" required maxLength={80} defaultValue={event?.title ?? ""} /></label>
        <label>{s.subtitle}<input name="subtitle" maxLength={80} defaultValue={event?.subtitle ?? ""} /></label>
        <label>{s.date}<input name="date" type="date" required defaultValue={event?.date ?? ""} /></label>
        <label>{s.time}<input name="time" type="time" required defaultValue={event?.time ?? "21:00"} /></label>
        <label>{s.doors}<input name="doors" type="time" defaultValue={event?.doors ?? ""} /></label>
        <label>{s.venue}<input name="venue" maxLength={80} defaultValue={event?.venue ?? ""} /></label>
        <label className="trv-span2">{s.address}<input name="address" maxLength={140} defaultValue={event?.address ?? ""} /></label>
        <label className="trv-span3">{s.about}<textarea name="about" rows={3} maxLength={1500} defaultValue={event?.about ?? ""} /></label>
        <label className="trv-span3">{s.payNote}<textarea name="pay_note" rows={2} maxLength={400} placeholder={s.payNotePh} defaultValue={event?.pay_note ?? ""} /></label>
        <label>{s.holdHours}<input name="hold_hours" type="number" min={1} max={336} defaultValue={event?.hold_hours ?? 48} /></label>
        <label>{s.maxPerOrder}<input name="max_per_order" type="number" min={1} max={50} defaultValue={event?.max_per_order ?? 10} /></label>
      </div>
      {error && <p className="trv-error" role="alert">{error}</p>}
      <div className="evd-foot">
        <button className="trv-btn" disabled={busy}>{busy ? s.saving : s.save}</button>
        {onCancel && <button type="button" className="trv-btn-soft" onClick={onCancel}>{s.cancel}</button>}
      </div>
    </form>
  );
}

function EventView({ s, lang, id, business, owner, act, notify, onBack, onGone }: { s: Str; lang: Lang; id: string; business: string; owner: boolean; act: Act; notify: (m: string) => void; onBack: () => void; onGone: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [tab, setTab] = useState<"sales" | "hall" | "door" | "details">("sales");
  const [confirm, setConfirm] = useState<"cancel" | "remove" | null>(null);
  const [qr, setQr] = useState(false);
  const [filter, setFilter] = useState<{ status: string; q: string }>({ status: "", q: "" });
  const w = evWords(lang);

  const load = useCallback(async (f = filter) => {
    const p = new URLSearchParams({ business, event: id });
    if (f.status) p.set("status", f.status);
    if (f.q) p.set("q", f.q);
    const r = await fetch(`/api/evently?${p}`, { credentials: "same-origin" });
    if (r.status === 404) { onGone(); return; }
    if (r.ok) setD(await r.json());
  }, [business, id, filter, onGone]);
  useEffect(() => {
    let stop = false;
    (async () => { if (!stop) await load(); })();
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- first load; filters reload by themselves
  }, [id]);

  if (!d) return <p aria-busy="true">{s.loading}</p>;
  const e = d.event;
  const link = `${d.origin}/e/${e.public_key}`;
  const setStatus = async (status: string) => {
    const r = await act({ action: "status", event: id, status });
    if (r.ok) { notify(s.saved); setConfirm(null); load(); } else notify(err(s, r.code));
  };
  return (
    <section aria-labelledby="evd-event-title" className="evd-event">
      <p><button type="button" className="trv-link" onClick={onBack}>{s.back}</button></p>
      <div className="trv-toolbar">
        <h1 id="evd-event-title">{e.title}</h1>
        <span className={`evd-badge is-${e.status}`}>{s.status[e.status]}</span>
        <span className="trv-sub trv-num">{e.date.split("-").reverse().join(".")} · {e.time}</span>
        {owner && (
          <span className="evd-status-acts">
            {e.status === "draft" && <button type="button" className="trv-btn" onClick={() => setStatus("on_sale")}>{s.openSale}</button>}
            {e.status === "on_sale" && <button type="button" className="trv-btn-soft" onClick={() => setStatus("closed")}>{s.closeSale}</button>}
            {e.status === "closed" && <button type="button" className="trv-btn-soft" onClick={() => setStatus("on_sale")}>{s.reopen}</button>}
            {e.status !== "canceled" && confirm !== "cancel" && <button type="button" className="trv-link trv-danger" onClick={() => setConfirm("cancel")}>{s.cancelEvent}</button>}
            {e.status === "canceled" && confirm !== "remove" && <button type="button" className="trv-link trv-danger" onClick={() => setConfirm("remove")}>{s.remove}</button>}
          </span>
        )}
      </div>
      {confirm === "cancel" && (
        <p className="trv-confirm evd-confirm" role="alert">{s.confirmCancelEvent}
          <button type="button" className="trv-btn trv-btn-danger" onClick={() => setStatus("canceled")}>{s.yesCancel}</button>
          <button type="button" className="trv-btn-soft" onClick={() => setConfirm(null)}>{s.no}</button></p>
      )}
      {confirm === "remove" && (
        <p className="trv-confirm evd-confirm" role="alert">{s.confirmRemove}
          <button type="button" className="trv-btn trv-btn-danger" onClick={async () => { const r = await act({ action: "archive_event", event: id }); if (r.ok) onGone(); else notify(err(s, r.code)); }}>{s.yesRemove}</button>
          <button type="button" className="trv-btn-soft" onClick={() => setConfirm(null)}>{s.no}</button></p>
      )}
      <div className="evd-share">
        <span className="evd-share-label">{s.share}</span>
        <a className="evd-share-link trv-num" href={link} target="_blank" rel="noreferrer">{link.replace(/^https?:\/\//, "")}</a>
        <button type="button" className="trv-btn-soft" onClick={async () => notify((await copyText(link)) ? s.copied : link)}>{s.copy}</button>
        <button type="button" className="trv-btn-soft" aria-expanded={qr} onClick={() => setQr(!qr)}>{s.showQr}</button>
        <span className="evd-stats">{d.door.valid} {w.valid} · {d.door.entered} {w.used}</span>
        {qr && <div className="evd-qr"><QrImage text={link} size={180} label={`${s.share}: ${e.title}`} /></div>}
      </div>
      <nav className="trv-tabs evd-tabs" aria-label={e.title}>
        {(["sales", "hall", "door", "details"] as const).map((k) => (
          <button key={k} type="button" aria-current={tab === k ? "page" : undefined} className={tab === k ? "is-on" : ""} onClick={() => setTab(k)}>{s.tabs[k]}</button>
        ))}
      </nav>
      {tab === "sales" && <Sales s={s} lang={lang} d={d} business={business} act={act} notify={notify} filter={filter} setFilter={(f) => { setFilter(f); load(f); }} reload={() => load()} />}
      {tab === "hall" && <Hall s={s} lang={lang} d={d} business={business} owner={owner} act={act} notify={notify} reload={() => load()} />}
      {tab === "door" && <Door s={s} d={d} act={act} reload={() => load()} />}
      {tab === "details" && (owner ? <div className="trv-card"><EventForm s={s} act={act} event={e} onSaved={() => { notify(s.saved); load(); }} /></div> : <p className="trv-empty">{s.errors.forbidden}</p>)}
    </section>
  );
}

function Sales({ s, lang, d, business, act, notify, filter, setFilter, reload }: { s: Str; lang: Lang; d: Detail; business: string; act: Act; notify: (m: string) => void; filter: { status: string; q: string }; setFilter: (f: { status: string; q: string }) => void; reload: () => void }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const [box, setBox] = useState(false);
  const [q, setQ] = useState(filter.q);
  const fmt = useMemo(() => new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }), [lang]);
  const paid = async (o: Order) => { const r = await act({ action: "mark_paid", event: d.event.id, order: o.id }); notify(r.ok ? s.saved : err(s, r.code)); reload(); };
  const cancel = async (o: Order) => { const r = await act({ action: "cancel_order", event: d.event.id, order: o.id }); setConfirm(null); notify(r.ok ? s.saved : err(s, r.code)); reload(); };
  return (
    <div className="evd-sales">
      <div className="trv-toolbar">
        <div className="trv-seg" role="group" aria-label={s.colStatus}>
          {["", "reserved", "paid", "expired", "canceled"].map((k) => (
            <button key={k} type="button" className={filter.status === k ? "is-on" : ""} aria-pressed={filter.status === k} onClick={() => setFilter({ ...filter, status: k })}>{k ? s.orderStatus[k] : s.filterAll}</button>
          ))}
        </div>
        <form className="evd-search" onSubmit={(e) => { e.preventDefault(); setFilter({ ...filter, q }); }} role="search">
          <input className="trv-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.search} aria-label={s.search} />
        </form>
        <a className="trv-btn-soft" href={`/api/evently?${new URLSearchParams({ business, event: d.event.id, csv: "1" })}`}>{s.csv}</a>
        {d.event.status !== "canceled" && <button type="button" className="trv-btn" onClick={() => setBox(true)}>+ {s.boxOffice}</button>}
      </div>
      {!d.orders.length ? <p className="trv-empty">{s.noOrders}</p> : (
        <div className="trv-table-wrap">
          <table className="trv-table">
            <thead><tr><th>{s.colOrder}</th><th>{s.colBuyer}</th><th>{s.colSeats}</th><th>{s.colTotal}</th><th>{s.colStatus}</th><th><span className="trv-sr">{s.open}</span></th></tr></thead>
            <tbody>
              {d.orders.map((o) => (
                <tr key={o.id}>
                  <td><b className="trv-num">{o.ref}</b><small className="trv-sub">{fmt.format(new Date(o.created))}</small></td>
                  <td>{o.name}<small className="trv-sub trv-num">{o.phone}</small></td>
                  <td>{o.tickets}<small className="trv-sub">{o.seats}</small></td>
                  <td className="trv-num">{money(o.total, lang)}</td>
                  <td><span className={`evd-badge is-${o.status}`}>{s.orderStatus[o.status]}</span>{o.status === "reserved" && o.hold_until && <small className="trv-sub">{s.until} {fmt.format(new Date(o.hold_until))}</small>}{o.entered > 0 && <small className="trv-sub">{o.entered} {evWords(lang).used}</small>}</td>
                  <td className="trv-row-acts">
                    {confirm === o.id ? (
                      <span className="trv-confirm">{s.confirmCancelOrder}<button type="button" className="trv-btn trv-btn-danger" onClick={() => cancel(o)}>{s.yesCancel}</button><button type="button" className="trv-btn-soft" onClick={() => setConfirm(null)}>{s.no}</button></span>
                    ) : (
                      <span className="evd-row-acts">
                        {(o.status === "reserved" || o.status === "expired") && <button type="button" className="trv-btn evd-paid" onClick={() => paid(o)}>{s.markPaid}</button>}
                        <a className="trv-link" href={`/o/${o.key}`} target="_blank" rel="noreferrer">{s.open}</a>
                        {(o.status === "reserved" || o.status === "paid") && <button type="button" className="trv-link trv-danger" onClick={() => setConfirm(o.id)}>{s.cancelOrder}</button>}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {box && <BoxOffice s={s} lang={lang} d={d} act={act} onClose={() => setBox(false)} onDone={() => { setBox(false); notify(s.made); reload(); }} />}
    </div>
  );
}

function BoxOffice({ s, lang, d, act, onClose, onDone }: { s: Str; lang: Lang; d: Detail; act: Act; onClose: () => void; onDone: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(rid());
  const w = evWords(lang);
  const total = [...picked].reduce((a, id) => a + (d.sections.find((x) => x.id === d.seats.find((y) => y.id === id)?.section)?.price ?? 0), 0) + Object.entries(qty).reduce((a, [id, n]) => a + (d.sections.find((x) => x.id === id)?.price ?? 0) * n, 0);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const items = [...[...picked].map((id) => ({ section: d.seats.find((x) => x.id === id)!.section, seat: id })), ...Object.entries(qty).filter(([, n]) => n > 0).map(([section, n]) => ({ section, qty: n }))];
    setBusy(true); setError("");
    const r = await act({ action: "box_office", event: d.event.id, request: request.current, paid: f.get("paid") === "on", buyer: { name: f.get("name"), phone: f.get("phone"), email: f.get("email") }, items });
    setBusy(false);
    if (r.ok) onDone(); else { if (!r.network) request.current = rid(); setError(err(s, r.code)); }
  }
  return (
    <div className="trv-panel-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="trv-panel" role="dialog" aria-modal="true" aria-labelledby="evd-box-title" onSubmit={submit}>
        <div className="trv-panel-head"><h2 id="evd-box-title">{s.box}</h2><button type="button" className="trv-x" onClick={onClose} aria-label={s.close}>×</button></div>
        <p className="trv-hint">{s.pickSeats}</p>
        {d.seats.length > 0 && <EventMap sections={d.sections} seats={d.seats} picture={d.event.map ? `/api/evently/map?id=${d.event.map}` : null} lang={lang} picked={picked} mode="buy" stage={w.stage}
          onSeat={(seat) => { const n = new Set(picked); if (n.has(seat.id)) n.delete(seat.id); else n.add(seat.id); setPicked(n); request.current = rid(); }} />}
        <ul className="wsk-list">
          {d.sections.filter((x) => x.kind === "ga").map((x) => (
            <li key={x.id}><b>{x.name}</b><small className="trv-sub">{money(x.price, lang)} · {x.left}</small>
              <input type="number" className="trv-n" min={0} max={x.left} value={qty[x.id] ?? 0} aria-label={`${w.qty}: ${x.name}`} onChange={(ev) => { setQty({ ...qty, [x.id]: Math.max(0, Math.min(x.left, Number(ev.target.value) || 0)) }); request.current = rid(); }} /></li>
          ))}
        </ul>
        <div className="trv-grid">
          <label>{s.buyerName}<input name="name" required minLength={2} maxLength={60} /></label>
          <label>{s.phone}<input name="phone" type="tel" required dir="ltr" inputMode="tel" /></label>
          <label>{s.email}<input name="email" type="email" dir="ltr" /></label>
        </div>
        <label className="trv-check"><input type="checkbox" name="paid" defaultChecked />{s.paidNow}</label>
        <p className="trv-reach">{w.total}: <span className="trv-num">{money(total, lang)}</span></p>
        {error && <p className="trv-error" role="alert">{error}</p>}
        <div className="trv-panel-foot"><button className="trv-btn" disabled={busy || (!picked.size && !Object.values(qty).some(Boolean))}>{busy ? s.saving : s.make}</button><button type="button" className="trv-btn-soft" onClick={onClose}>{s.cancel}</button></div>
      </form>
    </div>
  );
}

type SForm = { name: string; kind: "ga" | "seats"; price: string; color: string; capacity: string; rows: string; per_row: string; row_start: string; x: number; y: number; w: number; h: number };
const NEW_SECTION: SForm = { name: "", kind: "seats", price: "", color: "#6D32DE", capacity: "100", rows: "10", per_row: "12", row_start: "A", x: 10, y: 18, w: 80, h: 50 };

function Hall({ s, lang, d, business, owner, act, notify, reload }: { s: Str; lang: Lang; d: Detail; business: string; owner: boolean; act: Act; notify: (m: string) => void; reload: () => void }) {
  const [sel, setSel] = useState<string | "new" | null>(d.sections.length ? null : "new");
  const [f, setF] = useState<SForm>(NEW_SECTION);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const w = evWords(lang);
  const edit = (id: string | "new" | null) => {
    setSel(id); setError("");
    const x = d.sections.find((y) => y.id === id);
    setF(x ? { name: x.name, kind: x.kind, price: String(x.price / 100), color: x.color, capacity: String(x.capacity ?? ""), rows: String(x.rows ?? ""), per_row: String(x.per_row ?? ""), row_start: x.row_start, x: x.x, y: x.y, w: x.w, h: x.h } : NEW_SECTION);
  };
  // The map shows the section being edited where the sliders put it.
  const preview: MapSection[] = d.sections.map((x) => (x.id === sel ? { ...x, name: f.name || x.name, color: f.color, x: f.x, y: f.y, w: f.w, h: f.h } : x));
  if (sel === "new") preview.push({ id: "new", name: f.name || s.newSection, kind: f.kind, price: 0, color: f.color, rows: Number(f.rows) || 1, per_row: Number(f.per_row) || 1, x: f.x, y: f.y, w: f.w, h: f.h });
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const r = await act({ action: "save_section", event: d.event.id, id: sel === "new" ? null : sel, section: { ...f, capacity: Number(f.capacity), rows: Number(f.rows), per_row: Number(f.per_row) } });
    setBusy(false);
    if (r.ok) { notify(s.saved); setSel((r.data as { id: string }).id); reload(); } else setError(err(s, r.code));
  }
  async function upload(file: File) {
    const r = await fetch(`/api/evently/map?${new URLSearchParams({ business, event: d.event.id })}`, { method: "POST", body: file, headers: { "content-type": file.type || "application/octet-stream" } });
    const j = await r.json().catch(() => ({})) as { code?: string };
    notify(r.ok ? s.saved : err(s, j.code ?? "generic"));
    reload();
  }
  const sec = d.sections.find((x) => x.id === sel);
  const range = (k: "x" | "y" | "w" | "h", lo: number, hi: number) => (
    <label>{s[k]}<input type="range" min={lo} max={hi} step={0.5} value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} /></label>
  );
  return (
    <div className="evd-hall">
      <div className="evd-hall-map">
        <EventMap sections={preview} seats={d.seats} picture={d.event.map ? `/api/evently/map?id=${d.event.map}` : null} lang={lang} picked={picked} mode="admin" stage={w.stage}
          selectedSection={sel} onSection={owner ? (x) => edit(x.id === "new" ? "new" : x.id) : undefined}
          onSeat={owner ? (seat) => { const n = new Set(picked); if (n.has(seat.id)) n.delete(seat.id); else n.add(seat.id); setPicked(n); } : undefined} />
        {owner && (
          <div className="trv-card evd-hold">
            <h2>{s.hold}</h2>
            <p className="trv-hint">{s.holdHint}</p>
            <div className="evd-foot">
              <span className="trv-reach">{s.picked(picked.size)}</span>
              <button type="button" className="trv-btn-soft" disabled={!picked.size} onClick={async () => { const r = await act({ action: "block_seats", event: d.event.id, seats: [...picked], blocked: true }); notify(r.ok ? s.saved : err(s, r.code)); setPicked(new Set()); reload(); }}>{s.holdOn}</button>
              <button type="button" className="trv-btn-soft" disabled={!picked.size} onClick={async () => { const r = await act({ action: "block_seats", event: d.event.id, seats: [...picked], blocked: false }); notify(r.ok ? s.saved : err(s, r.code)); setPicked(new Set()); reload(); }}>{s.holdOff}</button>
              {picked.size > 0 && <button type="button" className="trv-link" onClick={() => setPicked(new Set())}>{s.clear}</button>}
            </div>
            <h2>{s.picture}</h2>
            <p className="trv-hint">{s.pictureHint}</p>
            <div className="evd-foot">
              <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={s.picture} onChange={(e) => { const file = e.target.files?.[0]; if (file) upload(file); e.target.value = ""; }} />
              {d.event.map && <button type="button" className="trv-link trv-danger" onClick={async () => { await act({ action: "map", event: d.event.id, map: null }); reload(); }}>{s.removePicture}</button>}
            </div>
          </div>
        )}
      </div>
      <div className="evd-hall-side">
        <div className="trv-toolbar"><h2>{s.sections}</h2>{owner && <button type="button" className="trv-btn-soft" onClick={() => edit("new")}>+ {s.newSection}</button>}</div>
        {!d.sections.length && sel !== "new" && <p className="trv-empty">{s.noSections}</p>}
        <ul className="evd-secs">
          {d.sections.map((x) => (
            <li key={x.id} className={sel === x.id ? "is-on" : ""} style={{ ["--sec" as string]: x.color }}>
              <button type="button" onClick={() => edit(x.id)} disabled={!owner}>
                <span className="evd-sec-dot" aria-hidden="true" /><b>{x.name}</b>
                <small>{money(x.price, lang)} · {x.kind === "ga" ? `${x.capacity}` : `${x.rows}×${x.per_row}`} · {s.sold(x.sold)}</small>
              </button>
            </li>
          ))}
        </ul>
        {owner && sel && (
          <form className="trv-card evd-sec-form" onSubmit={save}>
            <h3>{sel === "new" ? s.newSection : sec?.name}</h3>
            <div className="trv-grid evd-grid2">
              <label className="trv-span2">{s.sectionName}<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={40} /></label>
              <label>{s.kind}<select value={f.kind} disabled={sel !== "new"} onChange={(e) => setF({ ...f, kind: e.target.value as "ga" | "seats" })}><option value="seats">{s.seatsKind}</option><option value="ga">{s.ga}</option></select></label>
              <label>{s.price}<input value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} inputMode="decimal" dir="ltr" placeholder="0" /></label>
              {f.kind === "ga" ? (
                <label>{s.capacity}<input type="number" min={1} max={20000} value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} /></label>
              ) : (
                <>
                  <label>{s.rows}<input type="number" min={1} max={60} value={f.rows} onChange={(e) => setF({ ...f, rows: e.target.value })} /></label>
                  <label>{s.perRow}<input type="number" min={1} max={80} value={f.per_row} onChange={(e) => setF({ ...f, per_row: e.target.value })} /></label>
                  <label>{s.rowStart}<select value={f.row_start} onChange={(e) => setF({ ...f, row_start: e.target.value })}><option value="A">{s.letters}</option><option value="1">{s.numbers}</option></select></label>
                </>
              )}
              <label>{s.color}<input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></label>
            </div>
            <fieldset className="trv-fs"><legend>{s.place}</legend><div className="trv-grid evd-grid2">{range("x", 0, 95)}{range("y", 0, 95)}{range("w", 5, 100)}{range("h", 5, 100)}</div></fieldset>
            {error && <p className="trv-error" role="alert">{error}</p>}
            <div className="evd-foot">
              <button className="trv-btn" disabled={busy}>{busy ? s.saving : s.save}</button>
              <button type="button" className="trv-btn-soft" onClick={() => setSel(null)}>{s.close}</button>
              {sel !== "new" && <button type="button" className="trv-link trv-danger trv-push" onClick={async () => { const r = await act({ action: "remove_section", event: d.event.id, id: sel }); if (r.ok) { setSel(null); reload(); } else setError(err(s, r.code)); }}>{s.removeSection}</button>}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

type Scan = { id: string; result: string; ticket?: { number: string; holder: string; section: string; seat: string | null; entered: string | null }; at: number; code: string };

function Door({ s, d, act, reload }: { s: Str; d: Detail; act: Act; reload: () => void }) {
  const [camera, setCamera] = useState(false);
  const [num, setNum] = useState("");
  const [last, setLast] = useState<Scan | null>(null);
  const [list, setList] = useState<Scan[]>([]);
  const [counts, setCounts] = useState(d.door);
  const busy = useRef(false);
  const t = useCallback((k: string, v?: Record<string, string | number>) => {
    const text = (s as unknown as Record<string, string>)[k] ?? k;
    return v ? text.replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? "")) : text;
  }, [s]);
  const check = useCallback(async (code: string) => {
    if (busy.current || !code.trim()) return;
    busy.current = true;
    const scan = rid();
    let r = await act({ action: "door", event: d.event.id, code: code.trim(), scan });
    // A lost answer: the same scan id again gets the same answer, counted once.
    if (!r.ok && r.network) r = await act({ action: "door", event: d.event.id, code: code.trim(), scan });
    busy.current = false;
    if (!r.ok) { setLast({ id: scan, result: r.network ? "network" : "unknown", at: Date.now(), code }); return; }
    const a = r.data as { result: string; ticket?: Scan["ticket"]; counts: { entered: number; valid: number } };
    const one = { id: scan, result: a.result, ticket: a.ticket, at: Date.now(), code };
    setLast(one);
    setCounts(a.counts);
    setList((l) => [one, ...l].slice(0, 30));
    navigator.vibrate?.(a.result === "ok" ? 80 : [60, 60, 60]);
  }, [act, d.event.id]);
  const fmt = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="evd-door">
      <div className="trv-card">
        <h2>{s.doorTitle}</h2>
        <p className="evd-count" aria-live="polite">{s.entered(counts.entered, counts.valid)}</p>
        {last && (
          <div className={`evd-result is-${last.result}`} role="status" aria-live="assertive">
            <b>{s.result[last.result] ?? s.errors.network}</b>
            {last.ticket && <span>{last.ticket.holder} · {last.ticket.section}{last.ticket.seat ? ` ${last.ticket.seat}` : ""} · <span className="trv-num">{last.ticket.number}</span>{last.result === "already" && last.ticket.entered ? ` · ${s.at}${fmt.format(new Date(last.ticket.entered))}` : ""}</span>}
          </div>
        )}
        {camera ? <BookScanner t={t} keepOpen onCode={(c) => check(c)} onClose={() => setCamera(false)} /> : <button type="button" className="trv-btn evd-scan" onClick={() => setCamera(true)}>{s.scan}</button>}
        <form className="evd-foot" onSubmit={(e) => { e.preventDefault(); check(num); setNum(""); }}>
          <label className="evd-num-field">{s.typeNumber}<input value={num} onChange={(e) => setNum(e.target.value)} inputMode="numeric" dir="ltr" autoComplete="off" /></label>
          <button className="trv-btn-soft" disabled={!num.trim()}>{s.check}</button>
        </form>
      </div>
      {list.length > 0 && (
        <div className="trv-card">
          <h2>{s.recent}</h2>
          <ul className="wsk-list">
            {list.map((x) => (
              <li key={x.id}><span className={`evd-badge is-${x.result}`}>{s.result[x.result] ?? x.result}</span>{x.ticket ? <span>{x.ticket.holder} · <span className="trv-num">{x.ticket.number}</span></span> : <span className="trv-num">{x.code.slice(0, 20)}</span>}
                <small className="trv-sub">{fmt.format(new Date(x.at))}</small>
                {x.result === "ok" && x.ticket && <button type="button" className="trv-link" onClick={() => undo(x)}>{s.undo}</button>}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  async function undo(x: Scan) {
    // The scan answered with the ticket number; the server finds the ticket by it on this event.
    const r = await act({ action: "undo_entry", event: d.event.id, number: x.ticket?.number });
    if (r.ok) { setList((l) => l.filter((y) => y.id !== x.id)); setCounts((c) => ({ ...c, entered: Math.max(0, c.entered - 1) })); setLast(null); reload(); }
  }
}
