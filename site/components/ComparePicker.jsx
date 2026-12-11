"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Search from "./Search.jsx";
import { Code } from "./Code.jsx";
import { ink } from "../lib/ids.js";
import { canonicalOrder } from "../app/compare/pairs.js";

// The Compare page's tool. First a search; the color picked then fills the left side of the
// screen, and the right side holds a second search with the colors most compared with it.
// Picking the second color opens the pair's own page.
export default function ComparePicker() {
  const router = useRouter();
  const [a, setA] = useState(null), [recs, setRecs] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!a) return;
    let live = true;
    setRecs(null);
    fetch(`/compare/suggest?id=${encodeURIComponent(a.id)}`).then((r) => r.json()).then((j) => { if (live) setRecs(Array.isArray(j) ? j : []); }).catch(() => live && setRecs([]));
    return () => { live = false; };
  }, [a]);
  const go = (b) => { setBusy(true); router.push(`/compare/${canonicalOrder([a, b]).map((c) => c.id).join("-vs-")}`); };

  if (!a) return (
    <div className="wrap tool">
      <h1 className="title" style={{ fontSize: "clamp(48px, 9vw, 150px)" }}>Compare Colors</h1>
      <Search placeholder="Search colors" onPick={setA} />
    </div>
  );
  return (
    <div className="cpick">
      <h1 className="sr">Compare Colors</h1>
      <div className="cpick-a wall" style={{ "--paint": a.hex, "--pink": ink(a.hex) }}>
        <button type="button" className="iconbtn cpick-x" onClick={() => setA(null)} aria-label={`Remove ${a.n}`}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg>
        </button>
        <h2 className="disp">{a.n}</h2>
        <p>{a.brand}{a.code && <> · <Code>{a.code}</Code></>}</p>
      </div>
      <div className="cpick-b">
        <Search placeholder="Second color" onPick={go} exclude={[a.id]} />
        <h3>Most Compared</h3>
        <ul>
          {recs ? recs.map((c) => (
            <li key={c.id}><button type="button" onClick={() => go(c)} disabled={busy}>
              <i style={{ background: c.hex }} />
              <span><b>{c.n}</b><small>{c.brand} · <Code>{c.code}</Code></small></span>
            </button></li>
          )) : Array.from({ length: 6 }, (_, i) => <li key={i} className="ghost" />)}
        </ul>
      </div>
    </div>
  );
}
