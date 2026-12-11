import type { Metadata } from "next";
import SmsLanding from "./sms-landing";
import SiteAnalytics from "../../components/site-analytics";

export const metadata: Metadata = {
  title: "Perkly | מועדון לקוחות וכרטיסים דיגיטליים לעסק שלכם",
  description: "כרטיסים דיגיטליים, מועדון לקוחות וניהול במקום אחד, בעיצוב שמתאים לעסק שלכם. השאירו פרטים ונחזור אליכם.",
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
