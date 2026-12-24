"use client";
// The hall map of an Evently event: the sections in their places, each seat of a seated section as a dot (rows
// lettered on the side), the stage when there is no picture, and the hall's picture behind when there is one.
// The buyer picks seats; the organizer picks seats to hold back, or a section to move. Drawn in one SVG of 160×100.
import { useState } from "react";
import { money } from "../lib/evently";

export type MapSection = { id: string; name: string; kind: "ga" | "seats"; price: number; color: string; rows: number | null; per_row: number | null; x: number; y: number; w: number; h: number; left?: number };
export type MapSeat = { id: string; section: string; row_label: string; seat_no: number; ri: number; si: number; state: "free" | "blocked" | "taken" };

const VW = 160;
const VH = 100;

/** A seat's place in the drawing: the center of its cell inside its section, and the dot's radius. */
function spot(sec: MapSection, ri: number, si: number) {
  const x = (sec.x / 100) * VW, y = (sec.y / 100) * VH, w = (sec.w / 100) * VW, h = (sec.h / 100) * VH;
  const lab = Math.min(4, w * 0.06);
  const cw = (w - lab) / (sec.per_row || 1);
  const ch = (h - 4) / (sec.rows || 1);
  return { cx: x + lab + (si + 0.5) * cw, cy: y + 4 + (ri + 0.5) * ch, r: Math.max(0.45, Math.min(cw, ch) * 0.36), lx: x + lab / 2 };
}

export function EventMap({ sections, seats, picture, lang, picked, onSeat, onSection, stage, mode, selectedSection }: {
  sections: MapSection[]; seats: MapSeat[]; picture: string | null; lang: string;
  /** Seats chosen now (to buy, or to hold back). */
  picked: Set<string>;
  onSeat?: (seat: MapSeat, section: MapSection) => void;
  onSection?: (section: MapSection) => void;
  stage: string;
  /** "buy": only free seats can be picked; "admin": any seat not sold (to hold back or release). */
  mode: "buy" | "admin";
  selectedSection?: string | null;
}) {
  const [zoom, setZoom] = useState(1);
  const many = seats.length > 300;
  const word = (he: string, ar: string, en: string) => (lang === "ar" ? ar : lang === "en" ? en : he);
  return (
    <div className="evm">
      {many && (
        <div className="evm-zoom" role="group" aria-label={word("גודל המפה", "حجم الخريطة", "Map size")}>
          <button type="button" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} aria-label={word("הקטנה", "تصغير", "Zoom out")}>−</button>
          <button type="button" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} disabled={zoom >= 4} aria-label={word("הגדלה", "تكبير", "Zoom in")}>+</button>
        </div>
      )}
      <div className="evm-scroll" dir="ltr">
        <svg viewBox={`0 0 ${VW} ${VH}`} style={{ width: `${zoom * 100}%` }} role="img" aria-label={word("מפת האולם", "خريطة القاعة", "Hall map")}>
          <rect x="0" y="0" width={VW} height={VH} rx="3" className="evm-floor" />
          {picture && <image href={picture} x="0" y="0" width={VW} height={VH} preserveAspectRatio="xMidYMid meet" opacity="0.55" />}
          {!picture && (
            <g aria-hidden="true">
              <rect x={VW * 0.25} y="2" width={VW * 0.5} height="7" rx="2" className="evm-stage" />
              <text x={VW / 2} y="6.9" textAnchor="middle" className="evm-stage-text">{stage}</text>
            </g>
          )}
          {sections.map((sec) => {
            const x = (sec.x / 100) * VW, y = (sec.y / 100) * VH, w = (sec.w / 100) * VW, h = (sec.h / 100) * VH;
            const mine = seats.filter((s) => s.section === sec.id);
            const soldOut = sec.kind === "ga" ? sec.left === 0 : false;
            const rows = [...new Set(mine.map((s) => s.ri))];
            return (
              <g key={sec.id} className={"evm-sec" + (selectedSection === sec.id ? " is-sel" : "") + (soldOut ? " is-out" : "")}>
                <rect x={x} y={y} width={w} height={h} rx="1.6" fill={sec.color} fillOpacity={sec.kind === "ga" ? 0.28 : 0.1} stroke={sec.color} strokeWidth={selectedSection === sec.id ? 0.8 : 0.35}
                  onClick={onSection ? () => onSection(sec) : undefined} style={onSection ? { cursor: "pointer" } : undefined} />
                <text x={x + w / 2} y={sec.kind === "ga" ? y + h / 2 + 1 : y + 3} textAnchor="middle" className="evm-sec-name" style={{ fontSize: Math.min(3.2, Math.max(1.6, w / 14)) }}>
                  {sec.name}{sec.kind === "ga" ? ` · ${money(sec.price, lang)}` : ""}
                </text>
                {sec.kind === "seats" && rows.map((ri) => {
                  const first = mine.find((s) => s.ri === ri)!;
                  const p = spot(sec, ri, 0);
                  return <text key={ri} x={p.lx} y={p.cy + 0.6} textAnchor="middle" className="evm-row" style={{ fontSize: Math.min(2, p.r * 2.2) }}>{first.row_label}</text>;
                })}
                {sec.kind === "seats" && mine.map((s) => {
                  const p = spot(sec, s.ri, s.si);
                  const on = picked.has(s.id);
                  const can = mode === "buy" ? s.state === "free" : s.state !== "taken";
                  const label = `${sec.name} · ${word("שורה", "صف", "Row")} ${s.row_label} · ${word("כיסא", "مقعد", "Seat")} ${s.seat_no}${s.state === "taken" ? " · " + word("תפוס", "محجوز", "taken") : s.state === "blocked" ? " · " + word("לא למכירה", "غير متاح", "held back") : ""}`;
                  return (
                    <circle key={s.id} cx={p.cx} cy={p.cy} r={p.r}
                      className={"evm-seat is-" + s.state + (on ? " is-on" : "")}
                      style={{ fill: on ? undefined : s.state === "free" ? sec.color : undefined }}
                      role={can && onSeat ? "checkbox" : undefined} aria-checked={can && onSeat ? on : undefined} aria-label={label}
                      tabIndex={can && onSeat && !many ? 0 : undefined}
                      onClick={can && onSeat ? () => onSeat(s, sec) : undefined}
                      onKeyDown={can && onSeat ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSeat(s, sec); } } : undefined}>
                      <title>{label}</title>
                    </circle>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="evm-legend" aria-hidden="true">
        <li><i className="evm-dot is-free" />{word("פנוי", "متاح", "Available")}</li>
        <li><i className="evm-dot is-on" />{mode === "buy" ? word("הבחירה שלך", "اختيارك", "Your pick") : word("נבחר", "مختار", "Selected")}</li>
        <li><i className="evm-dot is-taken" />{word("תפוס", "محجوز", "Taken")}</li>
        {mode === "admin" && <li><i className="evm-dot is-blocked" />{word("לא למכירה", "غير متاح", "Held back")}</li>}
      </ul>
    </div>
  );
}
