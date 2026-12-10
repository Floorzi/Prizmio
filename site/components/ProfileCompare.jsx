"use client";
import Link from "next/link";
import { useState } from "react";
import Split from "./Split.jsx";
import Search from "./Search.jsx";
import SaveButton from "./SaveButton.jsx";
import MatchList from "./MatchList.jsx";
import { ink, fl } from "../lib/ids.js";

// The Compare section of a Color Profile, in the owner's order (2026-12-10):
//   Color strip: the brand's own lighter and darker neighbours.
//   Closest matches: the slider (Swatch / Room) showing the color picked, the closest-match line,
//   the brand bar, the five closest, Compare any color, See all closest matches.
// Any color tapped in the list, the search or the strip goes into the slider and scrolls up to it.
export default function ProfileCompare({ c, strip, lists, first, lead }) {
  const [o, setO] = useState(first);
  if (!o) return null;
  const pick = (x) => { setO(x); document.getElementById("cmpsplit")?.scrollIntoView({ block: "center", behavior: "smooth" }); };
  return (
    <>
      {strip.length > 1 && (
        <>
          <h3 className="sub title">Color strip</h3>
          <div className="strip cmpstrip">
            {strip.map((s) => (
              <div key={s.code} className="saverow">
                <button type="button" disabled={s.code === c.code} aria-pressed={s.code === o.code} onClick={() => pick(s)} style={{ background: s.hex, color: ink(s.hex) }}>
                  <b>{s.n}</b><span>{s.code === c.code ? "This color · " : ""}LRV {fl(s.lrv)}</span>
                </button>
                <SaveButton c={{ ...s, brandKey: s.brandKey || c.brandKey, brand: s.brand || c.brand }} className="inline" />
              </div>
            ))}
          </div>
        </>
      )}
      <h3 className="sub title">Closest matches</h3>
      <div id="cmpsplit"><Split a={c} b={o} /></div>
      {lead && <p className="lead cmplead">{lead}</p>}
      <MatchList c={c} lists={lists} limit={5} onPick={pick} selected={o.id} />
      <div className="cmpsearch"><Search placeholder="Compare any color" onPick={pick} exclude={[c.id]} /></div>
      <Link className="tlink cmpall" href={`/match/${c.id}`}>See all closest matches</Link>
    </>
  );
}
