import { redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { isPlatformAdmin } from "../../lib/server/auth";
import { currentUser } from "../../lib/server/page-session";
import SuiteLanding from "./suite-landing";
import "../travel/travel.css";
import "../workshops/workshops.css";
import "./clinic.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Perkly Clinic: כרטיס תור בארנק לכל מטופל",
  description: "קליניקות ומרפאות: כרטיס בארנק של הטלפון לכל מטופל עם התור הבא ותזכורות, זימון תורים אונליין ובקשת ביקורת אחרי ביקור. בלי מידע רפואי על הכרטיס.",
  icons: { icon: "/clinic/mark.png", apple: "/clinic/apple-touch-icon.png" },
};

// Perkly Clinic: the product page for visitors. Its businesses work in the business dashboard, so a signed-in member of one goes
// there (and Perkly, with ?business=, opens that business).
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  const wanted = (await searchParams).business;
  if (user) {
    if (isPlatformAdmin(user, env) && typeof wanted === "string") redirect(`/?business=${encodeURIComponent(wanted)}&from=admin`);
    const mine = await getD1().prepare("SELECT 1 FROM memberships m JOIN businesses b ON b.id = m.business WHERE m.user = ? AND m.revoked IS NULL AND b.archived IS NULL AND b.suite = ? LIMIT 1").bind(user.id, "clinic").first();
    if (mine) redirect("/");
  }
  return <SuiteLanding suite="clinic" signedIn={!!user} />;
}
