import { redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { isPlatformAdmin } from "../../lib/server/auth";
import { currentUser } from "../../lib/server/page-session";
import SuiteLanding from "../clinic/suite-landing";
import "../travel/travel.css";
import "../workshops/workshops.css";
import "../clinic/clinic.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Perkly Vet: החיסון הבא של כל חיה, בכרטיס בארנק",
  description: "מרפאות וטרינריות: תיק לכל חיה עם חיסונים וטיפולים, תזכורות לפני המועד ואחריו, תעודת חיסונים, זימון תורים אונליין וכרטיס בארנק של הטלפון לכל לקוח.",
  icons: { icon: "/vet/mark.png", apple: "/vet/apple-touch-icon.png" },
};

// Perkly Vet: the product page for visitors. Its businesses work in the business dashboard, so a signed-in member of one goes
// there (and Perkly, with ?business=, opens that business).
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  const wanted = (await searchParams).business;
  if (user) {
    if (isPlatformAdmin(user, env) && typeof wanted === "string") redirect(`/?business=${encodeURIComponent(wanted)}&from=admin`);
    const mine = await getD1().prepare("SELECT 1 FROM memberships m JOIN businesses b ON b.id = m.business WHERE m.user = ? AND m.revoked IS NULL AND b.archived IS NULL AND b.suite = ? LIMIT 1").bind(user.id, "vet").first();
    if (mine) redirect("/");
  }
  return <SuiteLanding suite="vet" signedIn={!!user} />;
}
