"use client";

// The events card's dashboard screen: the company's events (create, edit, cancel), and each event's bookings
// (book a member, mark paid, check in at the door, cancel). The rules are in lib/events.ts.

import { useEffect, useState } from "react";
import { ArrowRight, CalendarPlus, Check, MapPin, Pencil, Search, Ticket, Users, X } from "lucide-react";
import { formatAppt, formatTime } from "../lib/appointment";
import { seatsText, EV_LIMITS, EV_PER_DEFAULT, type EvStatus } from "../lib/events";
import { israelDate } from "../lib/library";

type T = (key: string, vars?: Record<string, string | number>) => string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each action answers with its own shape
type Call = (b: Record<string, unknown>) => Promise<any>;

export type EvShow = {
  id: string; title: string; date: string; time: string; starts_at: string; place: string; seats: number; price: string; note: string;
  per_booking: number; canceled: string | null; held?: number; paid_seats?: number; unpaid_seats?: number; waiting_seats?: number; waiting?: number; entered?: number;
};
type Booking = { id: string; customer: string; name: string; phone: string; seats: number; status: EvStatus; paid: string | null; entered: string | null; place?: number };
type Found = { id: string; name: string; phone?: string };

export function EventsPanel({ owner, t, lang, call, notify }: { owner: boolean; t: T; lang: string; call: Call; notify: (s: string, bad?: boolean) => void }) {
  const [past, setPast] = useState(false);
  const [shows, setShows] = useState<EvShow[] | null>(null);
  const [editing, setEditing] = useState<EvShow | "new" | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = async () => {
    const r = await call({ action: "ev_list", past });
    setShows(r ? (r.shows as EvShow[]) : []);
  };
  // Loads the list when the tab changes (the dashboard's `call` is new on every render, so it isn't a dependency).
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [past]);

  if (open) return <EventBookings showId={open} t={t} lang={lang} call={call} notify={notify} back={() => { setOpen(null); void load(); }} />;

  return (
    <section className="ev-panel">
      <div className="ev-head">
        <h1>{t("events")}</h1>
        <div className="seg" role="group" aria-label={t("events")}>
          <button type="button" aria-pressed={!past} onClick={() => setPast(false)}>{t("ev_upcoming")}</button>
          <button type="button" aria-pressed={past} onClick={() => setPast(true)}>{t("ev_past")}</button>
        </div>
        {owner && <button type="button" className="btn primary" onClick={() => setEditing("new")}><CalendarPlus size={16} />{t("ev_new")}</button>}
      </div>

      {editing && <EventForm show={editing === "new" ? null : editing} t={t} call={call} notify={notify} done={() => { setEditing(null); void load(); }} />}

      {shows === null ? <p className="muted">{t("loading")}</p>
        : shows.length === 0 ? <p className="panel muted">{past ? t("ev_nonePast") : t("ev_none")}</p>
        : (
          <ul className="ev-list">
            {shows.map((s) => (
              <li key={s.id} className={"panel ev-item" + (s.canceled ? " ev-canceled" : "")}>
                <button type="button" className="ev-open" onClick={() => setOpen(s.id)} disabled={!!s.canceled}>
                  <span className="ev-when"><bdi>{formatAppt(s.starts_at, lang)}</bdi></span>
                  <strong className="ev-title">{s.title}</strong>
                  {s.place && <span className="ev-place"><MapPin size={14} aria-hidden="true" />{s.place}</span>}
                  {s.canceled ? <span className="chip ev-chip-off">{t("ev_canceledTag")}</span> : (
                    <>
                      <span className="ev-cap"><Users size={14} aria-hidden="true" />{s.seats ? t("ev_held", { held: s.held ?? 0, seats: s.seats }) : t("ev_heldNoLimit", { held: s.held ?? 0 })} · {s.price || t("ev_free")}</span>
                      <span className="ev-stat">{t("ev_statLine", { paid: s.paid_seats ?? 0, unpaid: s.unpaid_seats ?? 0, wait: s.waiting_seats ?? 0 })}{(s.entered ?? 0) > 0 ? " · " + t("ev_inCount", { n: s.entered ?? 0 }) : ""}</span>
                    </>
                  )}
                </button>
                {owner && !s.canceled && <button type="button" className="btn soft ev-edit" onClick={() => setEditing(s)}><Pencil size={15} />{t("ev_edit")}</button>}
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

function EventForm({ show, t, call, notify, done }: { show: EvShow | null; t: T; call: Call; notify: (s: string, bad?: boolean) => void; done: () => void }) {
  const [sure, setSure] = useState(false);
  const today = israelDate(new Date());
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const r = await call({
      action: "ev_save", id: show?.id, title: f.get("title"), date: f.get("date"), time: f.get("time"), place: f.get("place"),
      seats: f.get("seats"), price: f.get("price"), perBooking: f.get("perBooking"), note: f.get("note"),
      ...(show ? {} : { announce: f.get("announce") === "on" }),
    });
    if (r) { notify(r.announced ? t("ev_savedAnnounced", { n: r.announced }) : t("ev_saved")); done(); }
  }
  async function cancelEvent() {
    if (!show) return;
    if (!sure) { setSure(true); return; }
    if (await call({ action: "ev_cancel", id: show.id })) done();
  }
  return (
    <form className="panel ev-form" onSubmit={save}>
      <div className="ev-form-head">
        <h2>{show ? show.title : t("ev_new")}</h2>
        <button type="button" className="close" aria-label={t("close")} onClick={done}><X size={18} /></button>
      </div>
      <label className="ev-wide"><span>{t("ev_title")}</span><input name="title" required maxLength={EV_LIMITS.title} defaultValue={show?.title} /></label>
      <label><span>{t("ev_date")}</span><input name="date" type="date" required min={show ? undefined : today} defaultValue={show?.date} /></label>
      <label><span>{t("ev_time")}</span><input name="time" type="time" required defaultValue={show?.time ?? "20:00"} /></label>
      <label className="ev-wide"><span>{t("ev_place")}</span><input name="place" maxLength={EV_LIMITS.place} defaultValue={show?.place} /></label>
      <label><span>{t("ev_seats")}</span><input name="seats" type="number" inputMode="numeric" min={0} max={EV_LIMITS.seats} defaultValue={show?.seats ?? 100} /><small className="form-hint">{t("ev_seatsHint")}</small></label>
      <label><span>{t("ev_per")}</span><input name="perBooking" type="number" inputMode="numeric" min={1} max={EV_LIMITS.perBooking} defaultValue={show?.per_booking ?? EV_PER_DEFAULT} /></label>
      <label className="ev-wide"><span>{t("ev_price")}</span><input name="price" maxLength={EV_LIMITS.price} defaultValue={show?.price} dir="auto" /><small className="form-hint">{t("ev_priceHint")}</small></label>
      <label className="ev-wide"><span>{t("ev_note")}</span><textarea name="note" rows={3} maxLength={EV_LIMITS.note} defaultValue={show?.note} /></label>
      {/* A new event: a message with its details to every member's card. */}
      {!show && <label className="check ev-wide"><input type="checkbox" name="announce" defaultChecked /><span>{t("ev_announce")}</span></label>}
      <div className="ev-form-actions">
        <button className="btn primary">{t("save")}</button>
        {show && <button type="button" className="btn danger" onClick={cancelEvent}>{sure ? t("ev_cancelSure") : t("ev_cancelEvent")}</button>}
      </div>
    </form>
  );
}

function EventBookings({ showId, t, lang, call, notify, back }: { showId: string; t: T; lang: string; call: Call; notify: (s: string, bad?: boolean) => void; back: () => void }) {
  const [show, setShow] = useState<EvShow | null>(null);
  const [rows, setRows] = useState<Booking[] | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const load = async () => {
    const r = await call({ action: "ev_bookings", show: showId });
    if (!r) { back(); return; }
    setShow(r.show as EvShow);
    setRows(r.bookings as Booking[]);
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- loads this event's bookings
  useEffect(() => { void load(); }, [showId]);
  const act = async (action: string, booking: string) => { setSure(null); if (await call({ action, booking })) void load(); };
  if (!show || !rows) return <p className="muted">{t("loading")}</p>;
  const held = rows.filter((r) => r.status !== "waiting").reduce((n, r) => n + r.seats, 0);
  return (
    <section className="ev-panel">
      <button type="button" className="text-btn ev-back" onClick={back}><ArrowRight size={16} aria-hidden="true" />{t("ev_back")}</button>
      <div className="panel ev-show-head">
        <span className="ev-when"><bdi>{formatAppt(show.starts_at, lang)}</bdi></span>
        <h1>{show.title}</h1>
        {show.place && <p className="ev-place"><MapPin size={14} aria-hidden="true" />{show.place}</p>}
        <p className="ev-cap"><Users size={14} aria-hidden="true" />{show.seats ? t("ev_held", { held, seats: show.seats }) : t("ev_heldNoLimit", { held })} · {show.price || t("ev_free")}</p>
      </div>
      <AddBooking show={show} t={t} lang={lang} call={call} notify={notify} done={load} />
      {rows.length === 0 ? <p className="panel muted">{t("ev_noBookings")}</p> : (
        <ul className="ev-rows">
          {rows.map((r) => (
            <li key={r.id} className={"panel ev-row ev-st-" + r.status}>
              <div className="ev-row-who"><strong>{r.name}</strong><span className="muted" dir="ltr">{r.phone}</span></div>
              <span className="ev-row-seats">{seatsText(r.seats, lang)}</span>
              <span className={"chip ev-chip-" + r.status}>
                {r.status === "waiting" ? t("ev_st_waiting", { n: r.place ?? 1 }) : r.entered ? t("ev_inAt", { t: formatTime(r.entered) }) : t("ev_st_" + r.status)}
              </span>
              <div className="ev-row-acts">
                {r.status === "unpaid" && <button type="button" className="btn soft" onClick={() => act("ev_paid", r.id)}><Check size={15} />{t("ev_markPaid")}</button>}
                {r.status === "confirmed" && !r.entered && <button type="button" className="btn soft" onClick={() => act("ev_enter", r.id)}><Ticket size={15} />{t("ev_letIn")}</button>}
                <button type="button" className="btn small" onClick={() => (sure === r.id ? act("ev_unbook", r.id) : setSure(r.id))}>{sure === r.id ? t("ev_unbookSure") : t("ev_unbook")}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The staff book a member (found by name or phone) at this event, as paid or waiting for payment. */
export function AddBooking({ show, t, lang, call, notify, done, member }: {
  show: EvShow; t: T; lang: string; call: Call; notify: (s: string, bad?: boolean) => void; done: () => void; member?: Found;
}) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found[] | null>(member ? [member] : null);
  const [pick, setPick] = useState<Found | null>(member ?? null);
  const [seats, setSeats] = useState("1");
  const [paid, setPaid] = useState(false);
  const priced = show.price.trim() !== "";
  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    if (q.trim().length < 2) return;
    const r = await call({ action: "lookup", query: q.trim() });
    const list = r ? (r.results as Found[]) : [];
    setFound(list);
    setPick(list.length === 1 ? list[0] : null);
  }
  async function bookIt() {
    if (!pick) return;
    const r = await call({ action: "ev_book", show: show.id, customer: pick.id, seats: Number(seats), paid: priced && paid });
    if (r) {
      notify(t("ev_booked", { name: pick.name, seats: seatsText(r.seats, lang), st: r.status === "waiting" ? t("ev_card_full") : t("ev_st_" + r.status) }));
      if (!member) { setQ(""); setFound(null); setPick(null); }
      setSeats("1"); setPaid(false);
      done();
    }
  }
  return (
    <div className="panel ev-add">
      <h2>{t("ev_addBooking")}</h2>
      {!member && (
        <form className="ev-search" onSubmit={search}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ev_search")} aria-label={t("ev_search")} />
          <button className="btn soft"><Search size={15} />{t("ev_find")}</button>
        </form>
      )}
      {found && found.length === 0 && <p className="muted">{t("ev_notFound")}</p>}
      {found && found.length > 0 && (
        <div className="ev-found" role="group">
          {found.map((f) => (
            <button key={f.id} type="button" className="chip" aria-pressed={pick?.id === f.id} onClick={() => setPick(f)}>{f.name}{f.phone ? <> · <bdi>{f.phone}</bdi></> : null}</button>
          ))}
        </div>
      )}
      {pick && (
        <div className="ev-add-row">
          <label><span>{t("ev_card_seats")}</span><input type="number" inputMode="numeric" min={1} max={EV_LIMITS.perBooking} value={seats} onChange={(e) => setSeats(e.target.value)} /></label>
          {priced && <label className="check"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /><span>{t("ev_paidAlready")}</span></label>}
          <button type="button" className="btn primary" disabled={!(Number(seats) >= 1)} onClick={bookIt}><Ticket size={16} />{t("ev_bookBtn")}</button>
        </div>
      )}
    </div>
  );
}
