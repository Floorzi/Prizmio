"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Code } from "./Code.jsx";
import { loadIndex, searchIndex } from "../lib/index-client.js";

// One search box used everywhere. With onPick it hands the color back; without, it opens the Color Profile.
export default function Search({ placeholder = "Search colors", onPick, autoFocus, up, exclude }) {
  const router = useRouter();
  const [q, setQ] = useState(""), [list, setList] = useState(null), [open, setOpen] = useState(false), [cur, setCur] = useState(0);
  const box = useRef(null);
  const ready = () => { if (!list) loadIndex().then((ix) => setList(ix.list)); };
  useEffect(() => {
    const out = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, []);
  const hits = list && q.trim() ? searchIndex(list, q, 8).filter((c) => !exclude?.includes(c.id)) : [];
  const choose = (c) => { setOpen(false); setQ(""); if (onPick) onPick(c); else router.push(c.href); };
  const key = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setCur((v) => Math.min(hits.length - 1, v + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setCur((v) => Math.max(0, v - 1)); }
    else if (e.key === "Enter" && hits[cur]) { e.preventDefault(); choose(hits[cur]); }
    else if (e.key === "Escape") setOpen(false);
  };
  return (
    <div className="search" ref={box}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" /></svg>
      <input type="text" role="combobox" aria-expanded={open && !!q.trim()} aria-controls="search-results" aria-autocomplete="list" aria-label={placeholder} placeholder={placeholder} autoComplete="off" autoCorrect="off" spellCheck={false} autoFocus={autoFocus}
        value={q} onFocus={() => { ready(); setOpen(true); }} onChange={(e) => { ready(); setQ(e.target.value); setCur(0); setOpen(true); }} onKeyDown={key} />
      {open && q.trim() && (
        <ul className={"results" + (up ? " up" : "")} id="search-results" role="listbox">
          {!list && <li className="none">Loading colors</li>}
          {list && !hits.length && <li className="none">No color by that name or number</li>}
          {hits.map((c, i) => (
            <li key={c.id} role="option" aria-selected={i === cur} onPointerEnter={() => setCur(i)} onClick={() => choose(c)}>
              <i style={{ background: c.hex }} />
              <div><b>{c.n}</b><span>{c.brand} · <Code>{c.code}</Code></span></div>
              <span>{c.lrv == null ? "" : "LRV " + c.lrv}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
