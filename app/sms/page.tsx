import type { Metadata } from "next";
import SmsLanding from "./sms-landing";
import SiteAnalytics from "../../components/site-analytics";

export const metadata: Metadata = {
  title: "Perkly | ניהול מועדון לקוחות לעסק שלכם",
  description: "ניהול מועדון לקוחות עם כרטיסים דיגיטליים, ועזרה בשילוט, בהודעות ובתוכן. השאירו פרטים ונחזור אליכם.",
  alternates: { canonical: "/sms" },
  // A campaign page, reached from a text message: kept out of search results (the home page is the one to find).
  robots: { index: false, follow: true },
};

// The SMS campaign's landing page. Most visitors open it on a phone, from the link in the message.
// The form saves a lead (source 'sms') before anything else; leads are in /admin/leads.
export default function SmsPage() {
  return (
    <>
      <SmsLanding />
      <SiteAnalytics />
    </>
  );
}
