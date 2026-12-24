import { getD1 } from "../../../db";
import { eventByKey, expireHolds, seatMap } from "../../../lib/server/evently";
import { evWords, whenText } from "../../../lib/evently";
import EventSale from "./event-sale";
import "../../evently/evently.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const p = await eventByKey(getD1(), key);
  if (!p) return { title: "Evently", robots: { index: false } };
  return {
    title: `${p.event.title} · ${p.business.name}`,
    description: [whenText(p.event, p.lang), p.event.venue, p.event.subtitle].filter(Boolean).join(" · "),
    robots: { index: false },
    referrer: "no-referrer",
    icons: { icon: "/evently/mark.png", apple: "/evently/apple-touch-icon.png" },
  };
}

// The event's public page: the event, the hall map and the ticket sections, and the form that reserves.
export default async function EventPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const db = getD1();
  const p = await eventByKey(db, key);
  if (!p) {
    return (
      <main className="evp evp-missing" dir="rtl" lang="he">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static logo */}
        <img src="/evently/logo-960.png" alt="Evently" width={180} height={57} />
        <h1>האירוע לא נמצא</h1>
        <p>ייתכן שהקישור לא מלא, או שהאירוע הוסר.</p>
      </main>
    );
  }
  const now = new Date();
  await expireHolds(db, now, p.event.id);
  const map = await seatMap(db, p.event.id);
  const lang = p.lang === "ar" ? "ar" : p.lang === "en" ? "en" : "he";
  const over = Date.parse(p.event.starts_at) + 6 * 3_600_000 < now.getTime();
  const state = p.event.status === "canceled" ? "canceled" : over ? "over" : p.event.status === "on_sale" ? "on_sale" : p.event.status === "closed" ? "closed" : "draft";
  const w = evWords(lang);
  return (
    <EventSale
      lang={lang}
      state={state}
      eventKey={key}
      business={{ name: p.business.name, color: p.business.color }}
      event={{ title: p.event.title, subtitle: p.event.subtitle, venue: p.event.venue, address: p.event.address, about: p.event.about, when: whenText(p.event, lang), doors: p.event.doors, max: p.event.max_per_order, hold: p.event.hold_hours }}
      picture={p.event.map ? `/api/evently/map?id=${p.event.map}` : null}
      sections={map.sections.map(({ id, name, kind, price, color, rows, per_row, x, y, w: sw, h, left }) => ({ id, name, kind, price, color, rows, per_row, x, y, w: sw, h, left }))}
      seats={map.seats.map((s) => ({ ...s, state: s.state === "free" ? "free" : "taken" }))}
      stage={w.stage}
    />
  );
}
