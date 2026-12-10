"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { loadIndex } from "../lib/index-client.js";
import { suggest } from "../lib/suggest.js";
import { swatchOf, toggleSaved, reorderSaved, isSaved } from "../lib/saved.js";

// The recommendation engine's colors (lib/suggest.js), laid into the palette itself (weave) rather
// than in a box of their own: each sits in the spot it would fill, as a ghost of a paint chip. The
// drawer (Tray) and the full My Palette page both use these, so they look and act the same.

// The suggestions for this palette, worked out again whenever it changes. Off: none.
export function usePaletteIdeas(saved, on) {
  const [ideas, setIdeas] = useState([]);
  const key = saved.map((c) => c.id).join(",");
  useEffect(() => {
    if (!on || !saved.length) { setIdeas([]); return; }
    let live = true;
    loadIndex().then((ix) => { if (live) setIdeas(suggest(saved, ix)); }).catch(() => {});
    return () => { live = false; };
  }, [key, on]); // eslint-disable-line react-hooks/exhaustive-deps
  const have = new Set(saved.map((c) => c.id));
  return on ? ideas.filter((s) => !have.has(s.c.id)) : [];
}

// A suggested color: the same paint chip as a saved one, drawn as not yet added. A dashed edge
// that slowly breathes, the reason as a pill on the color, the round + to add it. Added, it turns
// solid where it stands and stays in that spot in the palette (at = its place among the saved).
export function GhostChip({ s, at, saved, i = 0 }) {
  const [land, setLand] = useState(false);
  const add = (e) => {
    e.preventDefault(); e.stopPropagation();
    const sw = swatchOf(s.c); if (!sw) return;
    setLand(true);
    setTimeout(() => {
      if (isSaved(sw.id)) return;
      const r = toggleSaved(sw);
      if (r === "full") { setLand(false); window.dispatchEvent(new CustomEvent("prizmio:full")); return; }
      const ids = saved.map((c) => c.id).filter((id) => id !== sw.id); ids.splice(at, 0, sw.id); reorderSaved(ids);
    }, 260);
  };
  return (
    <div className="chip ghost" data-land={land || undefined} style={{ "--i": i }} title={s.why}>
      <Link className="face" href={`/${s.c.brandKey}/${s.c.slug}`} style={{ "--c": s.c.hex }} aria-label={`${s.c.n}, ${s.c.brand}. Suggested, ${s.tag}: ${s.why}`}>
        <span className="gtag">{s.tag}</span>
      </Link>
      <div className="lbl"><b>{s.c.n}</b><span>{s.c.brand}</span></div>
      <button type="button" className="gadd" onClick={add} aria-label={`Add ${s.c.n} to My Palette, here`}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M12 5.5v13M5.5 12h13" /></svg>
      </button>
    </div>
  );
}
