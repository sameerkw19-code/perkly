"use client";
// One lead's follow-up in the lead center: its status, and Perkly's notes (saved on the server, admins only).
import { useState } from "react";
import { post } from "../../../lib/api";
import { STATUSES, STATUS_LABEL, type LeadStatus } from "../../../lib/leads";

export function LeadStatusSelect({ id, status, label }: { id: string; status: string; label: string }) {
  const [value, setValue] = useState(status);
  const [state, setState] = useState<"" | "saving" | "saved" | "error">("");
  async function change(next: string) {
    const before = value;
    setValue(next);
    setState("saving");
    const r = await post("/api/admin/leads", { id, status: next });
    if (r.ok) setState("saved");
    else { setValue(before); setState("error"); }
  }
  return (
    <span className="lead-status">
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value)} className={"lead-st lead-st-" + value} disabled={state === "saving"}>
        {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s as LeadStatus]}</option>)}
      </select>
      <span className="sr-only" role="status">{state === "saved" ? "נשמר" : state === "error" ? "לא נשמר" : ""}</span>
      {state === "error" && <small className="lead-err">לא נשמר, נסו שוב</small>}
    </span>
  );
}

export function LeadNotes({ id, notes }: { id: string; notes: string | null }) {
  const [text, setText] = useState(notes ?? "");
  const [saved, setSaved] = useState(notes ?? "");
  const [state, setState] = useState<"" | "saving" | "saved" | "error">("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState("saving");
    const r = await post("/api/admin/leads", { id, notes: text });
    if (r.ok) { setSaved(text); setState("saved"); } else setState("error");
  }
  return (
    <form className="lead-notes" onSubmit={save}>
      <label>הערות שלנו
        <textarea value={text} maxLength={2000} rows={3} onChange={(e) => { setText(e.target.value); setState(""); }} dir="auto" />
      </label>
      <span className="lead-notes-row">
        <button className="btn soft small" disabled={state === "saving" || text === saved}>{state === "saving" ? "שומר…" : "שמירת ההערה"}</button>
        <span role="status" className="muted">{state === "saved" ? "נשמר" : state === "error" ? "לא נשמר, נסו שוב" : ""}</span>
      </span>
    </form>
  );
}
