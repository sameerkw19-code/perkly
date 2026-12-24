/* eslint-disable @next/next/no-html-link-for-pages -- plain links on purpose: client-side navigation breaks on this server */
// Shared frame for the legal pages (terms, privacy, accessibility).
import "../landing/landing.css";
import { waLink, WHATSAPP_DISPLAY } from "../landing/content";
import { OPERATOR, OPERATOR_LINE, OPERATOR_LINE_AR, OPERATOR_LINE_EN } from "./operator";
import SiteAnalytics from "../../components/site-analytics";

type LegalLang = "he" | "ar" | "en";
const WORDS: Record<LegalLang, { home: string; updated: string; questions: string; or: string; wa: string; waText: string; operated: string; translated: string; langs: string }> = {
  he: { home: "חזרה לדף הבית", updated: "עדכון אחרון", questions: "לשאלות", or: "או", wa: "וואטסאפ", waText: "היי, יש לי שאלה לגבי המסמכים באתר Perkly", operated: `Perkly מופעלת על ידי ${OPERATOR_LINE}.`, translated: "", langs: "שפה" },
  ar: { home: "رجوع إلى الصفحة الرئيسية", updated: "آخر تحديث", questions: "للأسئلة", or: "أو", wa: "واتساب", waText: "مرحباً، لدي سؤال حول المستندات في موقع Perkly", operated: `تُشغّل Perkly من قبل ${OPERATOR_LINE_AR}.`, translated: "هذه ترجمة عربية للنص العبري. في حال وجود اختلاف بينهما، يسري النص العبري.", langs: "اللغة" },
  en: { home: "Back to home", updated: "Last updated", questions: "Questions", or: "or", wa: "WhatsApp", waText: "Hi, I have a question about the documents on the Perkly site", operated: `Perkly is operated by ${OPERATOR_LINE_EN}.`, translated: "", langs: "Language" },
};

/**
 * `lang`: Hebrew in Israel by default, Arabic or English when picked (both translations; the Hebrew text prevails);
 * English only abroad. `path`: this page, for the language links (in Israel).
 */
export default function LegalPage({ title, updated, children, lang = "he", path, israel = true }: {
  title: string; updated: string; children: React.ReactNode; lang?: LegalLang; path?: string; israel?: boolean;
}) {
  const w = WORDS[lang];
  const home = lang === "he" ? "/" : `/${lang}`;
  return (
    <div className="lp lg" lang={lang} dir={lang === "en" ? "ltr" : "rtl"}>
      <header className="lp-header">
        <div className="lp-wrap lp-header-row">
          <a href={home} className="lp-home-link lg-home">Perkly</a>
          <a href={home} className="lp-login">{w.home}</a>
        </div>
      </header>
      <main className="lp-main lp-wrap lg-main">
        {israel && path && (
          <p className="page-langs-row">
            <span className="lp-langs" role="group" aria-label={w.langs}>
              {(["he", "ar", "en"] as const).map((l) => (
                <a key={l} href={l === "he" ? path : `${path}?lang=${l}`} lang={l} hrefLang={l} aria-current={lang === l ? "true" : undefined}>
                  {l === "he" ? "עברית" : l === "ar" ? "العربية" : "English"}
                </a>
              ))}
            </span>
          </p>
        )}
        <h1 className="lp-h2">{title}</h1>
        <p className="lp-muted lg-updated">{w.updated}: {updated}</p>
        {w.translated && <p className="lg-note">{w.translated}</p>}
        <div className="lg-body">{children}</div>
        <p className="lg-contact">
          {w.questions}: <a href={`mailto:${OPERATOR.email}`} dir="ltr">{OPERATOR.email}</a> {w.or} <a href={waLink(w.waText)} target="_blank" rel="noopener noreferrer">{w.wa} <bdi className="lp-num">{WHATSAPP_DISPLAY}</bdi></a>
        </p>
        <p className="lp-muted lg-updated">{w.operated}</p>
      </main>
      <SiteAnalytics />
    </div>
  );
}

/** The legal page's language: in Israel Hebrew, or Arabic/English when asked (?lang=); abroad English. */
export function legalLang(israel: boolean, q: string | string[] | undefined): LegalLang {
  if (!israel) return "en";
  const v = Array.isArray(q) ? q[0] : q;
  return v === "ar" || v === "en" ? v : "he";
}
