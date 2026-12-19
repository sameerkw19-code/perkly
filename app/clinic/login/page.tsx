import { redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import { currentUser } from "../../../lib/server/page-session";
import AuthForm from "../../login/auth-form";
import { mailReady } from "../../../lib/server/mailer";
import "../../travel/travel.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Perkly Clinic | כניסה", robots: { index: false }, icons: { icon: "/clinic/mark.png", apple: "/clinic/apple-touch-icon.png" } };

// Perkly Clinic's sign-in: the clinic's people. No sign-up here: Perkly opens the account and sends the invitation. After
// signing in they work in the business dashboard.
export default async function SuiteLogin() {
  if (await currentUser()) redirect("/");
  return <AuthForm needsCode={!!env.SIGNUP_CODE} mailReady={mailReady(env)} next="/" initialMode="login" suite="clinic" />;
}
