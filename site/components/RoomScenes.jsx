"use client";
import { useEffect, useRef, useState } from "react";
import { ROOMS, roomSrc } from "../lib/rooms.js";

// In a Room: the color painted into each room scene. Swipe the scenes (or tap their names) to
// move between them; the names sit under the picture and the one in view is lit.
export default function RoomScenes({ c }) {
  const track = useRef(null), [at, setAt] = useState(0);
  useEffect(() => {
    const t = track.current; if (!t) return;
    const on = () => setAt(Math.round(t.scrollLeft / Math.max(1, t.clientWidth)));
    t.addEventListener("scroll", on, { passive: true });
    return () => t.removeEventListener("scroll", on);
  }, []);
  const go = (k) => track.current?.scrollTo({ left: k * track.current.clientWidth, behavior: "smooth" });
  return (
    <div className="rooms">
      <div className="rooms-track" ref={track}>
        {ROOMS.map((r) => (
          <figure key={r.key} className="rooms-slide">
            <img src={roomSrc(c, r)} alt={`${c.n} ${c.code} by ${c.brand} paint color in a ${r.name.toLowerCase()}`} width="1280" height="853" loading="lazy" decoding="async" style={{ background: c.hex }} />
          </figure>
        ))}
      </div>
      <div className="seg" role="tablist" aria-label="Room">
        {ROOMS.map((r, k) => <button key={r.key} type="button" role="tab" aria-selected={k === at} aria-pressed={k === at} onClick={() => go(k)}>{r.name}</button>)}
      </div>
    </div>
  );
}
