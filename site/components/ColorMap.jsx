"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { loadIndex } from "../lib/index-client.js";
import { hexToLab } from "../../engine/color.mjs";
import { fl } from "../lib/ids.js";
import { Code } from "./Code.jsx";
import SaveButton from "./SaveButton.jsx";

// Every color in the brand as a dot: grays in the center, stronger colors further out.
export default function ColorMap({ c }) {
  const cv = useRef(null), state = useRef({ pts: null, placed: [], zoom: "all" });
  const [zoom, setZoom] = useState("all"), [tip, setTip] = useState(c);

  const draw = () => {
    const S = 900, st = state.current, el = cv.current;
    if (!st.pts || !el) return;
    const g = el.getContext("2d"), css = getComputedStyle(document.documentElement), tok = (n) => css.getPropertyValue(n).trim();
    const all = st.zoom === "all", L0 = hexToLab(c.hex), B = st.box;
    const kk = all ? (S - 90) / Math.max(B[1] - B[0], B[3] - B[2]) : 44;
    const cx = all ? S / 2 - ((B[0] + B[1]) / 2) * kk : S / 2 - L0.a * kk, cy = all ? S / 2 + ((B[2] + B[3]) / 2) * kk : S / 2 + L0.b * kk;
    const sc = (el.clientWidth || 900) / 900, r = Math.max(all ? 4.5 : 8, (all ? 2.6 : 4) / sc), fs = Math.round(Math.max(15, 13 / sc));
    g.clearRect(0, 0, S, S);
    g.strokeStyle = tok("--line"); g.lineWidth = 1;
    [20, 40, 60, 80].forEach((q) => { g.beginPath(); g.arc(cx, cy, q * kk, 0, 7); g.stroke(); });
    g.beginPath(); g.moveTo(0, cy); g.lineTo(S, cy); g.moveTo(cx, 0); g.lineTo(cx, S); g.stroke();
    st.placed = st.pts.map((p) => ({ c: p.c, x: cx + p.a * kk, y: cy - p.b * kk })).filter((p) => p.x > -10 && p.x < S + 10 && p.y > -10 && p.y < S + 10);
    for (const p of st.placed) { g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fillStyle = p.c.hex; g.fill(); }
    const me = st.placed.find((p) => p.c.code === c.code);
    if (me) {
      g.beginPath(); g.arc(me.x, me.y, r + 9, 0, 7); g.strokeStyle = tok("--ink"); g.lineWidth = 2; g.stroke();
      g.font = `700 ${fs}px Archivo, sans-serif`;
      const bw = g.measureText(c.n).width + fs * 1.3;
      let bx = me.x + r + 14; if (bx + bw > S - 4) bx = me.x - r - 14 - bw; bx = Math.max(4, bx);
      g.fillStyle = tok("--ink"); g.fillRect(bx, me.y - fs, bw, fs * 2); g.fillStyle = tok("--bg"); g.fillText(c.n, bx + fs * 0.65, me.y + fs * 0.35);
    }
    g.fillStyle = tok("--mut"); g.font = `600 ${Math.round(Math.max(13, 11 / sc))}px Archivo, sans-serif`;
    g.textAlign = "center"; g.fillText("Yellow", cx + 38, 24); g.fillText("Blue", cx + 28, S - 12);
    g.textAlign = "left"; g.fillText("Green", 12, cy - 10); g.textAlign = "right"; g.fillText("Red", S - 12, cy - 10); g.textAlign = "left";
  };

  useEffect(() => {
    const el = cv.current;
    let started = false, dead = false;
    // The full color list is only fetched when the map comes into view.
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting) || started) return;
      started = true;
      loadIndex().then((ix) => {
        if (dead) return;
        const pts = ix.list.filter((x) => x.brandKey === c.brandKey).map((x) => { const l = hexToLab(x.hex); return { c: x, a: l.a, b: l.b }; });
        state.current.pts = pts;
        state.current.box = [Math.min(...pts.map((p) => p.a)), Math.max(...pts.map((p) => p.a)), Math.min(...pts.map((p) => p.b)), Math.max(...pts.map((p) => p.b))];
        draw();
      });
    }, { rootMargin: "400px" });
    io.observe(el);
    const ro = new ResizeObserver(draw); ro.observe(el);
    const mq = matchMedia("(prefers-color-scheme: dark)"); mq.addEventListener("change", draw);
    return () => { dead = true; io.disconnect(); ro.disconnect(); mq.removeEventListener("change", draw); };
  }, [c.code]);
  useEffect(() => { state.current.zoom = zoom; draw(); }, [zoom]);

  const near = (e) => {
    const b = cv.current.getBoundingClientRect(), x = ((e.clientX - b.left) * 900) / b.width, y = ((e.clientY - b.top) * 900) / b.height;
    let best = null, bd = 1400;
    for (const p of state.current.placed) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = p; } }
    return best;
  };
  const show = (e) => { const p = near(e); if (p) setTip(p.c); };
  return (
    <div className="mapw">
      <div>
        <div><div className="seg">{[["all", "All colors"], ["close", "Close up"]].map(([k, t]) => <button key={k} type="button" aria-pressed={zoom === k} onClick={() => setZoom(k)}>{t}</button>)}</div></div>
        <div className="mtip" aria-live="polite">
          <i className="sw" style={{ background: tip.hex }} />
          <span><b>{tip.n}</b><small><Code>{tip.code}</Code> · <Code>LRV {fl(tip.lrv)}</Code></small></span>
          {tip.code !== c.code && <Link className="btn sm o" href={`/compare/${c.id}-vs-${tip.id}`}>Compare</Link>}
          <SaveButton key={tip.code} c={{ ...tip, brandKey: tip.brandKey || c.brandKey, brand: tip.brand || c.brand }} className="inline" />
        </div>
      </div>
      <canvas ref={cv} width="900" height="900" role="img" aria-label={`All ${c.brand} colors arranged by hue and strength`} onPointerMove={show} onPointerDown={show} />
    </div>
  );
}
