import { redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import { currentUser } from "../../../lib/server/page-session";
import AuthForm from "../../login/auth-form";
import { mailReady } from "../../../lib/server/mailer";
import "../../travel/travel.css";
import "../evently.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Evently | כניסה", robots: { index: false }, icons: { icon: "/evently/mark.png", apple: "/evently/apple-touch-icon.png" } };

// Evently's sign-in: the organizer's people. No sign-up here: Perkly opens the account and sends the invitation.
export default async function EventlyLogin() {
  if (await currentUser()) redirect("/evently");
  return <AuthForm needsCode={!!env.SIGNUP_CODE} mailReady={mailReady(env)} next="/evently" initialMode="login" evently />;
}
