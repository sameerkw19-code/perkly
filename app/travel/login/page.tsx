import { redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import { currentUser } from "../../../lib/server/page-session";
import AuthForm from "../../login/auth-form";
import { mailReady } from "../../../lib/server/mailer";
import "../travel.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Perkly Travel | כניסה", robots: { index: false }, icons: { icon: "/travel/mark.png", apple: "/travel/apple-touch-icon.png" } };

// Perkly Travel's sign-in: the agency's people (email and password, or a worker's phone and date of birth).
// No sign-up here: Perkly opens the agency and sends its people their invitation.
export default async function TravelLogin() {
  if (await currentUser()) redirect("/travel");
  return <AuthForm needsCode={!!env.SIGNUP_CODE} mailReady={mailReady(env)} next="/travel" initialMode="login" travel />;
}
