"use client";
// Perkly Workshops: the business's screens. Today's sessions and attendance, groups with their schedule and
// participants, payments, messages to a group, reminders before sessions, settings. A computer first; works on a phone.
import { useCallback, useEffect, useState } from "react";
import { copyText, post, type ApiResult } from "../../lib/api";
import { cleanDays, dayDate, endTime, PARTICIPANTS_MAX, plusDays, scheduleLine, staffWeek, weekStart, wsWords, type Group, type Reminder, type Session, type Staff } from "../../lib/workshops";

type Person = { id: string; name: string; contact: string | null; ws_phone: string | null; email: string | null; ws_key: string | null; due_date: string | null; google_wallet: string | null; apple: number; present: number; held: number };
type GroupRow = Group & { count: number; next: Session | null; held: number; left: number | null };
type DaySession = Session & { group: string; marked: number; came: number; people: number };
type Message = { id: string; text: string; grp: string | null; grp_name: string | null; course: string | null; staff_name: string | null; recipients: number; emailed: number; created: string };
type WeekSession = Session & { group: string; course: string | null; staff: string | null; teacher: string | null; minutes: number; people: number; marked: number; came: number };
type WeekData = { start: string; today: string; sessions: WeekSession[]; people: Record<string, { id: string; name: string }[]> };
type Data = {
  me: { name: string; email: string };
  business: { id: string; name: string; phone: string | null; lang: string };
  role: string;
  businesses: { id: string; name: string }[];
  groups: GroupRow[];
  staff: Staff[];
  day: string;
  sessions: DaySession[];
  unassigned: Person[];
  reminders: Reminder[];
  messages: Message[];
  today: string;
  mail: boolean;
};
type GroupDetail = { group: Group; participants: Person[]; sessions: (Session & { marked: number; came: number })[]; today: string; now: string };
type Lang = "he" | "ar" | "en";
type Act = (b: Record<string, unknown>) => Promise<ApiResult>;
type Tab = "today" | "week" | "groups" | "staff" | "payments" | "messages" | "reminders" | "settings";

