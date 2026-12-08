"use client";
import { useState } from "react";
import { ink, fl } from "../lib/ids.js";

// Two colors on one surface with a divider you drag.
export default function Split({ a, b, height, label = true }) {
  const [s, setS] = useState(50);
  return (
    <div className="split" style={{ "--s": s + "%", "--ca": a.hex, "--cb": b.hex, "--ia": ink(a.hex), "--ib": ink(b.hex), height }}>
      <div className="a">{label && <div className="nm disp">{a.n}<small>{[a.brand, a.code, a.lrv == null ? "" : "LRV " + fl(a.lrv)].filter(Boolean).join(" · ")}</small></div>}</div>
      <div className="b">{label && <div className="nm disp">{b.n}<small>{[b.brand, b.code, b.lrv == null ? "" : "LRV " + fl(b.lrv)].filter(Boolean).join(" · ")}</small></div>}</div>
      <div className="seam" />
      <div className="knob"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 7-5 5 5 5M15 7l5 5-5 5" /></svg></div>
      <input type="range" min="0" max="100" value={s} onChange={(e) => setS(+e.target.value)} aria-label={`Move the divider between ${a.n} and ${b.n}`} />
    </div>
  );
}
