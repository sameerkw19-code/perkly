import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { getMemberships, isPlatformAdmin } from "../../lib/server/auth";
import { currentUser } from "../../lib/server/page-session";
import TravelDesk from "./travel-desk";
import TravelLanding from "./travel-landing";
import "./travel.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Perkly Travel: כרטיס נסיעה בארנק לכל נוסע",
  description: "סוכנות שמכרה טיסה או חבילה שולחת לכל נוסע כרטיס בארנק של הטלפון: הטיסה, התאריכים, המלון וקובץ הכרטיסייה, עם תזכורות מתוזמנות והודעות לפי טיסה, תאריך או יעד.",
  icons: { icon: "/travel/mark.png", apple: "/travel/apple-touch-icon.png" },
};

// Perkly Travel: the agency's screens for its people, the product page for everyone else.
export default async function TravelPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  const wanted = (await searchParams).business;
  if (user) {
    const admin = isPlatformAdmin(user, env) && typeof wanted === "string";
    const mine = (await getMemberships(getD1(), user.id)).filter((m) => m.program === "travel");
    if (admin || mine.length) return <TravelDesk business={typeof wanted === "string" ? wanted : null} />;
  }
  return <TravelLanding signedIn={!!user} />;
}