const S = {
  he: {
    week: "לוח שבועי", staff: "צוות", course: "חוג", colCourse: "חוג", noCourse: "בלי חוג", courseHint: "כמה קבוצות באותו חוג (למשל ״שחייה״ בימים ובשעות שונים). כל משתתף בקבוצה אחת, והכרטיס שלו מראה את הימים והשעות שלו.",
    instructor: "מדריך/ה", noInstructor: "— בלי מדריך —", addTeamFirst: "אפשר להוסיף מדריכים בלשונית ״צוות״ ולבחור אותם כאן.",
    prevWeek: "השבוע הקודם", nextWeek: "השבוע הבא", thisWeek: "השבוע", weekOf: (a: string, b: string) => `שבוע ${a} עד ${b}`, allStaff: "כל הצוות", allCourses: "כל החוגים",
    people: (n: number) => n === 1 ? "משתתף אחד" : `${n} משתתפים`, noWeekSessions: "אין מפגשים בשבוע הזה.", messageGroup: "הודעה לקבוצה", nobodyYet: "עוד אין משתתפים בקבוצה.",
    teamTitle: "צוות", teamIntro: "מדריכים ומאמנים: לכל אחד צבע בלוח השבועי. בוחרים מדריך לכל קבוצה, והשם שלו מופיע בכרטיס של המשתתפים.",
    newStaff: "איש צוות חדש", staffName: "שם", role: "תפקיד (למשל מאמן)", color: "צבע בלוח", noStaff: "עוד אין אנשי צוות.", teaches: "מלמד/ת",
    noGroupsYet: "עוד לא שויך לקבוצה. פותחים קבוצה ובוחרים אותו כמדריך.", weekLoad: (h: number, m: number) => `${h} שעות בשבוע · ${m} מפגשים`, edit: "עריכה",
    confirmRemoveStaff: "להסיר מהצוות? הקבוצות שלו נשארות, בלי מדריך.", yesRemove: "כן, להסיר", orphanGroups: (n: number) => n === 1 ? "קבוצה אחת בלי מדריך" : `${n} קבוצות בלי מדריך`,
    toGroups: "קבוצות", toCourses: "חוג שלם (כל הקבוצות שלו)", toStaff: "כל התלמידים של מדריך", msgOf: (x: string) => x,
    varsOwn: "כל משתתף מקבל את הפרטים של הקבוצה שלו: {group}, {date} ו־{time} של המפגש הבא שלו.",
    today: "היום", groups: "קבוצות", payments: "תשלומים", messages: "הודעות", reminders: "תזכורות", settings: "הגדרות", signOut: "יציאה", loading: "טוען...",
    sessionsOn: "מפגשים ביום", noSessions: "אין מפגשים ביום הזה.", noGroups: "עוד אין קבוצות. בונים קבוצה עם ימים ושעה, מוסיפים משתתפים, וכל אחד מקבל כרטיס לארנק.",
    takeAttendance: "נוכחות", marked: (c: number, p: number) => `${c} נוכחים מתוך ${p}`, notMarked: "עוד לא סומנה", canceled: "בוטל",
    newGroup: "קבוצה חדשה", colGroup: "קבוצה", colSchedule: "ימים ושעה", colTeacher: "מדריך/ה", colPeople: "משתתפים", colNext: "המפגש הבא", colProgress: "מפגשים",
    held: (h: number, l: number | null) => l === null ? `${h} היו` : `${h} היו · ${l} נשארו`, open: "פתיחה",
    group: "קבוצה", name: "שם הקבוצה", teacher: "מדריך/ה", place: "מקום", days: "ימים קבועים", time: "שעת התחלה", minutes: "אורך (דקות)", start: "תאריך התחלה", end: "תאריך סיום (לא חובה)",
    total: "מספר מפגשים (לא חובה)", price: "מחיר (כפי שיופיע בכרטיס)", daysHint: "בלי ימים קבועים: מוסיפים מפגשים ידנית.",
    participants: "משתתפים", participant: "שם המשתתף/ת", contact: "איש קשר (הורה)", phone: "טלפון", email: "אימייל", addParticipant: "הוספת משתתף",
    remove: "הסרה", save: "שמירה", saving: "שומר...", cancel: "ביטול", close: "סגירה", saved: "נשמר", copied: "הועתק", deleteGroup: "מחיקת הקבוצה",
    confirmDeleteGroup: "למחוק את הקבוצה? המשתתפים נשארים עם הכרטיס, בלי קבוצה.", yesDelete: "כן, למחוק",
    card: "כרטיס", openCard: "פתיחה", link: "קישור", whatsapp: "וואטסאפ", inWallet: "בארנק", notYet: "עוד לא", sendMail: "שליחת הכרטיסים במייל",
    mailOff: "שליחת אימייל עוד לא מחוברת. אפשר לשלוח את הקישור בוואטסאפ.", mailDone: (n: number, m: number) => `נשלחו ${n} אימיילים${m ? ` · ל־${m} אין אימייל` : ""}`,
    sessions: "מפגשים", addSession: "הוספת מפגש", date: "תאריך", cancelSession: "ביטול המפגש", restore: "החזרה", notify: "להודיע למשתתפים", alsoEmail: "גם באימייל",
    confirmCancel: "לבטל את המפגש?", yesCancel: "כן, לבטל", past: "היה", attendance: "נוכחות", attendanceOf: "נוכחות", allPresent: "כולם נוכחים", present: "נוכח/ת", absent: "לא הגיע/ה",
    attended: (p: number, h: number) => `${p}/${h}`,
    nextPay: "תשלום הבא", paidMonth: "שולם, עוד חודש", clear: "ניקוי", noDue: "לא נקבע", payHint: "יום לפני התאריך, הכרטיס מזכיר להורה. אחרי תשלום לוחצים ״שולם״ והתאריך זז בחודש.",
    late: "עבר התאריך", unassigned: "משתתפים בלי קבוצה", unassignedHint: "כרטיסים מלפני Workshops או שהוסרו מקבוצה. בוחרים קבוצה, והכרטיס מתעדכן.", moveTo: "העברה לקבוצה",
    msgTitle: "הודעה למשתתפים", msgIntro: "ההודעה מגיעה לכרטיס בארנק כהתראה, ובאימייל אם מסמנים.", to: "אל", everyone: "כולם", text: "נוסח ההודעה",
    vars: "אפשר לכתוב {name} (שם פרטי), {group}, {date}, {time} (המפגש הבא), {place}.", reach: (p: number, e: number) => `יגיע ל־${p} משתתפים (${e} עם אימייל)`, nobody: "אין משתתפים",
    send: "שליחה", sending: "שולח...", confirmSend: (p: number) => `לשלוח ל־${p} משתתפים?`, yesSend: "כן, לשלוח", sentTo: (n: number) => `נשלח ל־${n} משתתפים`, history: "הודעות שנשלחו",
    remTitle: "תזכורות לפני כל מפגש", remIntro: "כל תזכורת יוצאת לכל מפגש בזמן שלה, לכל משתתפי הקבוצה: התראה בכרטיס בארנק, ובאימייל אם מסומן.",
    kindDays: "יום לפני / ביום", kindHours: "שעות לפני", dayBefore: "יום לפני", dayOf: "ביום המפגש", daysBefore: (n: number) => `${n} ימים לפני`, at: "בשעה", hoursBefore: "שעות לפני המפגש",
    active: "פעילה", addReminder: "תזכורת חדשה", noReminders: "אין תזכורות.",
    bizPhone: "טלפון לפניות", bizPhoneHint: "מופיע בגב הכרטיס של כל משתתף.", billing: "מנוי ותשלום ל־Perkly", design: "עיצוב הכרטיס", designHint: "את עיצוב הכרטיס (לוגו וצבעים) עושה Perkly. רוצים שינוי? כתבו לנו.",
    errors: {
      name_required: "חסר שם לקבוצה", bad_time: "שעה לא תקינה (למשל 17:00)", start_required: "חסר תאריך התחלה", bad_end: "תאריך סיום לא תקין", end_before_start: "הסיום לפני ההתחלה",
      bad_minutes: "אורך: 10 עד 600 דקות", bad_total: "מספר מפגשים: 1 עד 300", participant_name_required: "לכל משתתף צריך שם", bad_email: "אימייל לא תקין", bad_phone: "טלפון לא תקין",
      too_many_participants: `עד ${PARTICIPANTS_MAX} משתתפים בקבוצה`, bad_date: "תאריך לא תקין", date_past: "תאריך שכבר עבר", text_required: "חסר נוסח", bad_days: "מספר ימים לא תקין", bad_at: "שעה לא תקינה",
      bad_hours: "1 עד 48 שעות", no_recipients: "אין משתתפים", session_canceled: "המפגש בוטל", rate_limited: "יותר מדי פעולות, נסו שוב בעוד כמה דקות", mail_off: "אימייל לא מחובר",
      staff_name_required: "חסר שם", not_found: "לא נמצא", forbidden: "רק בעלים או מנהל", generic: "משהו השתבש, נסו שוב", network: "אין חיבור, נסו שוב",
    } as Record<string, string>,
  },
  ar: {
    week: "الجدول الأسبوعي", staff: "الطاقم", course: "الحلقة", colCourse: "الحلقة", noCourse: "بلا حلقة", courseHint: "عدة مجموعات في الحلقة نفسها (مثلاً «سباحة» في أيام وساعات مختلفة). كل مشارك في مجموعة واحدة، وبطاقته تُظهر أيامه وساعاته.",
    instructor: "المدرب/ة", noInstructor: "— بلا مدرب —", addTeamFirst: "يمكن إضافة مدربين في تبويب «الطاقم» واختيارهم هنا.",
    prevWeek: "الأسبوع السابق", nextWeek: "الأسبوع التالي", thisWeek: "هذا الأسبوع", weekOf: (a: string, b: string) => `أسبوع ${a} حتى ${b}`, allStaff: "كل الطاقم", allCourses: "كل الحلقات",
    people: (n: number) => n === 1 ? "مشارك واحد" : `${n} مشاركين`, noWeekSessions: "لا توجد لقاءات هذا الأسبوع.", messageGroup: "رسالة للمجموعة", nobodyYet: "لا يوجد مشاركون في المجموعة بعد.",
    teamTitle: "الطاقم", teamIntro: "المدربون: لكل واحد لون في الجدول الأسبوعي. اختاروا مدرباً لكل مجموعة، ويظهر اسمه في بطاقة المشاركين.",
    newStaff: "عضو طاقم جديد", staffName: "الاسم", role: "الدور (مثلاً مدرب)", color: "اللون في الجدول", noStaff: "لا يوجد طاقم بعد.", teaches: "يدرّس",
    noGroupsYet: "لم يُربط بمجموعة بعد. افتحوا مجموعة واختاروه مدرباً.", weekLoad: (h: number, m: number) => `${h} ساعات أسبوعياً · ${m} لقاءات`, edit: "تعديل",
    confirmRemoveStaff: "إزالة من الطاقم؟ تبقى مجموعاته بلا مدرب.", yesRemove: "نعم، أزل", orphanGroups: (n: number) => n === 1 ? "مجموعة واحدة بلا مدرب" : `${n} مجموعات بلا مدرب`,
    toGroups: "المجموعات", toCourses: "حلقة كاملة (كل مجموعاتها)", toStaff: "كل طلاب مدرب", msgOf: (x: string) => x,
    varsOwn: "يحصل كل مشارك على تفاصيل مجموعته: {group} و{date} و{time} للقائه القادم.",
    today: "اليوم", groups: "المجموعات", payments: "الدفعات", messages: "الرسائل", reminders: "التذكيرات", settings: "الإعدادات", signOut: "خروج", loading: "جارٍ التحميل...",
    sessionsOn: "لقاءات يوم", noSessions: "لا توجد لقاءات في هذا اليوم.", noGroups: "لا توجد مجموعات بعد. أنشئوا مجموعة بأيام وساعة، أضيفوا مشاركين، ويحصل كل واحد على بطاقة للمحفظة.",
    takeAttendance: "الحضور", marked: (c: number, p: number) => `${c} حاضرون من ${p}`, notMarked: "لم يُسجّل بعد", canceled: "أُلغي",
    newGroup: "مجموعة جديدة", colGroup: "المجموعة", colSchedule: "الأيام والساعة", colTeacher: "المدرب/ة", colPeople: "المشاركون", colNext: "اللقاء القادم", colProgress: "اللقاءات",
    held: (h: number, l: number | null) => l === null ? `${h} جرت` : `${h} جرت · ${l} متبقية`, open: "فتح",
    group: "مجموعة", name: "اسم المجموعة", teacher: "المدرب/ة", place: "المكان", days: "أيام ثابتة", time: "ساعة البدء", minutes: "المدة (دقائق)", start: "تاريخ البدء", end: "تاريخ الانتهاء (اختياري)",
    total: "عدد اللقاءات (اختياري)", price: "السعر (كما يظهر في البطاقة)", daysHint: "بلا أيام ثابتة: تُضاف اللقاءات يدوياً.",
    participants: "المشاركون", participant: "اسم المشارك/ة", contact: "جهة الاتصال (ولي الأمر)", phone: "الهاتف", email: "البريد", addParticipant: "إضافة مشارك",
    remove: "إزالة", save: "حفظ", saving: "جارٍ الحفظ...", cancel: "إلغاء", close: "إغلاق", saved: "تم الحفظ", copied: "تم النسخ", deleteGroup: "حذف المجموعة",
    confirmDeleteGroup: "حذف المجموعة؟ يبقى المشاركون مع البطاقة بلا مجموعة.", yesDelete: "نعم، احذف",
    card: "البطاقة", openCard: "فتح", link: "رابط", whatsapp: "واتساب", inWallet: "في المحفظة", notYet: "ليس بعد", sendMail: "إرسال البطاقات بالبريد",
    mailOff: "إرسال البريد غير متصل بعد. يمكن إرسال الرابط بواتساب.", mailDone: (n: number, m: number) => `أُرسلت ${n} رسائل${m ? ` · ${m} بلا بريد` : ""}`,
    sessions: "اللقاءات", addSession: "إضافة لقاء", date: "التاريخ", cancelSession: "إلغاء اللقاء", restore: "إرجاع", notify: "إبلاغ المشاركين", alsoEmail: "بالبريد أيضاً",
    confirmCancel: "إلغاء اللقاء؟", yesCancel: "نعم، ألغِ", past: "جرى", attendance: "الحضور", attendanceOf: "حضور", allPresent: "الجميع حاضرون", present: "حاضر/ة", absent: "غائب/ة",
    attended: (p: number, h: number) => `${p}/${h}`,
    nextPay: "الدفعة القادمة", paidMonth: "دُفع، شهر آخر", clear: "مسح", noDue: "غير محدد", payHint: "قبل الموعد بيوم، تذكّر البطاقة ولي الأمر. بعد الدفع اضغطوا «دُفع» فيتقدم الموعد شهراً.",
    late: "فات الموعد", unassigned: "مشاركون بلا مجموعة", unassignedHint: "بطاقات من قبل Workshops أو أزيلت من مجموعة. اختاروا مجموعة فتتحدث البطاقة.", moveTo: "نقل إلى مجموعة",
    msgTitle: "رسالة للمشاركين", msgIntro: "تصل الرسالة إلى البطاقة في المحفظة كإشعار، وبالبريد إن اخترتم.", to: "إلى", everyone: "الجميع", text: "نص الرسالة",
    vars: "يمكن كتابة {name} (الاسم الأول)، {group}، {date}، {time} (اللقاء القادم)، {place}.", reach: (p: number, e: number) => `تصل إلى ${p} مشاركين (${e} مع بريد)`, nobody: "لا يوجد مشاركون",
    send: "إرسال", sending: "جارٍ الإرسال...", confirmSend: (p: number) => `الإرسال إلى ${p} مشاركين؟`, yesSend: "نعم، أرسل", sentTo: (n: number) => `أُرسلت إلى ${n} مشاركين`, history: "الرسائل المرسلة",
    remTitle: "تذكيرات قبل كل لقاء", remIntro: "كل تذكير يخرج لكل لقاء في وقته، لكل مشاركي المجموعة: إشعار في البطاقة، وبالبريد إن اخترتم.",
    kindDays: "قبل يوم / في اليوم", kindHours: "ساعات قبل", dayBefore: "قبل يوم", dayOf: "يوم اللقاء", daysBefore: (n: number) => `قبل ${n} أيام`, at: "الساعة", hoursBefore: "ساعات قبل اللقاء",
    active: "مفعّل", addReminder: "تذكير جديد", noReminders: "لا توجد تذكيرات.",
    bizPhone: "هاتف للاستفسارات", bizPhoneHint: "يظهر خلف بطاقة كل مشارك.", billing: "الاشتراك والدفع لـ Perkly", design: "تصميم البطاقة", designHint: "تصمم Perkly البطاقة (الشعار والألوان). تريدون تغييراً؟ اكتبوا لنا.",
    errors: {
      name_required: "اسم المجموعة ناقص", bad_time: "ساعة غير صحيحة (مثلاً 17:00)", start_required: "تاريخ البدء ناقص", bad_end: "تاريخ الانتهاء غير صحيح", end_before_start: "الانتهاء قبل البدء",
      bad_minutes: "المدة: 10 إلى 600 دقيقة", bad_total: "عدد اللقاءات: 1 إلى 300", participant_name_required: "لكل مشارك اسم", bad_email: "البريد غير صحيح", bad_phone: "الهاتف غير صحيح",
      too_many_participants: `حتى ${PARTICIPANTS_MAX} مشاركاً في المجموعة`, bad_date: "تاريخ غير صحيح", date_past: "تاريخ مضى", text_required: "النص ناقص", bad_days: "عدد أيام غير صحيح", bad_at: "ساعة غير صحيحة",
      bad_hours: "من 1 إلى 48 ساعة", no_recipients: "لا يوجد مشاركون", session_canceled: "أُلغي اللقاء", rate_limited: "عمليات كثيرة، حاولوا بعد دقائق", mail_off: "البريد غير متصل",
      staff_name_required: "الاسم ناقص", not_found: "غير موجود", forbidden: "للمالك أو المدير فقط", generic: "حدث خطأ، حاولوا مجدداً", network: "لا اتصال، حاولوا مجدداً",
    } as Record<string, string>,
  },
  en: {
    week: "Week", staff: "Team", course: "Class", colCourse: "Class", noCourse: "No class", courseHint: "Several groups of the same class (say \"Swimming\" on different days and hours). Each participant is in one group, and their card shows their own days and times.",
    instructor: "Instructor", noInstructor: "— No instructor —", addTeamFirst: "Add instructors in the Team tab and pick them here.",
    prevWeek: "Previous week", nextWeek: "Next week", thisWeek: "This week", weekOf: (a: string, b: string) => `Week of ${a} to ${b}`, allStaff: "Whole team", allCourses: "All classes",
    people: (n: number) => n === 1 ? "1 participant" : `${n} participants`, noWeekSessions: "No sessions this week.", messageGroup: "Message the group", nobodyYet: "No participants in this group yet.",
    teamTitle: "Team", teamIntro: "Instructors and coaches: each has a color in the weekly calendar. Pick an instructor for each group, and their name shows on the participants' cards.",
    newStaff: "New team member", staffName: "Name", role: "Role (e.g. coach)", color: "Calendar color", noStaff: "No team members yet.", teaches: "Teaches",
    noGroupsYet: "Not in any group yet. Open a group and pick them as its instructor.", weekLoad: (h: number, m: number) => `${h} hours a week · ${m} sessions`, edit: "Edit",
    confirmRemoveStaff: "Remove from the team? Their groups stay, with no instructor.", yesRemove: "Yes, remove", orphanGroups: (n: number) => n === 1 ? "1 group with no instructor" : `${n} groups with no instructor`,
    toGroups: "Groups", toCourses: "A whole class (all its groups)", toStaff: "All of an instructor's students", msgOf: (x: string) => x,
    varsOwn: "Each participant gets their own group's details: {group}, and the {date} and {time} of their next session.",
    today: "Today", groups: "Groups", payments: "Payments", messages: "Messages", reminders: "Reminders", settings: "Settings", signOut: "Sign out", loading: "Loading...",
    sessionsOn: "Sessions on", noSessions: "No sessions on this day.", noGroups: "No groups yet. Make a group with its days and time, add participants, and each gets a wallet card.",
    takeAttendance: "Attendance", marked: (c: number, p: number) => `${c} of ${p} present`, notMarked: "Not taken yet", canceled: "Canceled",
    newGroup: "New group", colGroup: "Group", colSchedule: "Days and time", colTeacher: "Teacher", colPeople: "Participants", colNext: "Next session", colProgress: "Sessions",
    held: (h: number, l: number | null) => l === null ? `${h} held` : `${h} held · ${l} left`, open: "Open",
    group: "Group", name: "Group name", teacher: "Teacher", place: "Place", days: "Regular days", time: "Start time", minutes: "Length (minutes)", start: "Start date", end: "End date (optional)",
    total: "Number of sessions (optional)", price: "Price (as shown on the card)", daysHint: "No regular days: add sessions by hand.",
    participants: "Participants", participant: "Participant's name", contact: "Contact (parent)", phone: "Phone", email: "Email", addParticipant: "Add participant",
    remove: "Remove", save: "Save", saving: "Saving...", cancel: "Cancel", close: "Close", saved: "Saved", copied: "Copied", deleteGroup: "Delete group",
    confirmDeleteGroup: "Delete the group? The participants keep their cards, with no group.", yesDelete: "Yes, delete",
    card: "Card", openCard: "Open", link: "Link", whatsapp: "WhatsApp", inWallet: "In wallet", notYet: "Not yet", sendMail: "Email the cards",
    mailOff: "Email isn't connected yet. Send the link on WhatsApp.", mailDone: (n: number, m: number) => `${n} emails sent${m ? ` · ${m} have no email` : ""}`,
    sessions: "Sessions", addSession: "Add session", date: "Date", cancelSession: "Cancel session", restore: "Restore", notify: "Tell the participants", alsoEmail: "Also by email",
    confirmCancel: "Cancel the session?", yesCancel: "Yes, cancel", past: "Held", attendance: "Attendance", attendanceOf: "Attendance", allPresent: "Everyone present", present: "Present", absent: "Absent",
    attended: (p: number, h: number) => `${p}/${h}`,
    nextPay: "Next payment", paidMonth: "Paid, one more month", clear: "Clear", noDue: "Not set", payHint: "The day before the date, the card reminds the parent. After they pay, tap \"Paid\" and the date moves a month.",
    late: "Past due", unassigned: "Participants with no group", unassignedHint: "Cards from before Workshops, or taken out of a group. Pick a group and the card updates.", moveTo: "Move to group",
    msgTitle: "Message to participants", msgIntro: "The message reaches the wallet card as a notification, and by email if ticked.", to: "To", everyone: "Everyone", text: "Message",
    vars: "You can write {name} (first name), {group}, {date}, {time} (the next session), {place}.", reach: (p: number, e: number) => `Reaches ${p} participants (${e} with email)`, nobody: "No participants",
    send: "Send", sending: "Sending...", confirmSend: (p: number) => `Send to ${p} participants?`, yesSend: "Yes, send", sentTo: (n: number) => `Sent to ${n} participants`, history: "Sent messages",
    remTitle: "Reminders before every session", remIntro: "Each reminder goes out for every session at its time, to the whole group: a wallet notification, and email if ticked.",
    kindDays: "Day before / on the day", kindHours: "Hours before", dayBefore: "The day before", dayOf: "On the day", daysBefore: (n: number) => `${n} days before`, at: "at", hoursBefore: "hours before the session",
    active: "On", addReminder: "New reminder", noReminders: "No reminders.",
    bizPhone: "Phone for questions", bizPhoneHint: "On the back of every participant's card.", billing: "Perkly subscription and payment", design: "Card design", designHint: "Perkly designs the card (logo and colors). Want a change? Write to us.",
    errors: {
      name_required: "The group needs a name", bad_time: "Time isn't valid (e.g. 17:00)", start_required: "Start date is missing", bad_end: "End date isn't valid", end_before_start: "The end is before the start",
      bad_minutes: "Length: 10 to 600 minutes", bad_total: "Sessions: 1 to 300", participant_name_required: "Every participant needs a name", bad_email: "Email isn't valid", bad_phone: "Phone isn't valid",
      too_many_participants: `Up to ${PARTICIPANTS_MAX} participants per group`, bad_date: "Date isn't valid", date_past: "That date has passed", text_required: "The text is missing", bad_days: "Number of days isn't valid", bad_at: "Time isn't valid",
      bad_hours: "1 to 48 hours", no_recipients: "No participants", session_canceled: "The session is canceled", rate_limited: "Too many actions, try again in a few minutes", mail_off: "Email isn't connected",
      staff_name_required: "A name is needed", not_found: "Not found", forbidden: "Owner or manager only", generic: "Something went wrong, try again", network: "No connection, try again",
    } as Record<string, string>,
  },
};
type Str = (typeof S)["he"];

