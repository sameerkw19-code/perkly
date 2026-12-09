"use client";

// The events card at the station: the member's card was scanned at the door. Their booking at the event happening
// now says whether they may come in and with how many places; the staff let them in, or take the payment first.
// Without an event now, the staff can book them for one.

import { useEffect, useState } from "react";
import { BadgeCheck, CircleAlert, Clock, Ticket } from "lucide-react";
import { post } from "../lib/api";
import { errorText } from "../lib/i18n";
import type { SiteLang } from "../lib/i18n-types";
import { formatAppt, formatTime } from "../lib/appointment";
import { seatsText } from "../lib/events";
import { AddBooking, type EvShow } from "./events-panel";

type T = (key: string, vars?: Record<string, string | number>) => string;
type Item = { booking: string | null; show: string; title: string; at: string; place: string; price: string; seats: number; verdict: "ok" | "entered" | "unpaid" | "waiting" | "canceled" | "none"; entered: string | null };

export function EventsDoor({ businessId, customer, t, lang, notify }: {
  businessId: string; customer: { id: string; name: string }; t: T; lang: string; notify: (s: string, bad?: boolean) => void;
}) {
  const [door, setDoor] = useState<{ items: Item[]; upcoming: EvShow[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickShow, setPickShow] = useState<string>("");

  const call = async (body: Record<string, unknown>) => {
    const r = await post("/api/loyalty", { business: businessId, ...body });
    if (!r.ok) { notify(errorText(lang as SiteLang, r.code), true); return null; }
    return r.data;
  };
  const load = async () => {
    const r = await call({ action: "ev_door", customer: customer.id });
    if (r) setDoor(r);
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- the door check for the scanned member
  useEffect(() => { void load(); }, [customer.id]);

  async function act(action: string, booking: string, after?: () => void) {
    if (busy) return;
    setBusy(true);
    const r = await call({ action, booking });
    setBusy(false);
    if (r) { after?.(); void load(); }
  }

  if (!door) return <p className="muted">{t("loading")}</p>;
  const shown = pickShow ? door.upcoming.find((s) => s.id === pickShow) : null;
  return (
    <div className="ev-door">
      <h2 className="sx-label">{t("ev_door")}</h2>
      {door.items.length === 0 && <p className="muted">{t("ev_doorNoEvent")}</p>}
      {door.items.map((it) => (
        <div key={it.show} className={"ev-door-card ev-door-" + it.verdict}>
          <div className="ev-door-event"><strong>{it.title}</strong><span><bdi>{formatAppt(it.at, lang)}</bdi>{it.place ? ` · ${it.place}` : ""}</span></div>
          <p className="ev-door-verdict" role="status">
            {it.verdict === "ok" ? <><BadgeCheck size={22} aria-hidden="true" />{t("ev_doorOk")} · {seatsText(it.seats, lang)}</>
              : it.verdict === "entered" ? <><Clock size={22} aria-hidden="true" />{t("ev_doorEntered", { t: formatTime(it.entered!) })} · {seatsText(it.seats, lang)}</>
              : it.verdict === "unpaid" ? <><CircleAlert size={22} aria-hidden="true" />{t("ev_doorUnpaid")} · {seatsText(it.seats, lang)}{it.price ? ` · ${it.price}` : ""}</>
              : it.verdict === "waiting" ? <><CircleAlert size={22} aria-hidden="true" />{t("ev_doorWaiting")}</>
              : <><CircleAlert size={22} aria-hidden="true" />{t("ev_doorNone")}</>}
          </p>
          {it.booking && it.verdict === "ok" && (
            <button type="button" className="btn primary big sx-wide" disabled={busy} onClick={() => act("ev_enter", it.booking!, () => notify(t("ev_doorDone", { seats: seatsText(it.seats, lang) })))}>
              <Ticket size={18} />{busy ? t("sending") : t("ev_doorLetIn", { seats: seatsText(it.seats, lang) })}
            </button>
          )}
          {it.booking && it.verdict === "unpaid" && (
            <button type="button" className="btn soft big sx-wide" disabled={busy} onClick={() => act("ev_paid", it.booking!)}>
              <BadgeCheck size={18} />{busy ? t("sending") : t("ev_doorPaidNow")}
            </button>
          )}
        </div>
      ))}
      {door.upcoming.length > 0 && (
        <>
          <h2 className="sx-label">{t("ev_quickBook")}</h2>
          <select className="ev-door-pick" value={pickShow} onChange={(e) => setPickShow(e.target.value)} aria-label={t("ev_pickEvent")}>
            <option value="">{t("ev_pickEvent")}</option>
            {door.upcoming.map((s) => <option key={s.id} value={s.id}>{s.title} · {formatAppt(s.starts_at, lang)}</option>)}
          </select>
          {shown && <AddBooking key={shown.id} show={shown} t={t} lang={lang} call={call} notify={notify} done={() => { setPickShow(""); void load(); }} member={{ id: customer.id, name: customer.name }} />}
        </>
      )}
    </div>
  );
}
