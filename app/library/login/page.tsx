import { redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import { currentUser } from "../../../lib/server/page-session";
import AuthForm from "../../login/auth-form";
import { mailReady } from "../../../lib/server/mailer";

export const dynamic = "force-dynamic";
export const metadata = { title: "הספרייה שלי | כניסה", robots: { index: false }, icons: { icon: "/library/mark.png", apple: "/library/apple-touch-icon.png" } };

// The library's own sign-in: librarians (email and password) and library staff (phone and date of birth).
// No sign-up here: Perkly opens a library and sends its people their invitation.
export default async function LibraryLogin() {
  if (await currentUser()) redirect("/library");
  return <AuthForm needsCode={!!env.SIGNUP_CODE} mailReady={mailReady(env)} next="/library" initialMode="login" library />;
}