function err(s: Str, code: string): string {
  return s.errors[code] ?? S.he.errors[code] ?? S.he.errors.generic;
}

const plusMonth = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  const first = new Date(Date.UTC(y, m, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, last))).toISOString().slice(0, 10);
};

/** An Israeli phone as wa.me wants it (972…), or null. */
function waNumber(phone: string | null): string | null {
  if (!phone) return null;
  const d = phone.replace(/\D/g, "");
  if (d.startsWith("972")) return d;
  if (d.startsWith("0") && d.length >= 9) return "972" + d.slice(1);
  return d.length >= 9 ? d : null;
}

export default function WorkshopsDesk({ business }: { business: string | null }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState("");
  const [tab, setTab] = useState<Tab>("today");
  const [day, setDay] = useState<string>("");
  const [openGroup, setOpenGroup] = useState<string | "new" | null>(null);
  const [openSession, setOpenSession] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  // The message screen opens on this audience when "Message the group" is tapped in the calendar.
  const [msgTo, setMsgTo] = useState<string>("");
  const lang: Lang = data?.business.lang === "ar" ? "ar" : data?.business.lang === "en" ? "en" : "he";
  const s = S[lang];

  const load = useCallback(async (d: string = day) => {
    const params = new URLSearchParams();
    if (business) params.set("business", business);
    if (d) params.set("day", d);
    const r = await fetch(`/api/workshops?${params}`, { credentials: "same-origin" });
    if (r.status === 401) { window.location.href = "/workshops/login"; return; }
    if (!r.ok) { setFailed(((await r.json().catch(() => null)) as { code?: string } | null)?.code ?? "generic"); return; }
    const next: Data = await r.json();
    setData(next);
    if (!d) setDay(next.day);
  }, [business, day]);

  useEffect(() => {
    let stop = false;
    (async () => { if (!stop) await load(); })();
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once; the day picker reloads by itself
  }, [business]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(id);
  }, [notice]);

  const act = useCallback(async (body: Record<string, unknown>) => post("/api/workshops", { business: data?.business.id, ...body }), [data?.business.id]);

  if (failed) return <main className="trv trv-center"><p>{failed === "no_business" ? "אין כאן עסק של Perkly Workshops. אם זו טעות, כתבו לנו." : S.he.errors.generic}</p></main>;
  if (!data) return <main className="trv trv-center" aria-busy="true"><p>{S.he.loading}</p></main>;
  const dir = lang === "en" ? "ltr" : "rtl";
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <div className="trv wsk" dir={dir} lang={lang}>
      <header className="trv-header">
        <div className="trv-header-row">
          {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
          <img className="trv-logo wsk-logo" src="/workshops/logo-960.png" alt="Perkly Workshops" width={110} height={33} />
          {data.businesses.length > 1 ? (
            <select className="trv-agency" value={data.business.id} onChange={(e) => { window.location.href = `/workshops?business=${encodeURIComponent(e.target.value)}`; }} aria-label={data.business.name}>
              {data.businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          ) : <strong className="trv-agency-name">{data.business.name}</strong>}
          <span className="trv-me">{data.me.name}</span>
          <button className="trv-link" onClick={async () => { await post("/api/auth", { action: "logout" }); window.location.href = "/workshops/login"; }}>{s.signOut}</button>
        </div>
        <nav className="trv-tabs" aria-label={data.business.name}>
          {(["today", "week", "groups", "staff", "payments", "messages", "reminders", "settings"] as const).map((k) => (
            <button key={k} type="button" aria-current={tab === k ? "page" : undefined} className={tab === k ? "is-on" : ""} onClick={() => setTab(k)}>{s[k]}</button>
          ))}
        </nav>
      </header>
      {notice && <p className="trv-toast" role="status">{notice}</p>}
      <main id="main" className="trv-main">
        {tab === "today" && (
          <section aria-labelledby="wsk-today-title">
            <div className="trv-toolbar">
              <h1 id="wsk-today-title">{s.sessionsOn} {dayDate(day || data.today, lang, data.today)}</h1>
              <input type="date" className="wsk-day" value={day} onChange={(e) => { setDay(e.target.value); load(e.target.value || data.today); }} aria-label={s.date} />
              {day !== data.today && <button type="button" className="trv-btn-soft" onClick={() => { setDay(data.today); load(data.today); }}>{s.today}</button>}
            </div>
            {!data.groups.length ? <p className="trv-empty">{s.noGroups}</p> : !data.sessions.length ? <p className="trv-empty">{s.noSessions}</p> : (
              <ul className="wsk-sessions">
                {data.sessions.map((x) => (
                  <li key={x.id} className={x.canceled ? "is-off" : ""}>
                    <span className="wsk-time trv-num">{x.time}</span>
                    <span className="wsk-what"><b>{x.group}</b><small className="trv-sub">{x.canceled ? s.canceled : x.marked ? s.marked(x.came, x.people) : s.notMarked}{x.note ? ` · ${x.note}` : ""}</small></span>
                    {!x.canceled && <button type="button" className="trv-btn" onClick={() => setOpenSession(x.id)}>{s.takeAttendance}</button>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {tab === "groups" && (
          <section aria-labelledby="wsk-groups-title">
            <div className="trv-toolbar">
              <h1 id="wsk-groups-title">{s.groups}</h1>
              <button className="trv-btn" type="button" onClick={() => setOpenGroup("new")}>+ {s.newGroup}</button>
            </div>
            {!data.groups.length ? <p className="trv-empty">{s.noGroups}</p> : (
              <div className="trv-table-wrap">
                <table className="trv-table">
                  <thead><tr><th>{s.colGroup}</th><th>{s.colCourse}</th><th>{s.colSchedule}</th><th>{s.colTeacher}</th><th>{s.colPeople}</th><th>{s.colNext}</th><th>{s.colProgress}</th><th><span className="trv-sr">{s.open}</span></th></tr></thead>
                  <tbody>
                    {sortedGroups(data.groups).map((g) => (
                      <tr key={g.id}>
                        <td><b>{g.name}</b>{g.place && <small className="trv-sub">{g.place}</small>}</td>
                        <td>{g.course ?? "—"}</td>
                        <td>{scheduleLine(g, lang)}</td>
                        <td><StaffTag data={data} g={g} /></td>
                        <td className="trv-num">{g.count}</td>
                        <td>{g.next ? `${dayDate(g.next.date, lang, data.today)} · ${g.next.time}` : "—"}</td>
                        <td>{s.held(g.held, g.left)}</td>
                        <td className="trv-row-acts"><button className="trv-btn-soft" type="button" onClick={() => setOpenGroup(g.id)}>{s.open}</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {data.unassigned.length > 0 && <Unassigned s={s} data={data} act={act} notify={setNotice} reload={() => load()} />}
          </section>
        )}
        {tab === "week" && (
          <Week s={s} lang={lang} data={data} onAttendance={(id) => setOpenSession(id)} onGroup={(id) => setOpenGroup(id)}
            onMessage={(grp) => { setMsgTo(`g:${grp}`); setTab("messages"); }} />
        )}
        {tab === "staff" && <Team s={s} lang={lang} data={data} act={act} notify={setNotice} reload={() => load()} onGroup={(id) => setOpenGroup(id)} />}
        {tab === "payments" && <Payments s={s} data={data} act={act} notify={setNotice} />}
        {tab === "messages" && <Messages key={msgTo} s={s} data={data} act={act} initial={msgTo} onSent={(m) => { setNotice(m); load(); }} />}
        {tab === "reminders" && <Reminders s={s} data={data} act={act} reload={() => load()} notify={setNotice} />}
        {tab === "settings" && <Settings s={s} data={data} act={act} notify={setNotice} reload={() => load()} />}
      </main>
      {openGroup && (
        <GroupPanel s={s} lang={lang} id={openGroup === "new" ? null : openGroup} data={data} origin={origin} act={act}
          onClose={() => setOpenGroup(null)} onSaved={(m, id) => { setNotice(m); load(); if (id) setOpenGroup(id); }} onAttendance={(id) => setOpenSession(id)} />
      )}
      {openSession && <AttendancePanel s={s} lang={lang} id={openSession} business={data.business.id} today={data.today} act={act} onClose={() => setOpenSession(null)} onSaved={(m) => { setNotice(m); load(); }} />}
    </div>
  );
}

/** Groups ordered by class, then by name: the groups of one class sit together. */
function sortedGroups<T extends Pick<Group, "name" | "course">>(groups: T[]): T[] {
  return [...groups].sort((a, b) => (a.course ?? "\uffff").localeCompare(b.course ?? "\uffff", "he") || a.name.localeCompare(b.name, "he"));
}

/** A group's instructor: the team member (with their color), or the name typed in groups made before the team. */
function StaffTag({ data, g }: { data: Data; g: Pick<Group, "staff" | "teacher"> }) {
  const t = g.staff ? data.staff.find((x) => x.id === g.staff) : undefined;
  if (t) return <span className="wsk-staff"><i style={{ background: t.color }} aria-hidden="true" />{t.name}</span>;
  return <>{g.teacher ?? "—"}</>;
}

/** "14.12": a short date in the calendar's headers. */
function shortDate(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${d}.${m}`;
}

/**
 * The weekly calendar for the manager: the seven days side by side, every session in its instructor's color with its
 * group, class and participants. Filters by instructor or class; a session opens to show who is in it, with
 * attendance and a message to just that group.
 */
function Week({ s, lang, data, onAttendance, onGroup, onMessage }: {
  s: Str; lang: Lang; data: Data; onAttendance: (session: string) => void; onGroup: (group: string) => void; onMessage: (group: string) => void;
}) {
  const [start, setStart] = useState(() => weekStart(data.today));
  const [wk, setWk] = useState<WeekData | null>(null);
  const [who, setWho] = useState("");
  const [course, setCourse] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const w = wsWords(lang);
  const courses = [...new Set(data.groups.map((g) => g.course).filter((c): c is string => !!c))].sort();

  useEffect(() => {
    let stop = false;
    (async () => {
      const r = await fetch(`/api/workshops?${new URLSearchParams({ business: data.business.id, week: start })}`, { credentials: "same-origin" });
      if (!stop && r.ok) setWk(await r.json());
    })();
    return () => { stop = true; };
  }, [start, data.business.id]);

  const staffOf = (id: string | null) => (id ? data.staff.find((t) => t.id === id) : undefined);
  const shown = (wk?.sessions ?? []).filter((x) => (!who || (who === "none" ? !x.staff : x.staff === who)) && (!course || x.course === course));
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => plusDays(start, i));

  return (
    <section aria-labelledby="wsk-week-title">
      <div className="trv-toolbar wsk-week-bar">
        <h1 id="wsk-week-title">{s.weekOf(shortDate(start), shortDate(plusDays(start, 6)))}</h1>
        <div className="wsk-week-nav">
          <button type="button" className="trv-btn-soft" onClick={() => setStart(plusDays(start, -7))} aria-label={s.prevWeek}>{lang === "en" ? "‹" : "›"}</button>
          {start !== weekStart(data.today) && <button type="button" className="trv-btn-soft" onClick={() => setStart(weekStart(data.today))}>{s.thisWeek}</button>}
          <button type="button" className="trv-btn-soft" onClick={() => setStart(plusDays(start, 7))} aria-label={s.nextWeek}>{lang === "en" ? "›" : "‹"}</button>
        </div>
        {data.staff.length > 0 && (
          <select value={who} onChange={(e) => setWho(e.target.value)} aria-label={s.instructor}>
            <option value="">{s.allStaff}</option>
            {data.staff.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            <option value="none">{s.noInstructor}</option>
          </select>
        )}
        {courses.length > 0 && (
          <select value={course} onChange={(e) => setCourse(e.target.value)} aria-label={s.course}>
            <option value="">{s.allCourses}</option>
            {courses.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
      </div>
      {data.staff.length > 0 && (
        <ul className="wsk-legend" aria-label={s.staff}>
          {data.staff.map((t) => <li key={t.id}><i style={{ background: t.color }} aria-hidden="true" />{t.name}</li>)}
        </ul>
      )}
      {!wk ? <p className="trv-empty" aria-busy="true">{s.loading}</p> : !shown.length ? <p className="trv-empty">{s.noWeekSessions}</p> : null}
      {wk && (
        <div className="wsk-week" role="list">
          {days.map((d) => {
            const list = shown.filter((x) => x.date === d);
            return (
              <div key={d} role="listitem" className={"wsk-wday" + (d === data.today ? " is-today" : "") + (list.length ? "" : " is-empty")}>
                <h2 className="wsk-wday-head"><span>{w.days[weekdayOf(d)]}</span><small className="trv-num">{shortDate(d)}</small></h2>
                <ul className="wsk-wday-list">
                  {list.map((x) => {
                    const t = staffOf(x.staff);
                    const isOpen = open === x.id;
                    const names = wk.people[x.grp] ?? [];
                    return (
                      <li key={x.id} className={"wsk-block" + (x.canceled ? " is-off" : "")} style={{ ["--c" as string]: t?.color ?? "#94A3B8" }}>
                        <button type="button" className="wsk-block-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : x.id)}>
                          <span className="wsk-block-time trv-num">{x.time}–{endTime(x.time, x.minutes)}</span>
                          <b>{x.group}</b>
                          {x.course && x.course !== x.group && <small>{x.course}</small>}
                          <small>{t?.name ?? x.teacher ?? s.noInstructor}</small>
                          <small>{x.canceled ? s.canceled : s.people(x.people)}{x.marked ? ` · ${s.marked(x.came, x.people)}` : ""}</small>
                        </button>
                        {isOpen && (
                          <div className="wsk-block-body">
                            {names.length ? <ol className="wsk-names">{names.map((p) => <li key={p.id}>{p.name}</li>)}</ol> : <p className="trv-hint">{s.nobodyYet}</p>}
                            <div className="wsk-block-acts">
                              {!x.canceled && <button type="button" className="trv-btn" onClick={() => onAttendance(x.id)}>{s.takeAttendance}</button>}
                              {names.length > 0 && <button type="button" className="trv-btn-soft" onClick={() => onMessage(x.grp)}>{s.messageGroup}</button>}
                              <button type="button" className="trv-btn-soft" onClick={() => onGroup(x.grp)}>{s.open}</button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Weekday of a date, Sunday = 0. */
function weekdayOf(date: string): number {
  return new Date(date + "T12:00:00Z").getUTCDay();
}

const EMPTY_STAFF = { name: "", role: "", phone: "", color: "" };

/** The team: instructors and coaches, each with their groups, their regular hours, and their color in the calendar. */
function Team({ s, lang, data, act, notify, reload, onGroup }: {
  s: Str; lang: Lang; data: Data; act: Act; notify: (m: string) => void; reload: () => void; onGroup: (group: string) => void;
}) {
  const [edit, setEdit] = useState<string | "new" | null>(null);
  const [f, setF] = useState(EMPTY_STAFF);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const manager = data.role === "owner" || data.role === "manager";
  const orphans = data.groups.filter((g) => !g.staff);

  function start(t: Staff | null) {
    setEdit(t ? t.id : "new");
    setF(t ? { name: t.name, role: t.role ?? "", phone: t.phone ?? "", color: t.color } : EMPTY_STAFF);
    setError("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const r = await act({ action: "save_staff", id: edit === "new" ? undefined : edit, staff: { ...f, color: f.color || undefined } });
    setBusy(false);
    if (!r.ok) { setError(err(s, r.code)); return; }
    setEdit(null);
    notify(s.saved);
    reload();
  }

  async function remove(id: string) {
    setBusy(true);
    const r = await act({ action: "remove_staff", id });
    setBusy(false);
    setConfirm(null);
    if (!r.ok) { notify(err(s, r.code)); return; }
    notify(s.saved);
    reload();
  }

  return (
    <section aria-labelledby="wsk-team-title">
      <div className="trv-toolbar">
        <h1 id="wsk-team-title">{s.teamTitle}</h1>
        {manager && <button className="trv-btn" type="button" onClick={() => start(null)}>+ {s.newStaff}</button>}
      </div>
      <p className="trv-hint">{s.teamIntro}</p>
      {edit && (
        <form className="trv-card wsk-staff-form" onSubmit={save}>
          <div className="trv-grid trv-grid-4">
            <label>{s.staffName}<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={60} autoFocus /></label>
            <label>{s.role}<input value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} maxLength={30} /></label>
            <label>{s.phone}<input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" dir="ltr" maxLength={20} /></label>
            {edit !== "new" && <label>{s.color}<input type="color" value={f.color || "#7C5CFF"} onChange={(e) => setF({ ...f, color: e.target.value })} /></label>}
          </div>
          {error && <p className="trv-error" role="alert">{error}</p>}
          <div className="wsk-block-acts">
            <button className="trv-btn" disabled={busy}>{busy ? s.saving : s.save}</button>
            <button type="button" className="trv-btn-soft" onClick={() => setEdit(null)}>{s.cancel}</button>
          </div>
        </form>
      )}
      {!data.staff.length ? <p className="trv-empty">{s.noStaff}</p> : (
        <ul className="wsk-team">
          {data.staff.map((t) => {
            const mine = sortedGroups(data.groups.filter((g) => g.staff === t.id));
            const load = staffWeek(mine);
            const wa = waNumber(t.phone);
            return (
              <li key={t.id} className="trv-card wsk-member" style={{ ["--c" as string]: t.color }}>
                <div className="wsk-member-head">
                  <i className="wsk-swatch" aria-hidden="true" />
                  <span><b>{t.name}</b>{t.role && <small className="trv-sub">{t.role}</small>}</span>
                  {t.phone && (wa ? <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" dir="ltr">{t.phone}</a> : <span dir="ltr">{t.phone}</span>)}
                  {manager && (
                    <span className="wsk-member-acts">
                      <button type="button" className="trv-btn-soft" onClick={() => start(t)}>{s.edit}</button>
                      {confirm === t.id ? (
                        <span className="trv-confirm">{s.confirmRemoveStaff}
                          <button type="button" className="trv-btn" onClick={() => remove(t.id)} disabled={busy}>{s.yesRemove}</button>
                          <button type="button" className="trv-btn-soft" onClick={() => setConfirm(null)}>{s.cancel}</button>
                        </span>
                      ) : <button type="button" className="trv-btn-soft" onClick={() => setConfirm(t.id)}>{s.remove}</button>}
                    </span>
                  )}
                </div>
                {!mine.length ? <p className="trv-hint">{s.noGroupsYet}</p> : (
                  <>
                    <p className="wsk-load">{s.weekLoad(load.hours, load.meetings)}</p>
                    <ul className="wsk-member-groups">
                      {mine.map((g) => (
                        <li key={g.id}>
                          <button type="button" className="trv-link" onClick={() => onGroup(g.id)}>
                            <b>{g.course && g.course !== g.name ? `${g.course} · ${g.name}` : g.name}</b>
                          </button>
                          <span>{scheduleLine(g, lang)}–{endTime(g.time, g.minutes)}</span>
                          <span>{s.people(g.count)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {data.staff.length > 0 && orphans.length > 0 && (
        <p className="trv-hint wsk-orphans">{s.orphanGroups(orphans.length)}: {orphans.map((g) => g.name).join(", ")}</p>
      )}
    </section>
  );
}

function Unassigned({ s, data, act, notify, reload }: { s: Str; data: Data; act: Act; notify: (m: string) => void; reload: () => void }) {
  return (
    <div className="trv-card wsk-unassigned">
      <h2>{s.unassigned} ({data.unassigned.length})</h2>
      <p className="trv-hint">{s.unassignedHint}</p>
      <ul className="wsk-list">
        {data.unassigned.map((p) => (
          <li key={p.id}>
            <b>{p.name}</b>
            <select defaultValue="" aria-label={`${s.moveTo}: ${p.name}`} onChange={async (e) => {
              if (!e.target.value) return;
              const r = await act({ action: "move", id: p.id, group: e.target.value });
              if (r.ok) { notify(s.saved); reload(); } else notify(err(s, r.code));
            }}>
              <option value="">{s.moveTo}…</option>
              {data.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </li>
        ))}
      </ul>
    </div>
  );
}

type PForm = { id?: string; name: string; contact: string; phone: string; email: string; key?: string | null; inWallet?: boolean };
const EMPTY_GROUP = { name: "", course: "", staff: "", teacher: "", place: "", days: [] as number[], time: "17:00", minutes: "60", start_date: "", end_date: "", sessions_total: "", price: "" };
type GForm = typeof EMPTY_GROUP;

function GroupPanel({ s, lang, id, data, origin, act, onClose, onSaved, onAttendance }: {
  s: Str; lang: Lang; id: string | null; data: Data; origin: string; act: Act;
  onClose: () => void; onSaved: (m: string, id?: string) => void; onAttendance: (session: string) => void;
}) {
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [f, setF] = useState<GForm>({ ...EMPTY_GROUP, start_date: data.today });
  const [people, setPeople] = useState<PForm[]>([{ name: "", contact: "", phone: "", email: "" }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const [extra, setExtra] = useState({ date: "", time: "" });
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [notifyCancel, setNotifyCancel] = useState(true);

  const fetchDetail = useCallback(async () => {
    if (!id) return;
    const r = await fetch(`/api/workshops?${new URLSearchParams({ business: data.business.id, group: id })}`, { credentials: "same-origin" });
    if (!r.ok) return;
    const d: GroupDetail = await r.json();
    setDetail(d);
    const g = d.group;
    setF({ name: g.name, course: g.course ?? "", staff: g.staff ?? "", teacher: g.teacher ?? "", place: g.place ?? "", days: cleanDays(g.days), time: g.time, minutes: String(g.minutes), start_date: g.start_date, end_date: g.end_date ?? "", sessions_total: g.sessions_total ? String(g.sessions_total) : "", price: g.price ?? "" });
    setPeople(d.participants.map((p) => ({ id: p.id, name: p.name, contact: p.contact ?? "", phone: p.ws_phone ?? "", email: p.email ?? "", key: p.ws_key, inWallet: !!(p.apple || p.google_wallet) })));
  }, [id, data.business.id]);

  useEffect(() => {
    let stop = false;
    (async () => { if (!stop) await fetchDetail(); })();
    return () => { stop = true; };
  }, [fetchDetail]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = (k: Exclude<keyof GForm, "days">) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const courses = [...new Set(data.groups.map((g) => g.course).filter((c): c is string => !!c))].sort();
  const setP = (i: number, k: keyof PForm) => (e: React.ChangeEvent<HTMLInputElement>) => setPeople(people.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const r = await act({ action: "save_group", id: id ?? undefined, group: f, participants: people.map((p) => ({ id: p.id, name: p.name, contact: p.contact, phone: p.phone, email: p.email })) });
    setBusy(false);
    if (!r.ok) { setError(err(s, r.code)); return; }
    onSaved(s.saved, r.data.id);
    if (id) await fetchDetail();
  }

  async function sendLinks() {
    if (!id) return;
    setBusy(true);
    const r = await act({ action: "send_links", group: id });
    setBusy(false);
    setInfo(r.ok ? s.mailDone(r.data.sent, r.data.noEmail) : err(s, r.code));
  }

  async function addExtra() {
    if (!id || !extra.date) return;
    const r = await act({ action: "add_session", group: id, date: extra.date, time: extra.time || f.time });
    if (!r.ok) { setError(err(s, r.code)); return; }
    setExtra({ date: "", time: "" });
    await fetchDetail();
    onSaved(s.saved);
  }

  async function cancelOne(sessionId: string) {
    const r = await act({ action: "cancel_session", id: sessionId, notify: notifyCancel });
    setCancelling(null);
    if (!r.ok) { setError(err(s, r.code)); return; }
    await fetchDetail();
    onSaved(s.saved);
  }

  const nowIso = detail?.now ?? new Date().toISOString();
  const cardLink = (key: string | null | undefined) => (key ? `${origin}/c/${key}` : "");

  return (
    <div className="trv-panel-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="trv-panel" role="dialog" aria-modal="true" aria-labelledby="wsk-group-title" onSubmit={save}>
        <div className="trv-panel-head">
          <h2 id="wsk-group-title">{id ? `${s.group}: ${detail?.group.name ?? ""}` : s.newGroup}</h2>
          <button type="button" className="trv-x" onClick={onClose} aria-label={s.close}>×</button>
        </div>
        <div className="trv-grid">
          <label className="trv-span2">{s.name}<input value={f.name} onChange={set("name")} required maxLength={60} /></label>
          <label>{s.course}
            <input value={f.course} onChange={set("course")} maxLength={60} list="wsk-courses" />
            <datalist id="wsk-courses">{courses.map((c) => <option key={c} value={c} />)}</datalist>
          </label>
          {data.staff.length > 0 ? (
            <label>{s.instructor}
              <select value={f.staff} onChange={set("staff")}>
                <option value="">{s.noInstructor}</option>
                {data.staff.map((t) => <option key={t.id} value={t.id}>{t.name}{t.role ? ` (${t.role})` : ""}</option>)}
              </select>
            </label>
          ) : (
            <label>{s.teacher}<input value={f.teacher} onChange={set("teacher")} maxLength={60} /><small className="trv-hint">{s.addTeamFirst}</small></label>
          )}
          <small className="trv-hint trv-span2">{s.courseHint}</small>
          <label className="trv-span2">{s.place}<input value={f.place} onChange={set("place")} maxLength={80} /></label>
          <label>{s.price}<input value={f.price} onChange={set("price")} maxLength={60} /></label>
        </div>
        <fieldset className="trv-fs">
          <legend>{s.days}</legend>
          <div className="wsk-days" role="group" aria-label={s.days}>
            {[0, 1, 2, 3, 4, 5, 6].map((d) => {
              const on = f.days.includes(d);
              return (
                <button key={d} type="button" aria-pressed={on} className={on ? "is-on" : ""} onClick={() => setF({ ...f, days: on ? f.days.filter((x) => x !== d) : [...f.days, d].sort() })}>
                  {wsWords(lang).days[d]}
                </button>
              );
            })}
          </div>
          <div className="trv-grid trv-grid-4">
            <label>{s.time}<input type="time" value={f.time} onChange={set("time")} required /></label>
            <label>{s.minutes}<input type="number" min={10} max={600} value={f.minutes} onChange={set("minutes")} /></label>
            <label>{s.start}<input type="date" value={f.start_date} onChange={set("start_date")} required /></label>
            <label>{s.end}<input type="date" value={f.end_date} onChange={set("end_date")} /></label>
          </div>
          <div className="trv-grid">
            <label>{s.total}<input type="number" min={1} max={300} value={f.sessions_total} onChange={set("sessions_total")} /></label>
          </div>
          {!f.days.length && <small className="trv-hint">{s.daysHint}</small>}
        </fieldset>
        <fieldset className="trv-fs">
          <legend>{s.participants} ({people.filter((p) => p.name.trim()).length})</legend>
          <ul className="trv-people wsk-people">
            {people.map((p, i) => (
              <li key={p.id ?? `new-${i}`}>
                <label>{s.participant}<input value={p.name} onChange={setP(i, "name")} maxLength={60} /></label>
                <label>{s.contact}<input value={p.contact} onChange={setP(i, "contact")} maxLength={60} /></label>
                <label>{s.phone}<input value={p.phone} onChange={setP(i, "phone")} dir="ltr" inputMode="tel" maxLength={16} /></label>
                <label>{s.email}<input type="email" value={p.email} onChange={setP(i, "email")} dir="ltr" maxLength={200} /></label>
                <div className="trv-person-acts">
                  {p.key && <a className="trv-link" href={cardLink(p.key)} target="_blank" rel="noreferrer">{s.card}</a>}
                  {p.key && <button type="button" className="trv-link" onClick={async () => setInfo((await copyText(cardLink(p.key))) ? s.copied : "")}>{s.link}</button>}
                  {p.key && waNumber(p.phone) && (
                    <a className="trv-link" target="_blank" rel="noreferrer"
                      href={`https://wa.me/${waNumber(p.phone)}?text=${encodeURIComponent(`${data.business.name}: ${p.name.split(" ")[0]} · ${f.name}\n${cardLink(p.key)}`)}`}>{s.whatsapp}</a>
                  )}
                  {p.id && <span className={"wsk-dot" + (p.inWallet ? " is-on" : "")} title={p.inWallet ? s.inWallet : s.notYet}>{p.inWallet ? s.inWallet : s.notYet}</span>}
                  <button type="button" className="trv-link trv-danger" onClick={() => setPeople(people.filter((_, j) => j !== i))}>{s.remove}</button>
                </div>
              </li>
            ))}
          </ul>
          {people.length < PARTICIPANTS_MAX && <button type="button" className="trv-btn-soft" onClick={() => setPeople([...people, { name: "", contact: "", phone: "", email: "" }])}>+ {s.addParticipant}</button>}
        </fieldset>
        {id && (
          <div className="trv-send">
            <button type="button" className="trv-btn-soft" disabled={busy || !data.mail} onClick={sendLinks}>{s.sendMail}</button>
            {!data.mail && <small className="trv-hint">{s.mailOff}</small>}
          </div>
        )}
        {id && detail && (
          <fieldset className="trv-fs">
            <legend>{s.sessions}</legend>
            <ul className="wsk-list wsk-session-list">
              {detail.sessions.map((x) => {
                const past = x.starts_at <= nowIso;
                return (
                  <li key={x.id} className={x.canceled ? "is-off" : ""}>
                    <span className="trv-num">{dayDate(x.date, lang, detail.today)} · {x.time}</span>
                    <small className="trv-sub">{x.canceled ? s.canceled : x.marked ? s.marked(x.came, people.length) : past ? s.notMarked : ""}</small>
                    <span className="wsk-acts">
                      {!x.canceled && x.date <= detail.today && <button type="button" className="trv-link" onClick={() => onAttendance(x.id)}>{s.attendance}</button>}
                      {!x.canceled && !past && cancelling !== x.id && <button type="button" className="trv-link trv-danger" onClick={() => setCancelling(x.id)}>{s.cancelSession}</button>}
                      {x.canceled && !past && <button type="button" className="trv-link" onClick={async () => { await act({ action: "restore_session", id: x.id }); await fetchDetail(); }}>{s.restore}</button>}
                    </span>
                    {cancelling === x.id && (
                      <span className="trv-confirm wsk-confirm">{s.confirmCancel}
                        <label className="trv-check"><input type="checkbox" checked={notifyCancel} onChange={(e) => setNotifyCancel(e.target.checked)} />{s.notify}</label>
                        <button type="button" className="trv-btn trv-btn-danger" onClick={() => cancelOne(x.id)}>{s.yesCancel}</button>
                        <button type="button" className="trv-btn-soft" onClick={() => setCancelling(null)}>{s.cancel}</button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="wsk-extra">
              <label>{s.date}<input type="date" value={extra.date} onChange={(e) => setExtra({ ...extra, date: e.target.value })} /></label>
              <label>{s.time}<input type="time" value={extra.time || f.time} onChange={(e) => setExtra({ ...extra, time: e.target.value })} /></label>
              <button type="button" className="trv-btn-soft" disabled={!extra.date} onClick={addExtra}>+ {s.addSession}</button>
            </div>
          </fieldset>
        )}
        {info && <p className="trv-info" role="status">{info}</p>}
        {error && <p className="trv-error" role="alert">{error}</p>}
        <div className="trv-panel-foot">
          <button className="trv-btn" disabled={busy}>{busy ? s.saving : s.save}</button>
          <button type="button" className="trv-btn-soft" onClick={onClose}>{s.close}</button>
          {id && !confirmDel && <button type="button" className="trv-link trv-danger trv-push" onClick={() => setConfirmDel(true)}>{s.deleteGroup}</button>}
          {id && confirmDel && (
            <span className="trv-push trv-confirm">{s.confirmDeleteGroup}
              <button type="button" className="trv-btn trv-btn-danger" onClick={async () => { const r = await act({ action: "remove_group", id }); if (r.ok) { onSaved(s.saved); onClose(); } else setError(err(s, r.code)); }}>{s.yesDelete}</button>
            </span>
          )}
        </div>
      </form>
    </div>
  );
}

function AttendancePanel({ s, lang, id, business, today, act, onClose, onSaved }: {
  s: Str; lang: Lang; id: string; business: string; today: string; act: Act; onClose: () => void; onSaved: (m: string) => void;
}) {
  type Sheet = { session: Session; group: { id: string; name: string } | null; people: { id: string; name: string; present: number | null }[] };
  const [d, setD] = useState<Sheet | null>(null);
  const [marks, setMarks] = useState<Record<string, boolean | null>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let stop = false;
    (async () => {
      const r = await fetch(`/api/workshops?${new URLSearchParams({ business, session: id })}`, { credentials: "same-origin" });
      if (!r.ok || stop) return;
      const next = (await r.json()) as Sheet;
      setD(next);
      setMarks(Object.fromEntries(next.people.map((p) => [p.id, p.present === null ? null : !!p.present])));
    })();
    return () => { stop = true; };
  }, [id, business]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save() {
    setBusy(true);
    setError("");
    const r = await act({ action: "attendance", session: id, marks: Object.entries(marks).map(([pid, present]) => ({ id: pid, present })) });
    setBusy(false);
    if (!r.ok) { setError(err(s, r.code)); return; }
    onSaved(s.saved);
    onClose();
  }

  const came = Object.values(marks).filter((v) => v === true).length;
  return (
    <div className="trv-panel-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="trv-panel" role="dialog" aria-modal="true" aria-labelledby="wsk-att-title">
        <div className="trv-panel-head">
          <h2 id="wsk-att-title">{s.attendanceOf}: {d?.group?.name ?? ""}{d ? ` · ${dayDate(d.session.date, lang, today)} ${d.session.time}` : ""}</h2>
          <button type="button" className="trv-x" onClick={onClose} aria-label={s.close}>×</button>
        </div>
        {!d ? <p>{s.loading}</p> : (
          <>
            <div className="trv-toolbar">
              <p className="trv-reach">{s.marked(came, d.people.length)}</p>
              <button type="button" className="trv-btn-soft" onClick={() => setMarks(Object.fromEntries(d.people.map((p) => [p.id, true])))}>{s.allPresent}</button>
            </div>
            <ul className="wsk-attend">
              {d.people.map((p) => (
                <li key={p.id}>
                  <b>{p.name}</b>
                  <span className="trv-seg" role="group" aria-label={p.name}>
                    <button type="button" aria-pressed={marks[p.id] === true} className={marks[p.id] === true ? "is-on" : ""} onClick={() => setMarks({ ...marks, [p.id]: true })}>{s.present}</button>
                    <button type="button" aria-pressed={marks[p.id] === false} className={marks[p.id] === false ? "is-on wsk-absent" : ""} onClick={() => setMarks({ ...marks, [p.id]: false })}>{s.absent}</button>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        {error && <p className="trv-error" role="alert">{error}</p>}
        <div className="trv-panel-foot">
          <button type="button" className="trv-btn" disabled={busy || !d} onClick={save}>{busy ? s.saving : s.save}</button>
          <button type="button" className="trv-btn-soft" onClick={onClose}>{s.cancel}</button>
        </div>
      </div>
    </div>
  );
}

function Payments({ s, data, act, notify }: { s: Str; data: Data; act: Act; notify: (m: string) => void }) {
  const [group, setGroup] = useState<string>(data.groups[0]?.id ?? "");
  const [people, setPeople] = useState<Person[] | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let stop = false;
    (async () => {
      if (!group) { setPeople(data.unassigned); return; }
      const r = await fetch(`/api/workshops?${new URLSearchParams({ business: data.business.id, group })}`, { credentials: "same-origin" });
      if (!r.ok || stop) return;
      setPeople(((await r.json()) as GroupDetail).participants);
    })();
    return () => { stop = true; };
  }, [group, data.business.id, data.unassigned, tick]);

  async function setDue(customer: string, date: string | null) {
    const r = await act({ action: "set_due", customer, date });
    if (!r.ok) { notify(err(s, r.code)); return; }
    notify(s.saved);
    setTick((t) => t + 1);
  }

  return (
    <section aria-labelledby="wsk-pay-title">
      <div className="trv-toolbar">
        <h1 id="wsk-pay-title">{s.payments}</h1>
        <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label={s.group} className="wsk-select">
          {data.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          {data.unassigned.length > 0 && <option value="">{s.unassigned}</option>}
        </select>
      </div>
      <p className="trv-hint">{s.payHint}</p>
      {!people ? <p>{s.loading}</p> : !people.length ? <p className="trv-empty">{s.nobody}</p> : (
        <div className="trv-table-wrap">
          <table className="trv-table">
            <thead><tr><th>{s.participant}</th><th>{s.contact}</th><th>{s.attendance}</th><th>{s.nextPay}</th><th><span className="trv-sr">{s.save}</span></th></tr></thead>
            <tbody>
              {people.map((p) => {
                const late = !!p.due_date && p.due_date < data.today;
                return (
                  <tr key={p.id}>
                    <td><b>{p.name}</b></td>
                    <td>{p.contact ?? "—"}{p.ws_phone && <small className="trv-sub trv-num">{p.ws_phone}</small>}</td>
                    <td className="trv-num">{p.held ? s.attended(p.present, p.held) : "—"}</td>
                    <td>
                      <input type="date" className="wsk-date" value={p.due_date ?? ""} min={data.today} aria-label={`${s.nextPay}: ${p.name}`}
                        onChange={(e) => e.target.value && setDue(p.id, e.target.value)} />
                      {late && <small className="trv-sub trv-danger">{s.late}</small>}
                      {!p.due_date && <small className="trv-sub">{s.noDue}</small>}
                    </td>
                    <td className="trv-row-acts">
                      <button type="button" className="trv-btn-soft" onClick={() => setDue(p.id, plusMonth(p.due_date && p.due_date >= data.today ? p.due_date : data.today))}>{s.paidMonth}</button>
                      {p.due_date && <button type="button" className="trv-link" onClick={() => setDue(p.id, null)}>{s.clear}</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** A message's audience as one select value: "all", "g:<group>", "c:<class>" or "s:<instructor>". */
function audienceBody(v: string): Record<string, unknown> {
  if (v.startsWith("g:")) return { to: "group", id: v.slice(2) };
  if (v.startsWith("c:")) return { to: "course", name: v.slice(2) };
  if (v.startsWith("s:")) return { to: "staff", id: v.slice(2) };
  return { to: "all" };
}

function Messages({ s, data, act, initial, onSent }: { s: Str; data: Data; act: Act; initial?: string; onSent: (m: string) => void }) {
  const courses = [...new Set(data.groups.map((g) => g.course).filter((c): c is string => !!c))].sort();
  const [group, setGroup] = useState<string>(initial || (data.groups[0] ? `g:${data.groups[0].id}` : "all"));
  const [text, setText] = useState("");
  const [email, setEmail] = useState(false);
  const [reach, setReach] = useState<{ people: number; emails: number } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let stop = false;
    (async () => {
      const r = await act({ action: "count", ...audienceBody(group) });
      if (!stop && r.ok) setReach(r.data);
    })();
    return () => { stop = true; };
  }, [group, act]);

  async function send() {
    setBusy(true);
    setError("");
    const r = await act({ action: "message", text, ...audienceBody(group), email });
    setBusy(false);
    setConfirm(false);
    if (!r.ok) { setError(err(s, r.code)); return; }
    setText("");
    onSent(s.sentTo(r.data.count));
  }

  return (
    <section className="trv-cols" aria-labelledby="wsk-msg-title">
      <form className="trv-card" onSubmit={(e) => { e.preventDefault(); if (text.trim()) setConfirm(true); }}>
        <h1 id="wsk-msg-title">{s.msgTitle}</h1>
        <p className="trv-hint">{s.msgIntro}</p>
        <label>{s.to}
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            <optgroup label={s.toGroups}>
              {sortedGroups(data.groups).map((g) => <option key={g.id} value={`g:${g.id}`}>{g.course && g.course !== g.name ? `${g.course} · ${g.name}` : g.name} ({scheduleLine(g, data.business.lang)})</option>)}
            </optgroup>
            {courses.length > 0 && (
              <optgroup label={s.toCourses}>
                {courses.map((c) => <option key={c} value={`c:${c}`}>{c}</option>)}
              </optgroup>
            )}
            {data.staff.length > 0 && (
              <optgroup label={s.toStaff}>
                {data.staff.map((t) => <option key={t.id} value={`s:${t.id}`}>{t.name}</option>)}
              </optgroup>
            )}
            <option value="all">{s.everyone}</option>
          </select>
        </label>
        <p className={"trv-reach" + (reach && !reach.people ? " is-none" : "")} aria-live="polite">{reach ? (reach.people ? s.reach(reach.people, reach.emails) : s.nobody) : ""}</p>
        <label>{s.text}<textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={300} rows={4} required /></label>
        <small className="trv-hint">{s.vars} {s.varsOwn}</small>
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
                <small className="trv-hint">{new Date(m.created).toLocaleString(data.business.lang === "en" ? "en-GB" : "he-IL", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jerusalem" })} · {m.grp_name ?? m.course ?? m.staff_name ?? s.everyone} · {s.sentTo(m.recipients)}</small>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function Reminders({ s, data, act, reload, notify }: { s: Str; data: Data; act: Act; reload: () => void; notify: (m: string) => void }) {
  const [adding, setAdding] = useState(false);
  return (
    <section aria-labelledby="wsk-rem-title">
      <div className="trv-toolbar">
        <h1 id="wsk-rem-title">{s.remTitle}</h1>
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
  const [days, setDays] = useState(String(Math.abs(r?.days ?? 1)));
  const [at, setAt] = useState(r?.at ?? "18:00");
  const [hours, setHours] = useState(String(r?.hours ?? 2));
  const [text, setText] = useState(r?.text ?? "");
  const [email, setEmail] = useState(!!r?.email);
  const [active, setActive] = useState(r ? !!r.active : true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const dirty = !r || text !== r.text || email !== !!r.email || active !== !!r.active || kind !== (r.hours != null ? "hours" : "days")
    || (kind === "hours" ? Number(hours) !== r.hours : -Number(days) !== r.days || at !== r.at);

  async function save(over?: { active?: boolean }) {
    setBusy(true);
    setError("");
    const reminder = kind === "hours"
      ? { hours: Number(hours), text, email, active: over?.active ?? active }
      : { days: -Number(days), at, text, email, active: over?.active ?? active };
    const res = await act({ action: "save_reminder", id: r?.id, reminder });
    setBusy(false);
    if (!res.ok) { setError(err(s, res.code)); return; }
    onDone(s.saved);
  }

  return (
    <li className={"trv-rem" + (active ? "" : " is-off")}>
      <div className="trv-rem-when">
        <select value={kind} onChange={(e) => setKind(e.target.value as "days" | "hours")} aria-label={s.kindDays}>
          <option value="days">{s.kindDays}</option><option value="hours">{s.kindHours}</option>
        </select>
        {kind === "days" ? (
          <>
            <select value={days} onChange={(e) => setDays(e.target.value)} aria-label={s.dayBefore}>
              <option value="0">{s.dayOf}</option>
              <option value="1">{s.dayBefore}</option>
              {[2, 3, 7].map((n) => <option key={n} value={String(n)}>{s.daysBefore(n)}</option>)}
            </select>
            <span>{s.at}</span>
            <input type="time" value={at} onChange={(e) => setAt(e.target.value)} aria-label={s.at} />
          </>
        ) : (
          <>
            <input type="number" min={1} max={48} value={hours} onChange={(e) => setHours(e.target.value)} aria-label={s.hoursBefore} className="trv-n" />
            <span>{s.hoursBefore}</span>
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

function Settings({ s, data, act, notify, reload }: { s: Str; data: Data; act: Act; notify: (m: string) => void; reload: () => void }) {
  const [phone, setPhone] = useState(data.business.phone ?? "");
  const canEdit = data.role === "owner" || data.role === "manager";
  return (
    <section className="trv-card trv-narrow" aria-labelledby="wsk-set-title">
      <h1 id="wsk-set-title">{s.settings}</h1>
      <form onSubmit={async (e) => { e.preventDefault(); const r = await act({ action: "settings", phone }); if (r.ok) { notify(s.saved); reload(); } else notify(err(s, r.code)); }}>
        <label>{s.bizPhone}<input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" maxLength={24} disabled={!canEdit} inputMode="tel" /></label>
        <small className="trv-hint">{s.bizPhoneHint}</small>
        {canEdit && <button className="trv-btn">{s.save}</button>}
      </form>
      {data.role === "owner" && <a className="trv-btn-soft" href="/billing">{s.billing}</a>}
      <p className="trv-hint"><b>{s.design}.</b> {s.designHint}</p>
    </section>
  );
}
