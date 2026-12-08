"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Search from "./Search.jsx";
import { ink } from "../lib/ids.js";

// Picks the colors for a tool, then opens that answer's own address.
//   compare: two to four colors   match, palette: one color
export default function Builder({ mode, start = [], focus }) {
  const router = useRouter();
  const max = mode === "compare" ? 4 : 1, min = mode === "compare" ? 2 : 1;
  const [cs, setCs] = useState(start), [busy, setBusy] = useState(false);
  const go = (list) => { setBusy(true); router.push(mode === "compare" ? `/compare/${list.map((c) => c.id).join("-vs-")}` : `/${mode}/${list[0].id}`); };
  const add = (c) => { const next = [...cs, c].slice(0, max); setCs(next); if (max === 1) go(next); };
  const why = cs.length < min ? (cs.length ? "Add one more color to compare" : "Add two colors to compare") : "";
  if (max === 1) return <Search autoFocus={focus} placeholder="Search a color name or number" onPick={add} />;
  return (
    <>
      <div className="slots">
        {Array.from({ length: Math.max(2, Math.min(max, cs.length + 1)) }, (_, i) => cs[i]
          ? <div key={cs[i].id} className="slot full" style={{ "--c": cs[i].hex, "--i": ink(cs[i].hex) }}><button type="button" aria-label={`Remove ${cs[i].n}`} onClick={() => setCs(cs.filter((_, k) => k !== i))}>×</button>{cs[i].n}<small>{cs[i].brand} · {cs[i].code}</small></div>
          : <div key={i} className="slot"><small>{i < 2 ? `Color ${i + 1}` : "Add another"}</small></div>)}
      </div>
      {cs.length < max && <Search placeholder={cs.length ? "Add another color" : "Search a color name or number"} onPick={add} exclude={cs.map((c) => c.id)} />}
      <div className="cta" style={{ alignItems: "center" }}>
        <button type="button" className="btn" disabled={!!why || busy} style={why ? { opacity: 0.45, cursor: "not-allowed" } : undefined} onClick={() => go(cs)}>{busy ? "Opening" : "Compare"}</button>
        {why && <span className="small">{why}</span>}
      </div>
    </>
  );
}
