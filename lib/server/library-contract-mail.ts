// Libraries pay outside the site: Perkly (the platform admins) is told by email before a library's contract ends,
// once per end date, so it can extend it or let it freeze. The library itself never gets payment messages.

import { libraryAlertDue, LIB_ALERT_DAYS } from "../library-contract.ts";
import { israelDate } from "../library.ts";
import { mailReady, sendMail, simpleMail, type MailEnv } from "./mailer";

export async function sendLibraryContractAlerts(db: D1Database, env: MailEnv & { PLATFORM_ADMIN_EMAILS?: string; PUBLIC_ORIGIN?: string }, now: Date): Promise<number> {
  const admins = (env.PLATFORM_ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!admins.length || !mailReady(env)) return 0;
  const today = israelDate(now);
  const { results } = await db
    .prepare("SELECT id, name, lib_until, lib_after, lib_alerted, lib_frozen FROM businesses WHERE program = 'library' AND archived IS NULL AND lib_until IS NOT NULL AND lib_frozen IS NULL")
    .all<{ id: string; name: string; lib_until: string; lib_after: string; lib_alerted: string | null; lib_frozen: string | null }>();
  const origin = env.PUBLIC_ORIGIN || "https://perkly.shop";
  let sent = 0;
  for (const b of results ?? []) {
    if (!libraryAlertDue(b, today)) continue;
    // Marked first, so two overlapping runs never both send it.
    const claim = await db.prepare("UPDATE businesses SET lib_alerted = ? WHERE id = ? AND lib_alerted IS NOT ?").bind(b.lib_until, b.id, b.lib_until).run();
    if (!claim.meta.changes) continue;
    const date = b.lib_until.split("-").reverse().join(".");
    const ended = today > b.lib_until;
    const then = b.lib_after === "continue" ? "הגישה תמשיך עד שתקבע אחרת" : "הגישה תוקפא";
    await Promise.all(admins.map((email) => sendMail(env, simpleMail(
      email,
      ended ? `החוזה של ${b.name} הסתיים` : `החוזה של ${b.name} מסתיים ב־${date}`,
      [ended ? `החוזה של הספרייה ${b.name} הסתיים ב־${date}, והגישה עדיין פתוחה.` : `החוזה של הספרייה ${b.name} מסתיים ב־${date} (בעוד ${LIB_ALERT_DAYS} יום או פחות). אחרי התאריך ${then}.`, "אפשר להאריך את החוזה או להקפיא מדף העסק בניהול."],
      [ended ? `${b.name}'s library contract ended on ${date}; access is still open.` : `${b.name}'s library contract ends on ${date}.`],
      { text: "לדף העסק בניהול", href: `${origin}/admin/b/${b.id}` },
    ))));
    sent++;
  }
  return sent;
}
