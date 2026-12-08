"use client";
import Link from "next/link";
import { useState } from "react";
import Split from "./Split.jsx";
import SaveButton from "./SaveButton.jsx";

// The closest colors in other brands, with the page color beside whichever one you point at.
export default function ProfileMatches({ c, matches }) {
  const [i, setI] = useState(0), m = matches[i];
  return (
    <div className="two">
      <Split a={c} b={m} height="clamp(240px, 30vw, 420px)" />
      <div>
        {matches.map((x, k) => (
          <div key={x.brandKey + x.code} className="mt" role="button" tabIndex={0} aria-pressed={k === i} onPointerEnter={(e) => e.pointerType === "mouse" && setI(k)} onClick={() => setI(k)} onKeyDown={(e) => e.key === "Enter" && setI(k)}>
            <i className="sw" style={{ background: x.hex }} />
            <span><Link className="nmlink" href={`/${x.brandKey}/${x.slug}`}><b>{x.n}</b></Link><small>{x.brand} · {x.code}</small></span>
            <span className="c3"><small>{x.label}</small><span className="bar"><u style={{ width: Math.max(8, 100 - x.dE * 30) + "%" }} /></span></span>
            <span className="ml"><a className="tlink" href={x.sample} target="_blank" rel="sponsored noopener">Sample</a><a className="tlink" href={x.shop} target="_blank" rel="sponsored noopener" aria-label={`Shop ${x.n} at ${x.store}`}>Shop</a><SaveButton c={x} className="inline" /></span>
          </div>
        ))}
        <div className="cta" style={{ marginTop: 20 }}>
          <Link className="btn sm" href={`/match/${c.id}`}>All matches for {c.n}</Link>
        </div>
      </div>
    </div>
  );
}
