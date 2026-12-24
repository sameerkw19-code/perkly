import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { getMemberships, isPlatformAdmin } from "../../lib/server/auth";
import { currentUser } from "../../lib/server/page-session";
import WorkshopsDesk from "./workshops-desk";
import WorkshopsLanding from "./workshops-landing";
import "../travel/travel.css";
import "./workshops.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Perkly Workshops: כרטיס חוג בארנק לכל משתתף",
  description: "חוגים, סדנאות וצהרונים: כל משתתף מקבל כרטיס בארנק של הטלפון עם המפגש הבא, נוכחות, מפגשים שנשארו ותאריך התשלום, עם תזכורות לפני כל מפגש והודעות לקבוצה.",
  icons: { icon: "/workshops/mark.png", apple: "/workshops/apple-touch-icon.png" },
};

// Perkly Workshops: the business's screens for its people, the product page for everyone else.
export default async function WorkshopsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  const wanted = (await searchParams).business;
  if (user) {
    const admin = isPlatformAdmin(user, env) && typeof wanted === "string";
    const mine = (await getMemberships(getD1(), user.id)).filter((m) => m.program === "workshops");
    if (admin || mine.length) return <WorkshopsDesk business={typeof wanted === "string" ? wanted : null} />;
  }
  return <WorkshopsLanding signedIn={!!user} />;
}
