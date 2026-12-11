import { redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import { currentUser } from "../../../lib/server/page-session";
import AuthForm from "../../login/auth-form";
import { mailReady } from "../../../lib/server/mailer";
import "../../travel/travel.css";
import "../workshops.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Perkly Workshops | כניסה", robots: { index: false }, icons: { icon: "/workshops/mark.png", apple: "/workshops/apple-touch-icon.png" } };

// Perkly Workshops' sign-in: the business's people. No sign-up here: Perkly opens the account and sends the invitation.
export default async function WorkshopsLogin() {
  if (await currentUser()) redirect("/workshops");
  return <AuthForm needsCode={!!env.SIGNUP_CODE} mailReady={mailReady(env)} next="/workshops" initialMode="login" workshops />;
}
