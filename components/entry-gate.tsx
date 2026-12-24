"use client";
// The entry card at the station (pools, gyms, clubs): the gate first (valid or not, the photo, who comes in, guests),
// then managing the membership (season until a date, prepaid entries, guest entries, family, photos).

import { useEffect, useRef, useState } from "react";
import { Camera, Check, ChevronDown, DoorOpen, Minus, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { post } from "../lib/api";
import { errorText } from "../lib/i18n";
import type { SiteLang } from "../lib/i18n-types";
import { addDays, israelDate } from "../lib/library";
import { GUESTS_MAX, addMonths, entryState, shortDate } from "../lib/programs";

type T = (key: string, vars?: Record<string, string | number>) => string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the station's card state, passed through
type Card = Record<string, any> & { id: string };
type Member = { id: string; name: string; photo: string | null };

/** A photo from the camera or a file: the middle square, 320×320 PNG (the size Apple Wallet shows it at), before it is sent. */
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 320;
    canvas.getContext("2d")!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 320, 320);
    return await new Promise<Blob>((ok, bad) => canvas.toBlob((b) => (b ? ok(b) : bad(new Error("photo"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Face({ photo, name, size = 56 }: { photo: string | null; name: string; size?: number }) {
  return photo
    // eslint-disable-next-line @next/next/no-img-element -- a private photo from our own API, not optimizable
    ? <img className="en-face" src={`/api/entry/photo/${photo}`} alt={name} width={size} height={size} style={{ width: size, height: size }} />
    : <span className="en-face en-face-none" style={{ width: size, height: size }} aria-hidden="true">{name.trim().charAt(0) || "?"}</span>;
}

export function EntryGate({ business, customer, t, lang, branch, notify, onCard }: {
  business: { id: string; pass_size?: number; pass_days?: number };
  customer: Card; t: T; lang: string; branch?: string;
  notify: (s: string, bad?: boolean) => void; onCard: (card: Card, message: string) => void;
}) {
  const [today] = useState(() => israelDate(new Date()));
  const members: Member[] = customer.members ?? [];
  const st = entryState({ due_date: customer.dueDate, pass_left: customer.passLeft, pass_until: customer.passUntil, guests_left: customer.guestsLeft }, today);
  const valid = st.season || st.entries > 0;
  const [who, setWho] = useState<string[]>(["self"]);
  const [guests, setGuests] = useState(0);
  const [again, setAgain] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const pending = useRef<{ key: string; id: string } | null>(null);
  const [todayCount, setTodayCount] = useState<number | null>(null);
  const [season, setSeason] = useState(() => addMonths(customer.dueDate && customer.dueDate >= today ? customer.dueDate : today, 1));
  const [entries, setEntries] = useState(String(business.pass_size ?? 10));
  const [guestAdd, setGuestAdd] = useState("5");
  const [memberName, setMemberName] = useState("");
  const [sure, setSure] = useState<string | null>(null);
  const photoFor = useRef<string | null>(null);
  const [photoTarget, setPhotoTarget] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function loadToday() {
    const r = await post<{ people: number }>("/api/loyalty", { action: "en_today", business: business.id, branch });
    if (r.ok) setTodayCount(r.data.people);
  }
  useEffect(() => {
    let stop = false;
    post<{ people: number }>("/api/loyalty", { action: "en_today", business: business.id, branch }).then((r) => { if (!stop && r.ok) setTodayCount(r.data.people); });
    return () => { stop = true; };
  }, [business.id, branch]);

  async function act(action: string, key: string, extra: Record<string, unknown>, message: (card: Card, data: Record<string, unknown>) => string) {
    if (busy) return;
    const requestId = pending.current?.key === key ? pending.current.id : crypto.randomUUID();
    pending.current = { key, id: requestId };
    setBusy(key);
    setSure(null);
    const r = await post("/api/loyalty", { action, business: business.id, customer: customer.id, requestId, branch, ...extra });
    setBusy(null);
    if (r.ok) {
      pending.current = null;
      onCard(r.data.card as Card, r.data.replayed ? t("replayed") : message(r.data.card as Card, r.data));
      return r.data;
    }
    if (r.network) { notify(t("err_network"), true); return null; }
    pending.current = null;
    if (r.code === "entry_again") { setAgain(r.data?.minutes ?? 0); return null; }
    if (r.data?.card) onCard(r.data.card as Card, "");
    notify(errorText(lang as SiteLang, r.code), true);
    return null;
  }

  async function letIn(force = false) {
    const done = await act("enter", "enter", { members: who, guests, force }, (_c, d) => t("enEntered", { n: (d.entered as { people: number; guests: number } | undefined) ? (d.entered as { people: number; guests: number }).people + (d.entered as { people: number; guests: number }).guests : who.length + guests }));
    if (done) { setAgain(null); setWho(["self"]); setGuests(0); loadToday(); }
  }

  async function member(action: "en_member_add" | "en_member_remove", extra: Record<string, unknown>) {
    if (busy) return;
    setBusy(action);
    const r = await post<{ members: Member[] }>("/api/loyalty", { action, business: business.id, customer: customer.id, ...extra });
    setBusy(null);
    if (!r.ok) { notify(errorText(lang as SiteLang, r.code), true); return; }
    onCard({ ...customer, members: r.data.members }, "");
    if (action === "en_member_add") setMemberName("");
    setWho((w) => w.filter((x) => x === "self" || r.data.members.some((m) => m.id === x)));
  }

  async function upload(file: File) {
    const target = photoFor.current;
    setBusy("photo");
    try {
      const blob = await shrink(file);
      const q = new URLSearchParams({ business: business.id, customer: customer.id, ...(target && target !== "self" ? { member: target } : {}) });
      const r = await fetch(`/api/entry/photo?${q}`, { method: "POST", body: blob, headers: { "Content-Type": "image/png" }, credentials: "same-origin" });
      const data = (await r.json().catch(() => null)) as { id?: string; code?: string } | null;
      if (!r.ok || !data?.id) { notify(errorText(lang as SiteLang, data?.code), true); return; }
      onCard(target && target !== "self"
        ? { ...customer, members: members.map((m) => (m.id === target ? { ...m, photo: data.id } : m)) }
        : { ...customer, photo: data.id }, t("enPhotoSaved"));
    } catch {
      notify(t("err_network"), true);
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  function takePhoto(target: string) {
    photoFor.current = target;
    setPhotoTarget(target);
    fileInput.current?.click();
  }
  async function removePhoto(target: string) {
    const q = new URLSearchParams({ business: business.id, customer: customer.id, ...(target !== "self" ? { member: target } : {}) });
    const r = await fetch(`/api/entry/photo?${q}`, { method: "DELETE", credentials: "same-origin" });
    if (!r.ok) { notify(t("err_generic"), true); return; }
    onCard(target !== "self" ? { ...customer, members: members.map((m) => (m.id === target ? { ...m, photo: null } : m)) } : { ...customer, photo: null }, "");
  }

  const people = who.length;
  const payGuests = Math.max(0, guests - st.guests);
  const enoughEntries = st.season || st.entries >= people;
  const canEnter = !busy && (people > 0 || guests > 0) && (st.season || st.entries > 0) && enoughEntries;
  const base = customer.dueDate && customer.dueDate >= today ? customer.dueDate : today;
  const toggle = (id: string) => setWho((w) => (w.includes(id) ? w.filter((x) => x !== id) : [...w, id]));
  const confirm = (key: string, run: () => void) => { if (sure !== key) { setSure(key); return; } run(); };

  return (
    <div className="en">
      <input ref={fileInput} type="file" accept="image/*" capture="user" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
      {todayCount !== null && <p className="en-today"><Users size={16} aria-hidden="true" />{t("enToday", { n: todayCount })}</p>}

      <div className={"en-verdict " + (valid ? "is-ok" : "is-bad")} role="status">
        <Face photo={customer.photo ?? null} name={String(customer.name ?? "")} size={88} />
        <div>
          <strong dir="auto">{customer.name}</strong>
          <span className="en-state">
            {st.season ? t("enValidUntil", { d: shortDate(customer.dueDate, today) })
              : st.entries ? t("enEntriesLeft", { n: st.entries })
              : customer.dueDate ? t("enEndedOn", { d: shortDate(customer.dueDate, today) }) : t("enNoMembership")}
          </span>
          <small>
            {[st.season && st.entries ? t("enEntriesLeft", { n: st.entries }) : "", st.guests ? t("enGuestsLeft", { n: st.guests }) : "",
              customer.lastEntry ? t("enLast", { t: new Date(customer.lastEntry.at).toLocaleString(lang === "he" ? "he-IL" : lang === "ar" ? "ar" : "en-GB", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }) }) : ""].filter(Boolean).join(" · ")}
          </small>
        </div>
      </div>

      <fieldset className="en-who">
        <legend className="sx-label">{t("enWho")}</legend>
        {[{ id: "self", name: String(customer.name ?? ""), photo: customer.photo ?? null, holder: true }, ...members.map((m) => ({ ...m, holder: false }))].map((m) => (
          <label key={m.id} className={"en-person" + (who.includes(m.id) ? " is-on" : "")}>
            <input type="checkbox" checked={who.includes(m.id)} onChange={() => toggle(m.id)} />
            <Face photo={m.photo} name={m.name} size={44} />
            <span dir="auto">{m.name}{m.holder && <small>{t("enHolder")}</small>}</span>
          </label>
        ))}
        <div className="en-guests">
          <span>{t("enGuests")}</span>
          <button type="button" className="icon-btn" aria-label="-" disabled={guests === 0} onClick={() => setGuests((g) => Math.max(0, g - 1))}><Minus size={16} /></button>
          <b aria-live="polite">{guests}</b>
          <button type="button" className="icon-btn" aria-label="+" disabled={guests >= GUESTS_MAX} onClick={() => setGuests((g) => g + 1)}><Plus size={16} /></button>
        </div>
        {payGuests > 0 && <small className="en-note">{t("enGuestsPaid", { n: payGuests })}</small>}
        {!enoughEntries && <small className="en-note is-bad">{t("err_entry_not_enough")}</small>}
      </fieldset>

      {again !== null ? (
        <div className="en-again" role="alert">
          <p>{t("enAgain", { n: again })}</p>
          <div className="smp-row">
            <button className="btn primary big" disabled={!!busy} onClick={() => letIn(true)}><Check size={18} />{t("enAgainYes")}</button>
            <button className="btn soft big" onClick={() => setAgain(null)}>{t("cancel")}</button>
          </div>
        </div>
      ) : (
        <button className="btn primary big sx-wide en-go" disabled={!canEnter} onClick={() => letIn(false)}>
          <DoorOpen size={20} />{busy === "enter" ? t("sending") : t("enLetIn", { n: people + guests })}
        </button>
      )}

      <details className="en-manage">
        <summary><ChevronDown size={16} aria-hidden="true" />{t("enManage")}</summary>

        <h2 className="sx-label">{t("enSeason")}</h2>
        <div className="appt-quick" role="group">
          {[[1, "enSeasonMonth"], [3, "enSeason3"], [12, "enSeasonYear"]].map(([m, key]) => (
            <button key={key} type="button" className="chip" aria-pressed={season === addMonths(base, m as number)} onClick={() => setSeason(addMonths(base, m as number))}>{t(key as string)}</button>
          ))}
          <input type="date" min={today} max={addDays(today, 3 * 365)} value={season} onChange={(e) => e.target.value && setSeason(e.target.value)} aria-label={t("libOtherDate")} />
        </div>
        <div className="smp-row">
          <button className="btn soft" disabled={!!busy || !season} onClick={() => confirm("season", () => act("due_set", "season", { date: season }, () => t("enSeasonSaved", { d: shortDate(season) })))}>
            <Check size={16} />{busy === "season" ? t("sending") : sure === "season" ? t("smpSure") : t("enSeasonSave", { d: shortDate(season) })}
          </button>
          {customer.dueDate && (
            <button className="btn soft" disabled={!!busy} onClick={() => confirm("end", () => act("due_clear", "end", {}, () => t("saved")))}>
              {sure === "end" ? t("smpSure") : t("enSeasonEnd")}
            </button>
          )}
        </div>

        <h2 className="sx-label">{t("enEntriesSell")}</h2>
        <div className="smp-row">
          <label className="smp-field"><span>{t("smpEntries")}</span>
            <input type="number" inputMode="numeric" min={1} max={100} value={entries} onChange={(e) => setEntries(e.target.value)} /></label>
          <button className="btn soft" disabled={!!busy || !(Number(entries) >= 1)} onClick={() => confirm("sell", () => act("pass_sell", "sell", { count: Number(entries) }, (c) => t("smpPassSold", { n: c.passLeft ?? 0 })))}>
            <Plus size={16} />{sure === "sell" ? t("smpSure") : t("smpSell", { n: Number(entries) || 0 })}
          </button>
        </div>
        {(business.pass_days ?? 90) > 0 && <small className="muted">{t("smpPassValid", { d: shortDate(addDays(today, business.pass_days ?? 90)) })}</small>}

        <h2 className="sx-label">{t("enGuestsSell")}</h2>
        <div className="smp-row">
          <label className="smp-field"><span>{t("enGuests")}</span>
            <input type="number" inputMode="numeric" min={1} max={GUESTS_MAX} value={guestAdd} onChange={(e) => setGuestAdd(e.target.value)} /></label>
          <button className="btn soft" disabled={!!busy || !(Number(guestAdd) >= 1)} onClick={() => confirm("guests", () => act("guest_add", "guests", { count: Number(guestAdd) }, (c) => t("enGuestsAdded", { n: c.guestsLeft ?? 0 })))}>
            <Plus size={16} />{sure === "guests" ? t("smpSure") : t("enAdd", { n: Number(guestAdd) || 0 })}
          </button>
        </div>

        <h2 className="sx-label">{t("enFamily")}</h2>
        <ul className="en-family">
          {[{ id: "self", name: String(customer.name ?? ""), photo: customer.photo ?? null }, ...members].map((m) => (
            <li key={m.id}>
              <Face photo={m.photo} name={m.name} size={40} />
              <span dir="auto">{m.name}{m.id === "self" && <small>{t("enHolder")}</small>}</span>
              <button type="button" className="btn soft small" disabled={!!busy} onClick={() => takePhoto(m.id)}>
                <Camera size={15} />{busy === "photo" && photoTarget === m.id ? t("sending") : m.photo ? t("enPhotoChange") : t("enPhotoAdd")}
              </button>
              {m.photo && <button type="button" className="icon-btn" aria-label={t("enPhotoRemove")} title={t("enPhotoRemove")} onClick={() => removePhoto(m.id)}><Trash2 size={15} /></button>}
              {m.id !== "self" && (
                <button type="button" className="icon-btn" aria-label={t("enMemberRemove", { name: m.name })} title={t("enMemberRemove", { name: m.name })}
                  onClick={() => confirm("rm" + m.id, () => member("en_member_remove", { member: m.id }))}>
                  {sure === "rm" + m.id ? <Check size={15} /> : <Minus size={15} />}
                </button>
              )}
            </li>
          ))}
        </ul>
        <form className="smp-row" onSubmit={(e) => { e.preventDefault(); if (memberName.trim()) member("en_member_add", { name: memberName.trim() }); }}>
          <label className="smp-field"><span>{t("enMemberName")}</span><input value={memberName} maxLength={60} onChange={(e) => setMemberName(e.target.value)} dir="auto" /></label>
          <button className="btn soft" disabled={!!busy || !memberName.trim()}><UserPlus size={16} />{t("enMemberAdd")}</button>
        </form>
      </details>
    </div>
  );
}
