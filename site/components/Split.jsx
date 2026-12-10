"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ink, idOf } from "../lib/ids.js";
import { ROOMS, roomSrc } from "../lib/rooms.js";
import SaveButton from "./SaveButton.jsx";
import { featuredSpecs } from "../lib/specs.js";

// Two colors on one surface with a divider you drag, always in the room scene's 3:2 shape (so Room
// shows the whole scene) and never taller than the screen allows. A tap on either side (not a drag, and not
// on the divider's knob) opens that color's page at the top; if it is the page already open, it
// scrolls back to the top. Under it, Swatch / Room switches the two colors between flat swatches
// and the living room scene painted in each. `see` adds "See [color]" and a + at the foot of each side; `aside` sits beside Swatch / Room.
export default function Split({ a, b, height, label = true, see = false, aside = null }) {
  const [s, setS] = useState(50), [view, setView] = useState("Swatch");
  const room = (x) => `url(${roomSrc({ id: x.id || idOf(x) }, ROOMS[0])})`;
  const router = useRouter(), path = usePathname(), press = useRef(null);
  // each side's label: the featured specs format (lib/specs.js), brand, name, LRV, Saturation, RGB, Hex
  const specs = (x) => <div className="nm pinfo"><p>{x.brand}</p><h3 className="disp">{x.n}</h3><dl>{featuredSpecs(x).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>;
  const hrefOf = (x) => x.href || (x.slug && (x.brandKey || a.brandKey) ? `/${x.brandKey || a.brandKey}/${x.slug}` : null);
  const down = (e) => { press.current = { x: e.clientX, y: e.clientY, t: performance.now(), was: s }; };
  const up = (e) => {
    const p = press.current; press.current = null;
    if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6 || performance.now() - p.t > 450) return; // a drag
    const r = e.currentTarget.getBoundingClientRect(), seam = r.left + (r.width * p.was) / 100;
    setS(p.was); // a tap is not a move of the divider
    if (Math.abs(e.clientX - seam) < 26) return; // on the knob
    const href = hrefOf(e.clientX < seam ? a : b);
    if (!href) return;
    if (href === path) window.scrollTo({ top: 0, behavior: "smooth" }); else router.push(href);
  };
  return (
    <div className="splitw">
    <div className={"split" + (view === "Room" ? " room" : "") + (see ? " seeing" : "")} style={{ "--s": s + "%", "--ca": a.hex, "--cb": b.hex, "--ia": ink(a.hex), "--ib": ink(b.hex), ...(view === "Room" ? { "--ra": room(a), "--rb": room(b) } : {}) }}>
      <div className="a">{label && specs(a)}</div>
      <div className="b">{label && specs(b)}</div>
      <div className="seam" />
      <div className="knob"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 7-5 5 5 5M15 7l5 5-5 5" /></svg></div>
      <input type="range" min="0" max="100" value={s} onChange={(e) => setS(+e.target.value)} onPointerDown={down} onPointerUp={up} onPointerCancel={() => { press.current = null; }}
        aria-label={`Move the divider between ${a.n} and ${b.n}. Tap a side to open that color.`} />
      {see && (
        // "See [color]" and its + at the foot of each side, cut at the divider like the colors themselves
        <>
          <div className="ssee ssee-a"><Link href={hrefOf(a) || "#"}>See {a.n}</Link><SaveButton c={a} className="inline" /></div>
          <div className="ssee ssee-b"><Link href={hrefOf(b) || "#"}>See {b.n}</Link><SaveButton c={b} className="inline" /></div>
        </>
      )}
    </div>
    <div className="splitbar">
      <div className="seg" role="group" aria-label="Show as">
        {["Swatch", "Room"].map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{v}</button>)}
      </div>
      {aside}
    </div>
    </div>
  );
}
