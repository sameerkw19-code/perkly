import LegalPage from "../legal/legal-page";
import { OPERATOR } from "../legal/operator";
import { WHATSAPP_DISPLAY } from "../landing/content";

// Arabic translation of the Hebrew accessibility statement (page.tsx). Keep the two in sync.
export default function AccessibilityAr() {
  return (
    <LegalPage lang="ar" path="/accessibility" title="بيان الإتاحة" updated="10 كانون الأول 2026">
      <p>نريد أن يتمكن الجميع من استخدام Perkly. يصف هذا البيان ما تم حتى الآن وما لم يُفحص بعد.</p>
      <h2>ما تم في الصفحة الرئيسية ونموذج الانضمام</h2>
      <ul>
        <li>بنية عناوين سليمة، وتسميات لكل حقل، ورسائل خطأ تُعرض بجانب الحقل ويقرأها قارئ الشاشة.</li>
        <li>يمكن التنقل بلوحة المفاتيح، ومؤشر التركيز واضح. في أعلى الصفحة رابط للانتقال مباشرةً إلى المحتوى.</li>
        <li>تباين الألوان وفق هدف 4.5:1 للنص العادي.</li>
        <li>عندما يكون تقليل الحركة مفعّلاً في الجهاز، تتوقف الرسوم المتحركة.</li>
        <li>الموقع متاح بالعربية والعبرية (من اليمين إلى اليسار) وبالإنجليزية.</li>
      </ul>
      <h2>ما لم يُفحص بعد</h2>
      <p>أُجريت الفحوصات في متصفح Chromium على الحاسوب وبعرض الهاتف. لم يُجرَ بعد فحص بقارئات الشاشة (VoiceOver، TalkBack، NVDA)، ولا في Safari على iPhone، ولا فحص كامل لشاشات أصحاب المشاريع والموظفين. الهدف هو المعيار الإسرائيلي 5568 بمستوى AA، ولم يُجرَ بعد فحص مهني كامل.</p>
      <h2>التواصل بشأن الإتاحة</h2>
      <p>واجهتم مشكلة؟ منسق الإتاحة: {OPERATOR.name}، هاتف وواتساب <bdi className="lp-num">{WHATSAPP_DISPLAY}</bdi>، بريد إلكتروني <a href={`mailto:${OPERATOR.email}`} dir="ltr">{OPERATOR.email}</a>. سنعود إليكم خلال 7 أيام عمل.</p>
    </LegalPage>
  );
}
