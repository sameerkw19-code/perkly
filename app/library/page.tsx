import { redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import { getMemberships, isPlatformAdmin } from "../../lib/server/auth";
import { currentUser } from "../../lib/server/page-session";
import Dashboard from "../dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "הספרייה שלי", robots: { index: false }, icons: { icon: "/library/mark.png", apple: "/library/apple-touch-icon.png" } };

// My Library: a library's own address and screens (lending desk, books, readers, holds, reports, stock-taking).
// Libraries pay outside the site, so nothing here is about subscriptions or payments.
export default async function MyLibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (!user) redirect("/library/login");
  const managing = isPlatformAdmin(user, env) && typeof (await searchParams).business === "string";
  if (!managing) {
    const memberships = await getMemberships(getD1(), user.id);
    // Someone with no library here: back to the main site.
    if (!memberships.some((m) => m.program === "library")) redirect("/");
  }
  return <Dashboard mode="library" />;
}
