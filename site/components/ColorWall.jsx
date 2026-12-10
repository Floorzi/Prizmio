"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { loadIndex } from "../lib/index-client.js";
import { Code } from "./Code.jsx";
import { oklch } from "../../engine/color.mjs";

// Every color in the database in one view: hue runs left to right, light to dark runs top to bottom.
// Point at a square to read it; click to open it.
export default function ColorWall({ brandKey, total }) {
  const router = useRouter();
  const box = useRef(null), cv = useRef(null), grid = useRef(null);
  const [hit, setHit] = useState(null), [pin, setPin] = useState(false);

  useEffect(() => {
    let dead = false, sorted = null;
    const layout = () => {
      if (!sorted || !box.current) return;
      // Cell size is chosen so the wall is a comfortable height whatever the number of colors.
      const W = box.current.clientWidth, H = Math.max(320, Math.min(640, W * 0.46)), N = sorted.length;
      const want = Math.max(24, Math.min(N, Math.round(W / Math.sqrt((W * H) / N))));
      // Laid out like a fan deck, in three sections side by side: the brand's softest third of
      // colors, its middle third, its boldest third (by OKLCH chroma). Each section runs through
      // the hues left to right and every column runs light to dark, so a square always sits
      // beside colors of about the same strength. (One wall of every strength put vivid and muted
      // squares next to each other, which read as a checkerboard.) A column with one color fewer
      // simply has slightly taller squares, so the bottom edge stays straight.
      const byC = sorted.slice().sort((p, q) => p.o.C - q.o.C), cut = [0, Math.round(N / 3), Math.round((2 * N) / 3), N];
      const tiers = [0, 1, 2].map((t) => { const set = new Set(byC.slice(cut[t], cut[t + 1])); return sorted.filter((c) => set.has(c)); });
      const columns = [], gapAt = new Set();
      tiers.forEach((tier, t) => {
        const n = Math.max(1, Math.round((want * tier.length) / N));
        for (let x = 0; x < n; x++) columns.push(tier.slice(Math.round((x * tier.length) / n), Math.round(((x + 1) * tier.length) / n)).sort((p, q) => q.o.L - p.o.L));
        if (t < 2) gapAt.add(columns.length);
      });
      const cols = columns.length, cw = W / cols;
      const height = Math.ceil(N / cols) * cw;
      const dpr = Math.min(2, window.devicePixelRatio || 1), c = cv.current;
      c.width = Math.round(W * dpr); c.height = Math.round(height * dpr); c.style.height = height + "px";
      const g = c.getContext("2d");
      columns.forEach((col, x) => {
        const ch = height / col.length;
        col.forEach((cl, y) => { g.fillStyle = cl.hex; g.fillRect(Math.floor(x * cw * dpr), Math.floor(y * ch * dpr), Math.ceil(cw * dpr), Math.ceil(ch * dpr)); });
      });
      // a thin line of the page between the three sections
      g.fillStyle = getComputedStyle(document.body).backgroundColor;
      for (const x of gapAt) g.fillRect(Math.round((x * cw - 1.5) * dpr), 0, Math.round(3 * dpr), Math.ceil(height * dpr));
      grid.current = { cw, height, columns };
    };
    loadIndex().then((ix) => {
      if (dead) return;
      const list = (brandKey ? ix.list.filter((c) => c.brandKey === brandKey) : ix.list).map((c) => ({ ...c, o: oklch(c.hex) }));
      // Near-grays first (they have no real hue), then everything else around the wheel.
      const gray = list.filter((c) => c.o.C < 0.018).sort((p, q) => p.o.h - q.o.h), rest = list.filter((c) => c.o.C >= 0.018).sort((p, q) => p.o.h - q.o.h);
      sorted = [...gray, ...rest];
      layout();
    });
    const ro = new ResizeObserver(layout);
    ro.observe(box.current);
    return () => { dead = true; ro.disconnect(); };
  }, [brandKey]);

  const at = (e) => {
    const G = grid.current;
    if (!G) return null;
    const r = cv.current.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / G.cw), col = G.columns[x];
    if (!col) return null;
    const ch = G.height / col.length, y = Math.floor((e.clientY - r.top) / ch), c = col[y];
    return c ? { c, x: (x + 0.5) * G.cw, y: y * ch, cell: G.cw } : null;
  };
  const move = (e) => { if (e.pointerType === "touch" || pin) return; setHit(at(e)); };
  const click = (e) => {
    const h = at(e);
    if (!h) return;
    if (e.pointerType === "touch" || e.nativeEvent.pointerType === "touch") { setHit(h); setPin(true); } else router.push(h.c.href);
  };
  const W = box.current?.clientWidth || 0;
  return (
    <div className="cwall" ref={box} onPointerLeave={() => !pin && setHit(null)}>
      <canvas ref={cv} role="img" aria-label={`All ${total.toLocaleString("en-US")} colors arranged by hue and lightness`} onPointerMove={move} onClick={click} style={{ minHeight: 200 }} />
      {hit && (
        <>
          <div style={{ position: "absolute", left: hit.x - hit.cell * 1.1, top: hit.y - hit.cell * 0.6, width: hit.cell * 2.2, height: hit.cell * 2.2, background: hit.c.hex, boxShadow: "0 0 0 2px #fff, 0 0 0 3px #000, 0 8px 18px rgba(0,0,0,.5)", pointerEvents: "none", zIndex: 4 }} />
          <div className={"reader" + (pin ? " pin" : "")} style={{ left: Math.max(90, Math.min(W - 90, hit.x)), top: hit.y < 190 ? hit.y + hit.cell * 2.2 + 200 : hit.y }}>
            <a className="chip" href={hit.c.href} onClick={(e) => { e.preventDefault(); router.push(hit.c.href); }}>
              <div className="face" style={{ "--c": hit.c.hex }} />
              <div className="lbl"><b>{hit.c.n}</b><span>{hit.c.brand} · <Code>{hit.c.code}</Code></span><span>{hit.c.lrv == null ? "" : <Code>LRV {hit.c.lrv}</Code>}</span></div>
            </a>
          </div>
        </>
      )}
      {pin && <button type="button" className="btn sm o" style={{ position: "absolute", right: 8, top: 8, zIndex: 6, background: "var(--bg)" }} onClick={() => { setPin(false); setHit(null); }}>Close</button>}
    </div>
  );
}
