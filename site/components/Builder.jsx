"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import Search from "./Search.jsx";
import { Code } from "./Code.jsx";

// Picks the colors for a tool, then opens that answer's own address.
//   compare: two to four colors   match, palette: one color
// Compare shows its colors as the site's paint chips, in a grid that ends in the dashed + chip
// (the same as My Palette); the + chip takes you to the search to add one. The Compare button
// appears once the set differs from the page's own.
export default function Builder({ mode, start = [], focus }) {
  const router = useRouter(), box = useRef(null);
  const max = mode === "compare" ? 4 : 1, min = mode === "compare" ? 2 : 1;
  const [cs, setCs] = useState(start), [busy, setBusy] = useState(false);
  const go = (list) => { setBusy(true); router.push(mode === "compare" ? `/compare/${list.map((c) => c.id).join("-vs-")}` : `/${mode}/${list[0].id}`); };
  const add = (c) => { const next = [...cs, c].slice(0, max); setCs(next); if (max === 1) go(next); };
  if (max === 1) return <Search autoFocus={focus} placeholder="Search colors" onPick={add} />;
  const same = start.length > 0 && cs.length === start.length && cs.every((c, i) => c.id === start[i].id);
  const why = cs.length < min ? (cs.length ? "Add one more" : "Add two colors") : "";
  const toSearch = () => { const i = box.current?.querySelector("input"); if (i) { i.scrollIntoView({ behavior: "smooth", block: "center" }); i.focus({ preventScroll: true }); } };
  return (
    <div className="build" ref={box}>
      {cs.length < max && <Search placeholder={cs.length ? "Add a color" : "Search colors"} onPick={add} exclude={cs.map((c) => c.id)} />}
      <ol className="chipgrid">
        {cs.map((c) => (
          <li key={c.id} className="chip">
            <span className="face" style={{ "--c": c.hex }} />
            <div className="lbl"><b>{c.n}</b><span>{c.brand}{c.code && <> · <Code>{c.code}</Code></>}</span></div>
            <button type="button" className="trayx" onClick={() => setCs(cs.filter((x) => x.id !== c.id))} aria-label={`Remove ${c.n}`}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg>
            </button>
          </li>
        ))}
        {cs.length < max && <li><button type="button" className="addchip" onClick={toSearch} aria-label="Add a color to compare"><i /></button></li>}
      </ol>
      {!same && (
        <div className="cta" style={{ alignItems: "center" }}>
          <button type="button" className="btn" disabled={!!why || busy} style={why ? { opacity: 0.45, cursor: "not-allowed" } : undefined} onClick={() => go(cs)}>{busy ? "Opening" : "Compare"}</button>
          {why && <span className="small">{why}</span>}
        </div>
      )}
    </div>
  );
}
