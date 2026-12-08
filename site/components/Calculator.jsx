"use client";
import { useState } from "react";

const wallA = (r) => Math.max(0, 2 * (r.l + r.w) * r.h - r.doors * 20 - r.wins * 15) + (r.ceil ? r.l * r.w : 0);
const trimA = (r) => (r.trim ? r.l + r.w + r.doors * 6 + r.wins * 5 : 0);

// Paint quantity: 350 square feet per gallon; doors and windows are left out.
export default function Calculator() {
  const [rooms, setRooms] = useState([{ l: 14, w: 12, h: 8, coats: 2, ceil: false, doors: 1, wins: 2, trim: false }]);
  const up = (i, patch) => setRooms((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  let wall = 0, trim = 0;
  rooms.forEach((r) => { wall += wallA(r) * r.coats; trim += trimA(r) * r.coats; });
  const g = Math.ceil(wall / 350), q = Math.ceil((trim / 350) * 4);
  const fld = (i, r, f, lab) => (<label className="fi" key={f}><span>{lab}</span><input type="number" inputMode="decimal" min="1" value={r[f]} onChange={(e) => up(i, { [f]: Math.max(0, +e.target.value || 0) })} /></label>);
  const ctr = (i, r, k, lab) => (
    <span className="ct" key={k}>
      <button type="button" aria-label={`Fewer ${lab}`} onClick={() => up(i, { [k]: Math.max(0, r[k] - 1) })}>−</button>
      <span>{r[k]} {r[k] === 1 ? lab.slice(0, -1) : lab}</span>
      <button type="button" aria-label={`More ${lab}`} onClick={() => up(i, { [k]: r[k] + 1 })}>+</button>
    </span>
  );
  return (
    <div className="calc">
      <div>
        {rooms.map((r, i) => (
          <div className="room" key={i}>
            <b>Room {i + 1}</b>
            {fld(i, r, "l", "Length ft")}{fld(i, r, "w", "Width ft")}{fld(i, r, "h", "Height ft")}{fld(i, r, "coats", "Coats")}
            {ctr(i, r, "doors", "doors")}{ctr(i, r, "wins", "windows")}
            <button type="button" className="tg" aria-pressed={r.ceil} onClick={() => up(i, { ceil: !r.ceil })}>Ceiling</button>
            <button type="button" className="tg" aria-pressed={r.trim} onClick={() => up(i, { trim: !r.trim })}>Trim</button>
            {rooms.length > 1 && <button type="button" className="tg" onClick={() => setRooms((rs) => rs.filter((_, k) => k !== i))}>Remove</button>}
          </div>
        ))}
        <button type="button" className="tg" style={{ marginTop: 14 }} onClick={() => setRooms((rs) => [...rs, { ...rs[rs.length - 1] }])}>Add a room</button>
      </div>
      <div className="tot" aria-live="polite">
        <span className="lab">You need about</span>
        <div className="bignum disp">{g} gal</div>
        <p className="mut">{q ? `Plus ${q} ${q === 1 ? "quart" : "quarts"} of trim paint. ` : ""}Based on 350 sq ft per gallon. Doors and windows are left out.</p>
      </div>
    </div>
  );
}
