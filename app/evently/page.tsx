import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { getMemberships, isPlatformAdmin } from "../../lib/server/auth";
import { currentUser } from "../../lib/server/page-session";
import EventlyDesk from "./evently-desk";
import EventlyLanding from "./evently-landing";
import "../travel/travel.css";
import "../workshops/workshops.css";
import "./evently.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Evently: כרטיסים לאירועים, עם מקומות ממוספרים וכרטיס בארנק",
  description: "מסיבות, הופעות, סטנדאפ וכנסים: דף מכירה עם מפת אולם ומקומות ממוספרים או כרטיסי עמידה, כרטיס בארנק של הטלפון לכל אחד מהקהל, וסריקה בכניסה.",
  icons: { icon: "/evently/mark.png", apple: "/evently/apple-touch-icon.png" },
};

// Evently: the organizer's screens for its people, the product page for everyone else.
export default async function EventlyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  const wanted = (await searchParams).business;
  if (user) {
    const admin = isPlatformAdmin(user, env) && typeof wanted === "string";
    const mine = (await getMemberships(getD1(), user.id)).filter((m) => m.program === "evently");
    if (admin || mine.length) return <EventlyDesk business={typeof wanted === "string" ? wanted : null} />;
  }
  return <EventlyLanding signedIn={!!user} />;
}
