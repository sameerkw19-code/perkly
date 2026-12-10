import type { Metadata } from "next";
import LegalPage, { legalLang } from "../legal/legal-page";
import AccessibilityEn from "./accessibility-en";
import AccessibilityAr from "./accessibility-ar";
import { visitorRegion } from "../../lib/server/region";
import { OPERATOR } from "../legal/operator";
import { WHATSAPP_DISPLAY } from "../landing/content";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Hebrew in Israel (or Arabic/English when picked, ?lang=), English abroad (visitors outside Israel never see Hebrew).
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const lang = legalLang((await visitorRegion()).israel, (await searchParams).lang);
  const title = lang === "ar" ? "Perkly | بيان الإتاحة" : lang === "en" ? "Perkly | Accessibility Statement" : "Perkly | הצהרת נגישות";
  return { title, alternates: { canonical: "/accessibility" } };
}

export default async function AccessibilityPage({ searchParams }: Props) {
  const israel = (await visitorRegion()).israel;
  const lang = legalLang(israel, (await searchParams).lang);
  return lang === "ar" ? <AccessibilityAr /> : lang === "en" ? <AccessibilityEn israel={israel} /> : <AccessibilityPageHe />;
}

function AccessibilityPageHe() {
  return (
    <LegalPage path="/accessibility" title="הצהרת נגישות" updated="10 בדצמבר 2026">
      <p>אנחנו רוצים שכל אחד יוכל להשתמש ב־Perkly. ההצהרה מתארת מה נעשה עד עכשיו ומה עוד לא נבדק.</p>
      <h2>מה נעשה בדף הבית ובטופס ההצטרפות</h2>
      <ul>
        <li>מבנה כותרות תקין, תוויות לכל שדה, והודעות שגיאה שמוצגות ליד השדה ומוקראות לקורא מסך.</li>
        <li>אפשר לנווט במקלדת, ומסמן הפוקוס בולט. בראש הדף יש קישור לדילוג לתוכן.</li>
        <li>ניגודיות צבעים לפי יעד של 4.5:1 לטקסט רגיל.</li>
        <li>כשבמכשיר מוגדרת הפחתת תנועה, האנימציות כבויות.</li>
        <li>האתר זמין בעברית ובערבית (מימין לשמאל) ובאנגלית.</li>
      </ul>
      <h2>מה עוד לא נבדק</h2>
      <p>הבדיקות נעשו בדפדפן Chromium במחשב ובתצוגת טלפון. עוד לא נעשתה בדיקה עם קוראי מסך (VoiceOver, TalkBack, NVDA), ב־Safari באייפון, ובדיקה מלאה של מסכי בעלי העסק והעובדים. היעד הוא תקן ישראלי 5568 ברמה AA, ובדיקה מקצועית מלאה עוד לא נעשתה.</p>
      <h2>פנייה בנושא נגישות</h2>
      <p>נתקלתם בבעיה? רכז הנגישות: {OPERATOR.name}, טלפון ווואטסאפ <bdi className="lp-num">{WHATSAPP_DISPLAY}</bdi>, אימייל <a href={`mailto:${OPERATOR.email}`} dir="ltr">{OPERATOR.email}</a>. נחזור אליכם תוך 7 ימי עסקים.</p>
    </LegalPage>
  );
}
