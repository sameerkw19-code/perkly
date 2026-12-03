// The scheduled part of Tranzila: charge what is due, then tell people (payment trouble, an ended subscription, the
// counter kit owed after the first payment on plans that include it).

import { waitUntil } from "cloudflare:workers";
import { tellAboutKit, tellAboutPayment } from "./billing-mail";
import { chargeDue, oweKit, type TranzilaEnv } from "./tranzila";

export async function runTranzila(db: D1Database, env: TranzilaEnv & { PUBLIC_ORIGIN?: string }, now: Date): Promise<void> {
  const news = await chargeDue(db, env, now);
  const origin = env.PUBLIC_ORIGIN || "https://perkly.shop";
  for (const n of news) {
    if (n.event === "first_paid") {
      if (await oweKit(db, n.business, n.plan, now.toISOString())) waitUntil(tellAboutKit(n.business, n.name, n.plan, origin));
    } else if (n.event === "failed") {
      waitUntil(tellAboutPayment(n.business, n.name, "past_due", origin));
    } else if (n.event === "unpaid") {
      waitUntil(tellAboutPayment(n.business, n.name, "unpaid", origin));
    } else if (n.event === "ended") {
      waitUntil(tellAboutPayment(n.business, n.name, "canceled", origin));
    }
  }
  if (news.length) console.log(`tranzila: ${news.map((n) => `${n.business}:${n.event}`).join(", ")}`);
}
