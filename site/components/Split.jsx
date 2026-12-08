"use client";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ink, fl } from "../lib/ids.js";

// Two colors on one surface with a divider you drag. A tap on either side (not a drag, and not
// on the divider's knob) opens that color's page at the top; if it is the page already open, it
// scrolls back to the top.
export default function Split({ a, b, height, label = true }) {
  const [s, setS] = useState(50);
  const router = useRouter(), path = usePathname(), press = useRef(null);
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
    <div className="split" style={{ "--s": s + "%", "--ca": a.hex, "--cb": b.hex, "--ia": ink(a.hex), "--ib": ink(b.hex), height }}>
      <div className="a">{label && <div className="nm disp">{a.n}<small>{[a.brand, a.code, a.lrv == null ? "" : "LRV " + fl(a.lrv)].filter(Boolean).join(" · ")}</small></div>}</div>
      <div className="b">{label && <div className="nm disp">{b.n}<small>{[b.brand, b.code, b.lrv == null ? "" : "LRV " + fl(b.lrv)].filter(Boolean).join(" · ")}</small></div>}</div>
      <div className="seam" />
      <div className="knob"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 7-5 5 5 5M15 7l5 5-5 5" /></svg></div>
      <input type="range" min="0" max="100" value={s} onChange={(e) => setS(+e.target.value)} onPointerDown={down} onPointerUp={up} onPointerCancel={() => { press.current = null; }}
        aria-label={`Move the divider between ${a.n} and ${b.n}. Tap a side to open that color.`} />
    </div>
  );
}
