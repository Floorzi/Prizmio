"use client";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import SaveButton from "./SaveButton.jsx";
import { loadIndex } from "../lib/index-client.js";
import { addSections } from "../lib/suggest.js";
import { useSaved, removeSaved, reorderSaved, MAX } from "../lib/saved.js";

// My Palette, full page. The chosen colors as paint chips, three to a row, and down the right edge
// a small ADD rail: Coordinating, Complementary and Trim, two colors each (lib/suggest.js
// addSections), each with the round + that puts it in the palette. The rail is sized to the screen
// and stays in view while the palette scrolls, so all six are always in sight, even on a small phone.
// The swatches drag to reorder: with a mouse, just drag; on a touch screen, press and hold, then
// drag. The others slide aside as it passes, and the order is the drawer's too. Order, share and
// clear are the drawer's own (prizmio:palette events), so both behave the same.
const act = (a) => window.dispatchEvent(new CustomEvent("prizmio:palette", { detail: a }));
const SECTIONS = [["coordinating", "Coordinating"], ["complementary", "Complementary"], ["trim", "Trim"]];

export default function MyPalette() {
  const saved = useSaved(), n = saved.length, full = n >= MAX;
  const [add, setAdd] = useState(null);
  const key = saved.map((c) => c.id).join(",");
  useEffect(() => { act("prep"); }, []);
  useEffect(() => {
    if (!n || full) { setAdd(null); return; }
    let live = true;
    loadIndex().then((ix) => { if (live) setAdd(addSections(saved, ix)); }).catch(() => {});
    return () => { live = false; };
  }, [key, full]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- drag to reorder ----
  const [order, setOrder] = useState(null), [lifted, setLifted] = useState(null);
  const grid = useRef(null), d = useRef(null), flipFrom = useRef(null), noClick = useRef(false), orderRef = useRef(null);
  orderRef.current = order;
  const list = order ? order.map((id) => saved.find((c) => c.id === id)).filter(Boolean) : saved;
  const chipEl = (id) => grid.current?.querySelector(`[data-id="${id}"]`);
  // keep the lifted swatch under the finger, wherever its slot is now (offsetLeft/Top ignore the transform)
  const follow = () => {
    const D = d.current, el = D && D.started && chipEl(D.id);
    if (!el) return;
    const g = grid.current.getBoundingClientRect();
    el.style.transform = `translate(${D.px - D.gx - g.left - el.offsetLeft}px, ${D.py - D.gy - g.top - el.offsetTop}px) scale(1.06)`;
  };
  const start = () => {
    const D = d.current, el = D && chipEl(D.id);
    if (!el) return;
    const r = el.getBoundingClientRect();
    D.started = true; D.gx = D.x0 - r.left; D.gy = D.y0 - r.top;
    setOrder(saved.map((c) => c.id)); setLifted(D.id);
    navigator.vibrate?.(8);
    follow();
  };
  const down = (c) => (e) => {
    if (e.button || e.target.closest(".trayx")) return;
    d.current = { id: c.id, x0: e.clientX, y0: e.clientY, px: e.clientX, py: e.clientY, mouse: e.pointerType === "mouse", started: false };
    if (!d.current.mouse) d.current.timer = setTimeout(start, 260);
  };
  const move = (e) => {
    const D = d.current;
    if (!D) return;
    D.px = e.clientX; D.py = e.clientY;
    const far = Math.hypot(e.clientX - D.x0, e.clientY - D.y0);
    if (!D.started) {
      if (D.mouse && far > 6) { start(); e.currentTarget.setPointerCapture?.(e.pointerId); }
      else if (!D.mouse && far > 10) { clearTimeout(D.timer); d.current = null; } // the finger is scrolling
      return;
    }
    e.preventDefault();
    // the swatch it is over (or nearest to) gives up its place
    const others = [...grid.current.querySelectorAll(".palchip")].filter((el) => el.dataset.id !== D.id);
    let best = null, bd = Infinity;
    for (const el of others) { const r = el.getBoundingClientRect(), dd = Math.hypot(r.left + r.width / 2 - D.px, r.top + r.height / 2 - D.py); if (dd < bd) { bd = dd; best = el; } }
    if (best && bd < best.getBoundingClientRect().width * 0.7) {
      const cur = orderRef.current || saved.map((c) => c.id), from = cur.indexOf(D.id), to = cur.indexOf(best.dataset.id);
      if (from >= 0 && to >= 0 && from !== to) {
        flipFrom.current = new Map(others.map((el) => [el.dataset.id, el.getBoundingClientRect()]));
        const next = cur.slice(); next.splice(from, 1); next.splice(to, 0, D.id);
        orderRef.current = next; setOrder(next);
      }
    }
    follow();
  };
  const up = () => {
    const D = d.current; d.current = null;
    if (!D) return;
    clearTimeout(D.timer);
    if (!D.started) return;
    noClick.current = true;
    const el = chipEl(D.id); if (el) el.style.transform = "";
    if (orderRef.current) reorderSaved(orderRef.current);
    setOrder(null); setLifted(null);
  };
  // after a swap, slide the others from where they were, and put the lifted one back under the finger
  useLayoutEffect(() => {
    const from = flipFrom.current; flipFrom.current = null;
    if (from) for (const [id, was] of from) {
      const el = chipEl(id); if (!el) continue;
      const r = el.getBoundingClientRect(), dx = was.left - r.left, dy = was.top - r.top;
      if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.2, .7, .1, 1)" });
    }
    follow();
  }, [order]); // eslint-disable-line react-hooks/exhaustive-deps
  // while a swatch is lifted on a touch screen, the page must not scroll under the finger
  useEffect(() => {
    const g = grid.current; if (!g) return;
    const stop = (e) => { if (d.current?.started) e.preventDefault(); };
    g.addEventListener("touchmove", stop, { passive: false });
    return () => g.removeEventListener("touchmove", stop);
  }, [n > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!n) return (
    <div className="mypal">
      <div className="wrap mypal-head"><h1 className="title">My Palette</h1></div>
      <div className="wrap mypal-empty">
        <p className="lead">Tap + on any color and it lands here.</p>
        <div className="cta"><Link className="btn" href="/">Select A Swatch</Link><Link className="btn o" href="/sphere">The Color Sphere</Link></div>
      </div>
    </div>
  );
  return (
    <div className="mypal">
      <div className="wrap mypal-head">
        <h1 className="title">My Palette</h1>
        <span className="mypal-count">{n} {n === 1 ? "color" : "colors"}</span>
      </div>
      <div className="wrap mypal-body">
        <section className="mypal-main" aria-label="Your colors">
          <ol className="palgrid" ref={grid} data-dragging={lifted ? "" : undefined} onClickCapture={(e) => { if (noClick.current) { e.preventDefault(); e.stopPropagation(); noClick.current = false; } }}>
            {list.map((c, i) => (
              <li key={c.id} data-id={c.id} className="chip palchip" data-lift={lifted === c.id || undefined} style={{ "--i": i }}
                onPointerDown={down(c)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}>
                <Link className="face" href={`/${c.brandKey}/${c.slug}`} style={{ "--c": c.hex }} aria-label={`${c.n}, ${c.brand}. Drag to move it.`} draggable={false} onDragStart={(e) => e.preventDefault()} />
                <div className="lbl"><b>{c.n}</b><span>{c.brand}</span></div>
                <button type="button" className="trayx" onClick={() => removeSaved(c.id)} aria-label={`Remove ${c.n} from My Palette`}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg>
                </button>
              </li>
            ))}
          </ol>
          <div className="mypal-acts">
            <button type="button" className="btn" onClick={() => act("order")}>Order {n === 1 ? "1 sample" : `all ${n} samples`}</button>
            <div className="mypal-subs">
              <button type="button" className="tlink mypal-sub" onClick={() => act("share")}>Share</button>
              <button type="button" className="tlink mypal-sub" onClick={() => act("clear")}>Clear All</button>
            </div>
          </div>
        </section>
        {add && (
          <aside className="addbar" aria-label="Add to your palette">
            <h2 className="disp">Add</h2>
            {SECTIONS.map(([k, label]) => add[k].length > 0 && (
              <div key={k} className="addsec">
                <h3>{label}</h3>
                <div className="addsws">
                  {add[k].map(({ c, why }) => (
                    <div key={c.id} className="railsw" title={`${c.n}, ${c.brand}. ${why}`}>
                      <Link className="face" href={`/${c.brandKey}/${c.slug}`} style={{ "--c": c.hex }} aria-label={`${c.n}, ${c.brand}. ${why}`} />
                      <SaveButton c={c} />
                      <b>{c.n}</b>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </aside>
        )}
      </div>
    </div>
  );
}
