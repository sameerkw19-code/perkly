"use client";

// The events card, on the member's own card page: the upcoming events with places left, booking places (or joining
// the waiting list), and the member's booking at each one. Payment is made to the company; a paid booking is the ticket.

import { useEffect, useState } from "react";
import { CalendarDays, MapPin, Minus, Plus, Ticket } from "lucide-react";
import { post } from "../lib/api";
import { errorText } from "../lib/i18n";
import type { SiteLang } from "../lib/i18n-types";
import { formatAppt } from "../lib/appointment";
import { seatsText, type EvStatus, type NextBooking } from "../lib/events";

type T = (key: string, vars?: Record<string, string | number>) => string;
type Show = {
  id: string; title: string; starts_at: string; place: string; price: string; note: string; per_booking: number;
  left: number | null; full: boolean; mine: { id: string; seats: number; status: EvStatus; place?: number } | null;
};

/** The member's next booking among the events listed (for the card's face, right after a change). */
export function nextOf(shows: Show[]): NextBooking | null {
  const s = shows.filter((x) => x.mine).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  return s?.mine ? { title: s.title, at: s.starts_at, seats: s.mine.seats, status: s.mine.status, ...(s.mine.place ? { place: s.mine.place } : {}) } : null;
}

export function MemberEvents({ secret, t, lang, onChange }: { secret: string; t: T; lang: string; onChange?: (next: NextBooking | null) => void }) {
  const [shows, setShows] = useState<Show[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [want, setWant] = useState<Record<string, number>>({});

  async function send(body: Record<string, unknown>, key: string) {
    if (busy) return;
    setBusy(key);
    setError("");
    const r = await post("/api/events", { secret, ...body });
    setBusy(null);
    if (r.ok) {
      setShows(r.data.shows as Show[]);
      if (body.action !== "list") onChange?.(nextOf(r.data.shows as Show[]));
    } else setError(errorText(lang as SiteLang, r.code));
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- the list, once
  useEffect(() => { void send({ action: "list" }, "list"); }, [secret]);

  if (!shows) return <section className="panel ev-member" aria-busy="true"><p className="muted">{t("loading")}</p></section>;
  return (
    <section className="panel ev-member" aria-labelledby="ev-member-title">
      <h2 id="ev-member-title"><CalendarDays size={18} aria-hidden="true" /> {t("ev_card_title")}</h2>
      {error && <p className="form-error" role="alert">{error}</p>}
      {shows.length === 0 && <p className="muted">{t("ev_card_none")}</p>}
      <ul className="ev-member-list">
        {shows.map((s) => {
          const n = want[s.id] ?? s.mine?.seats ?? 1;
          const max = Math.max(1, s.per_booking);
          const set = (v: number) => setWant({ ...want, [s.id]: Math.min(max, Math.max(1, v)) });
          return (
            <li key={s.id} className={"ev-member-item" + (s.mine ? " ev-mine-" + s.mine.status : "")}>
              <div className="ev-member-top">
                <span className="ev-when"><bdi>{formatAppt(s.starts_at, lang)}</bdi></span>
                <strong>{s.title}</strong>
                {s.place && <span className="ev-place"><MapPin size={14} aria-hidden="true" />{s.place}</span>}
                <span className="ev-member-meta">{s.price || t("ev_free")}{!s.mine && (s.full ? ` · ${t("ev_card_full")}` : s.left !== null ? ` · ${t("ev_card_left", { n: s.left })}` : "")}</span>
                {s.note && <p className="ev-member-note">{s.note}</p>}
              </div>
              {s.mine && (
                <p className={"ev-member-mine"} role="status">
                  <Ticket size={16} aria-hidden="true" />
                  {s.mine.status === "confirmed" ? t("ev_card_confirmed", { seats: seatsText(s.mine.seats, lang) })
                    : s.mine.status === "unpaid" ? t("ev_card_unpaid", { seats: seatsText(s.mine.seats, lang) })
                    : t("ev_card_waiting", { n: s.mine.place ?? 1 })}
                </p>
              )}
              {s.mine?.status === "confirmed" ? <small className="muted">{t("ev_card_paidNote")}</small> : (
                <div className="ev-member-book">
                  <div className="ev-stepper" role="group" aria-label={t("ev_card_seats")}>
                    <button type="button" aria-label="-" disabled={n <= 1} onClick={() => set(n - 1)}><Minus size={16} /></button>
                    <output aria-live="polite">{seatsText(n, lang)}</output>
                    <button type="button" aria-label="+" disabled={n >= max} onClick={() => set(n + 1)}><Plus size={16} /></button>
                  </div>
                  {!s.mine ? (
                    <button type="button" className="btn primary" disabled={!!busy} onClick={() => send({ action: "book", show: s.id, seats: n }, s.id)}>
                      {busy === s.id ? t("sending") : s.full ? t("ev_card_bookWait") : t("ev_card_book")}
                    </button>
                  ) : (
                    <>
                      {n !== s.mine.seats && (
                        <button type="button" className="btn primary" disabled={!!busy} onClick={() => send({ action: "book", show: s.id, seats: n }, s.id)}>
                          {busy === s.id ? t("sending") : t("ev_card_change")}
                        </button>
                      )}
                      <button type="button" className="btn small" disabled={!!busy} onClick={() => send({ action: "cancel", booking: s.mine!.id }, "c" + s.id)}>{t("ev_card_cancel")}</button>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
