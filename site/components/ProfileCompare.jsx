"use client";
import Link from "next/link";
import { useState } from "react";
import Split from "./Split.jsx";
import Search from "./Search.jsx";
import SaveButton from "./SaveButton.jsx";
import { ink, fl } from "../lib/ids.js";
import { verdict, satPct, rgbOf } from "../lib/words.js";

// Same-brand comparisons on a Color Profile: the store strip, the colors it is most often
// compared with, and a search box for any color at all.
export default function ProfileCompare({ c, strip, compare }) {
  const first = compare[0] || strip.find((s) => s.code !== c.code);
  const [o, setO] = useState(first);
  if (!o) return null;
  const pick = (x) => { setO(x); document.getElementById("cmpsplit")?.scrollIntoView({ block: "center", behavior: "smooth" }); };
  const rows = [["LRV", fl(c.lrv), fl(o.lrv)], ["Saturation", satPct(c.hex) + "%", satPct(o.hex) + "%"], ["RGB", rgbOf(c.hex).join(", "), rgbOf(o.hex).join(", ")], ["Hex", c.hex.toUpperCase(), o.hex.toUpperCase()]];
  return (
    <>
      <div className="two">
        {strip.length > 1 && (
          <div>
            <span className="lab">Color strip</span>
            <div className="strip">
              {strip.map((s) => (
                <div key={s.code} className="saverow">
                  <button type="button" disabled={s.code === c.code} aria-pressed={s.code === o.code} onClick={() => pick(s)} style={{ background: s.hex, color: ink(s.hex) }}>
                    <b>{s.n}</b><span>{s.code === c.code ? "This color · " : ""}LRV {fl(s.lrv)}</span>
                  </button>
                  <SaveButton c={{ ...s, brandKey: s.brandKey || c.brandKey, brand: s.brand || c.brand }} className="inline" />
                </div>
              ))}
            </div>
          </div>
        )}
        <div>
          <span className="lab">Often compared</span>
          {compare.map((p) => (
            <div key={p.code} className="saverow">
              <button type="button" className="rv" aria-pressed={p.code === o.code} onClick={() => pick(p)}>
                <span className="pr"><span style={{ background: c.hex }} /><span style={{ background: p.hex }} /></span>
                <span><b>{p.n}</b><em>{p.diff.length ? p.diff.join(", ") : "very close"}</em></span>
                <em>LRV {fl(p.lrv)}</em>
              </button>
              <SaveButton c={{ ...p, brandKey: p.brandKey || c.brandKey, brand: p.brand || c.brand }} className="inline" />
            </div>
          ))}
          <div style={{ marginTop: 22 }}>
            <Search placeholder="Any color" onPick={pick} exclude={[c.id]} />
          </div>
        </div>
      </div>
      <div id="cmpsplit" style={{ marginTop: 40 }}><Split a={c} b={o} /></div>
      <div className="vd">
        <p className="verdict" aria-live="polite">{verdict(c, o)}</p>
        <div>
          <table className="cmp">
            <thead><tr><th></th><th>{c.n}</th><th>{o.n}</th></tr></thead>
            <tbody>{rows.map(([k, a, b]) => <tr key={k}><th>{k}</th><td>{a}</td><td>{b}</td></tr>)}</tbody>
          </table>
          <div className="cta" style={{ marginTop: 18 }}>
            <Link className="btn sm" href={`/compare/${c.id}-vs-${o.id}`}>See full comparison</Link>
            <Link className="btn sm o" href={`/${o.brandKey || c.brandKey}/${o.slug}`}>See {o.n}</Link>
            <SaveButton c={{ ...o, brandKey: o.brandKey || c.brandKey, brand: o.brand || c.brand }} className="inline" />
          </div>
        </div>
      </div>
    </>
  );
}
