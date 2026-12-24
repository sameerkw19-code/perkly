import type { Metadata } from "next";
import LegalPage, { legalLang } from "../legal/legal-page";
import TermsEn from "./terms-en";
import TermsAr from "./terms-ar";
import { visitorRegion } from "../../lib/server/region";
import { OPERATOR, OPERATOR_LINE } from "../legal/operator";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Hebrew in Israel (or Arabic/English when picked, ?lang=), English abroad (visitors outside Israel never see Hebrew).
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const lang = legalLang((await visitorRegion()).israel, (await searchParams).lang);
  const title = lang === "ar" ? "Perkly | شروط الاستخدام" : lang === "en" ? "Perkly | Terms of Use" : "Perkly | תנאי שימוש";
  return { title, alternates: { canonical: "/terms" } };
}

export default async function TermsPage({ searchParams }: Props) {
  const israel = (await visitorRegion()).israel;
  const lang = legalLang(israel, (await searchParams).lang);
  return lang === "ar" ? <TermsAr /> : lang === "en" ? <TermsEn israel={israel} /> : <TermsPageHe />;
}

// Reviewed by a lawyer on 25 October 2026. Pending review: the trial, free-start and design-extras lines in section 5,
// and the one-year commitment plan (its early-cancellation clause: two more months, or to the end of the 12 if fewer remain).
// December 2026 (pending review): the counter kit left the commitment plan and is sold separately, outside Polar.
function TermsPageHe() {
  return (
    <LegalPage path="/terms" title="תנאי שימוש" updated="9 בנובמבר 2026">
      <p>
        התנאים חלים על השימוש באתר perkly.shop ובשירות Perkly, המופעל על ידי {OPERATOR_LINE}. השימוש בשירות מהווה הסכמה
        לתנאים ול<a href="/privacy">מדיניות הפרטיות</a>.
      </p>

      <h2>1. השירות</h2>
      <p>
        Perkly מאפשרת לעסקים להפעיל כרטיס נאמנות דיגיטלי: עיצוב כרטיס, הצטרפות לקוחות באמצעות QR, הוספת חותמות ומימוש
        הטבות, ניהול צוות והוספת הכרטיס לארנק הדיגיטלי. השירות ניתן כפי שהוא (AS IS), וייתכנו בו
        שינויים ותקלות.
      </p>

      <h2>2. חשבון</h2>
      <ul>
        <li>בעל עסק פותח חשבון עם אימייל וסיסמה, ואחראי לשמור על הסיסמה ועל כל פעולה שנעשית בחשבון שלו ובחשבונות העובדים שהזמין.</li>
        <li>בעל העסק צריך להיות בן 18 ומעלה ומורשה לפעול בשם העסק.</li>
        <li>הפרטים שנמסרים בהרשמה צריכים להיות נכונים.</li>
      </ul>

      <h2>3. אחריות בעל העסק</h2>
      <ul>
        <li>לקבוע את תנאי ההטבה ולכבד אותם מול הלקוחות.</li>
        <li>לשמור על המידע של הלקוחות ולהשתמש בו לפי החוק, כולל דיני הגנת הפרטיות ודיני דיוור.</li>
        <li>לא לשלוח ללקוחות הודעות שיווקיות בלי הסכמה מתאימה.</li>
        <li>לתת גישה רק לעובדים מורשים.</li>
      </ul>

      <h2>4. שימוש אסור</h2>
      <p>אין להשתמש בשירות לפעילות בלתי חוקית, להטעיית לקוחות, לניסיון לעקוף את מנגנוני האבטחה, או לגישה למידע של עסק אחר.</p>

      <h2>5. מחיר ותשלום</h2>
      <ul>
        <li>מנוי: 199 ₪ לחודש בלי התחייבות, בלי דמי הקמה.</li>
        <li>מסלול התחייבות לשנה: 99 ₪ לחודש, בחיוב חודשי, בהתחייבות ל־12 חודשים מתחילת החיוב. אחרי 12 החודשים המנוי ממשיך באותו מחיר עד לביטול. המחיר המוזל ניתן בתמורה להתחייבות. בביטול לפני תום 12 החודשים, החיוב החודשי נמשך עוד חודשיים ממועד הביטול, או עד תום 12 החודשים אם נותרו פחות מחודשיים, והמנוי מסתיים בסופם.</li>
        <li>ערכת קופה (2 פוסטרים וסטנד QR): מתנה מ־Perkly לכל עסק בישראל עם מנוי משלם, בכל מסלול, פעם אחת לכל עסק, ונשלחת אחרי החיוב הראשון. הערכה אינה חלק ממה שנמכר דרך Polar: Perkly נותנת ושולחת אותה ישירות.</li>
        <li>בלי מנוי אפשר להשתמש בשירות עבור עד 10 לקוחות, עם העיצובים, הצבעים והאייקונים המוכנים. כדי לצרף לקוחות נוספים, ולהעלות לוגו, תמונת רקע או חותמת מתמונה, נדרש מנוי.</li>
        <li>למנוי חדש יש 14 ימי ניסיון חינם. פרטי האשראי נמסרים בתחילת הניסיון, והחיוב הראשון מתבצע בתום 14 הימים. ביטול לפני תום הניסיון אינו כרוך בחיוב.</li>
        <li>התשלום על המנוי מתבצע אצל Polar, שהיא המוכרת הרשמית (Merchant of Record), ומתחדש בכל חודש עד לביטול.</li>
        <li>אפשר לבטל בכל עת. הביטול נכנס לתוקף בסוף תקופת החיוב הנוכחית, ובמסלול ההתחייבות לשנה לפי התנאים שלו שלמעלה.</li>
        <li>אם המנוי לא פעיל, אפשר עדיין לצפות בנתונים ולממש הטבות שנצברו, אבל אי אפשר להוסיף חותמות או לקוחות חדשים.</li>
        <li>על שינוי מחיר נודיע לבעלי העסקים לפחות 30 יום מראש.</li>
      </ul>

      <h2>6. השעיה וסגירה</h2>
      <p>
        אנחנו רשאים להשעות או לסגור חשבון שמפר את התנאים, פוגע באחרים או בשירות, או לא משלם. במקרה רגיל נודיע מראש. עסק
        יכול לבקש לסגור את החשבון בכל עת ולקבל לפני כן ייצוא של הנתונים שלו.
      </p>

      <h2>7. זמינות</h2>
      <p>אנחנו עושים מאמץ שהשירות יהיה זמין תמיד, אבל לא מבטיחים שלא יהיו תקלות או השבתות לתחזוקה. על תחזוקה מתוכננת נודיע מראש כשאפשר.</p>

      <h2>8. הגבלת אחריות</h2>
      <p>
        במידה המרבית שהחוק מתיר, האחריות שלנו לכל נזק מוגבלת לסכום ששולם לנו עבור השירות בשלושת החודשים שלפני האירוע.
        איננו אחראים לנזק עקיף, לאובדן רווחים, או להתחייבויות של העסק כלפי הלקוחות שלו.
      </p>

      <h2>9. קניין רוחני</h2>
      <p>
        השירות, הקוד והעיצוב שייכים ל־Perkly. התוכן שהעסק מעלה (לוגו, תמונות, טקסטים) שייך לעסק, והעסק מאשר לנו להשתמש
        בו רק כדי להציג את הכרטיס. העסק מצהיר שיש לו זכות להשתמש בתוכן שהעלה.
      </p>

      <h2>10. שינויים בתנאים</h2>
      <p>אנחנו רשאים לעדכן את התנאים. על שינוי מהותי נודיע לבעלי העסקים לפחות 14 יום מראש. המשך שימוש אחרי מועד השינוי הוא הסכמה לתנאים החדשים.</p>

      <h2>11. דין ושיפוט</h2>
      <p>על התנאים חל הדין הישראלי. סמכות השיפוט הבלעדית נתונה לבתי המשפט המוסמכים בישראל.</p>

      <h2>12. יצירת קשר</h2>
      <p>{OPERATOR_LINE}. אימייל: <a href={`mailto:${OPERATOR.email}`} dir="ltr">{OPERATOR.email}</a>.</p>
    </LegalPage>
  );
}
