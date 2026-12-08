"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MAX, clearSaved, removeSaved, swatchOf, toggleSaved, useSaved } from "../lib/saved.js";
import { loadIndex } from "../lib/index-client.js";
import { hexToLab, deltaE2000 } from "../../engine/color.mjs";
import { ink } from "../lib/ids.js";

const MAXPICK = 4;

// Four colors one step away from a color, from the same brand: a shade lighter, a shade darker,
// a little warmer and a little cooler. Each is the real paint nearest to that step.
const STEPS = [
  { key: "Lighter", d: { L: 7, a: 0, b: 0 }, ok: (dl) => dl >= 2.5 },
  { key: "Darker", d: { L: -7, a: 0, b: 0 }, ok: (dl) => dl <= -2.5 },
  { key: "Warmer", d: { L: 0, a: 1.5, b: 5 }, ok: (dl, db) => db >= 1.5 && Math.abs(dl) <= 6 },
  { key: "Cooler", d: { L: 0, a: -1.5, b: -5 }, ok: (dl, db) => db <= -1.5 && Math.abs(dl) <= 6 },
];
function nearby(list, base, skip) {
  const B = hexToLab(base.hex), pool = list.filter((c) => c.brandKey === base.brandKey && c.id !== base.id && !skip.has(c.id)).map((c) => ({ c, lab: hexToLab(c.hex) }));
  const used = new Set();
  return STEPS.map((s) => {
    const T = { L: B.L + s.d.L, a: B.a + s.d.a, b: B.b + s.d.b };
    let best = null, bd = Infinity;
    for (const p of pool) {
      if (used.has(p.c.id) || !s.ok(p.lab.L - B.L, p.lab.b - B.b)) continue;
      const d = deltaE2000(T, p.lab);
      if (d < bd) { bd = d; best = p.c; }
    }
    if (best) used.add(best.id);
    return best && { step: s.key, c: best };
  }).filter(Boolean);
}

// The swatch drawer. It sits along the bottom edge of every page once a color has been saved,
// closed down to its handle. Tap the handle or drag it to pull the drawer open, and the same to
// push it shut. Inside, saved colors are real paint chips: tap chips to pick them up (four at
// most) and they line up edge to edge in the strip at the top, the way you would hold samples
// together. The outlined blank chip adds more: it offers four colors near the last one saved.
export default function Tray() {
  const saved = useSaved(), path = usePathname(), router = useRouter();
  const [open, setOpen] = useState(false), [pick, setPick] = useState([]), [bump, setBump] = useState(0), [adding, setAdding] = useState(false), [ideas, setIdeas] = useState(null), [shop, setShop] = useState(null);
  const panel = useRef(null), drag = useRef(null);
  const n = saved.length, last = saved[0], full = n >= MAX;

  // A chip was saved somewhere on the page: fly a small chip from there into the drawer handle.
  useEffect(() => {
    const fly = (e) => {
      const from = e.detail?.from;
      setTimeout(() => setBump((v) => v + 1), 520);
      if (!from || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      requestAnimationFrame(() => {
        const t = document.querySelector(".trayhandle .minis")?.getBoundingClientRect();
        const x1 = t ? t.left + 12 : innerWidth / 2, y1 = t ? t.top + t.height / 2 : innerHeight - 20;
        const el = document.createElement("i");
        el.className = "flychip"; el.style.setProperty("--c", e.detail.hex);
        document.body.appendChild(el);
        const x0 = from.left + from.width / 2, y0 = from.top + from.height / 2;
        el.animate([
          { transform: `translate(${x0}px, ${y0}px) translate(-50%, -50%) scale(1) rotate(0deg)` },
          { transform: `translate(${(x0 + x1) / 2}px, ${Math.min(y0, y1) - 70}px) translate(-50%, -50%) scale(1.2) rotate(-14deg)`, offset: 0.4 },
          { transform: `translate(${x1}px, ${y1}px) translate(-50%, -50%) scale(.5) rotate(6deg)` },
        ], { duration: 640, easing: "cubic-bezier(.3, .1, .2, 1)" }).onfinish = () => el.remove();
      });
    };
    // a + was tapped with the drawer full: open it, where the blank chip now leads to Samplize
    const isFull = () => setOpen(true);
    window.addEventListener("prizmio:saved", fly); window.addEventListener("prizmio:full", isFull);
    return () => { window.removeEventListener("prizmio:saved", fly); window.removeEventListener("prizmio:full", isFull); };
  }, []);

  // Pages leave room for the closed drawer along their bottom edge.
  useEffect(() => { if (n) document.documentElement.dataset.tray = "1"; else delete document.documentElement.dataset.tray; }, [n]);
  useEffect(() => { setOpen(false); }, [path]);
  // Opening the drawer picks up the newest few, so there is a comparison to look at straight away.
  useEffect(() => { if (open) setPick(saved.slice(0, Math.min(MAXPICK, saved.length)).map((c) => c.id)); else setAdding(false); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPick((p) => p.filter((id) => saved.some((c) => c.id === id))); if (!saved.length) setOpen(false); }, [saved]);
  useEffect(() => {
    if (!open) return;
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", esc);
    const was = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", esc); document.body.style.overflow = was; };
  }, [open]);
  // The store's item numbers and the tracking link, fetched the first time the drawer opens so
  // the order button can act the instant it is tapped.
  useEffect(() => { if (open && !shop) fetch("/samples.json").then((r) => r.json()).then(setShop).catch(() => {}); }, [open, shop]);
  useEffect(() => { if (full) setAdding(false); }, [full]);
  // The four colors near the last one saved, worked out when the blank chip is opened.
  useEffect(() => {
    if (!adding || !last) return;
    let live = true;
    loadIndex().then((ix) => { if (live) setIdeas({ for: last.id, list: nearby(ix.list, last, new Set(saved.map((c) => c.id))) }); });
    return () => { live = false; };
  }, [adding, last?.id, saved.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // The handle: a tap toggles the drawer, a drag carries it and lets go wherever it is nearer.
  const down = (e) => {
    if (e.button) return;
    const el = panel.current, peek = parseFloat(getComputedStyle(el).getPropertyValue("--peek")) || 44, shut = el.offsetHeight - peek;
    drag.current = { y: e.clientY, at: open ? 0 : shut, shut, moved: false, pos: open ? 0 : shut };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dy) < 6) return;
    d.moved = true; d.pos = Math.max(0, Math.min(d.shut, d.at + dy)); d.dy = dy;
    panel.current.style.transition = "none"; panel.current.style.transform = `translateY(${d.pos}px)`;
  };
  const up = () => {
    const d = drag.current; if (!d) return;
    drag.current = null;
    panel.current.style.transition = ""; panel.current.style.transform = "";
    if (!d.moved) setOpen((v) => !v);
    else setOpen(Math.abs(d.dy) > 50 ? d.dy < 0 : d.pos < d.shut / 2);
  };

  // One tap sends every saved color to Samplize as a filled cart, in a new tab. It takes two
  // steps in that tab, because Samplize only credits a sale when its cart PAGE is opened through
  // the tracking link (a link that adds to the cart redirects, and the tracking is dropped):
  //   1. the cart address that sets one of each sample (safe to repeat: it sets, never adds);
  //   2. a moment later, the tracking link, landing on the same cart, now credited.
  // If the new tab is blocked, the cart opens in this tab instead.
  const items = shop ? saved.map((c) => shop.items[c.id]).filter(Boolean) : [];
  const order = () => {
    if (!items.length) return;
    const cart = "https://samplize.com/cart/update?" + items.map((i) => `updates[${i}]=1`).join("&");
    const tracked = shop.track && shop.track.includes("{url}") ? shop.track.replace("{url}", encodeURIComponent("https://samplize.com/cart")) : null;
    const w = window.open("about:blank", "_blank");
    if (!w) { window.location.href = cart; return; }
    try { w.opener = null; } catch {}
    w.location.href = cart;
    if (!tracked) return;
    let done = false;
    const credit = () => { if (done) return; done = true; document.removeEventListener("visibilitychange", late); try { if (!w.closed) w.location.href = tracked; } catch {} };
    // a phone may pause this page while the new tab is in front; finish as soon as it wakes
    const late = () => { if (document.visibilityState === "visible") credit(); };
    setTimeout(credit, 1600);
    setTimeout(() => document.addEventListener("visibilitychange", late), 1700);
  };

  if (!n) return null;
  const toggle = (id) => setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-MAXPICK)));
  const held = pick.map((id) => saved.find((c) => c.id === id)).filter(Boolean);
  const add = (c, e) => { const sw = swatchOf(c); if (sw && toggleSaved(sw)) window.dispatchEvent(new CustomEvent("prizmio:saved", { detail: { hex: sw.hex, from: null } })); };
  return (
    <div className={"tray" + (open ? " open" : "")}>
      <div className="trayscrim" onClick={() => setOpen(false)} />
      <section className="traypanel" ref={panel} aria-label="My Swatches">
        <div className="trayhandle" role="button" tabIndex={0} aria-expanded={open} aria-label={open ? "Close My Swatches" : `Open My Swatches: ${n}`}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen((v) => !v); } }}>
          <i className="grab" />
          <div className="row">
            <b className="disp">My Swatches</b><span key={bump} className="count">{n}</span>
            <div className="minis" aria-hidden="true">{saved.slice(0, 9).map((c) => <i key={c.id} style={{ "--c": c.hex }} />)}</div>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 14 6-6 6 6" /></svg>
          </div>
        </div>
        <div className="traybody" inert={!open}>
          <div className={"sidebyside" + (held.length ? "" : " none")} aria-label="Side by side">
            {held.length ? held.map((c) => (
              <div key={c.id} style={{ background: c.hex, color: ink(c.hex) }}><b>{c.n}</b><span>{c.lrv == null ? c.code : "LRV " + c.lrv}</span></div>
            )) : <p>Tap swatches to hold them side by side</p>}
          </div>
          <div className="trayscroll">
            {adding && (
              <div className="ideas">
                <p>Near {last.n}</p>
                <div>
                  {(ideas?.for === last.id ? ideas.list : []).map(({ step, c }) => (
                    <button key={c.id} type="button" className="chip idea" onClick={() => add(c)} aria-label={`Add ${c.n}, ${step.toLowerCase()}`}>
                      <em>{step}</em>
                      <span className="face" style={{ "--c": c.hex }}><i>+</i></span>
                      <span className="lbl"><b>{c.n}</b><span>{c.lrv == null ? c.code : "LRV " + c.lrv}</span></span>
                    </button>
                  ))}
                  {ideas?.for === last.id && !ideas.list.length && <span className="noidea">Nothing closer in {last.brand}</span>}
                </div>
              </div>
            )}
            <div className="traychips">
              {full ? (
                // Full: the blank chip sends what is saved to Samplize, where more can be added.
                <button type="button" className="addchip more" disabled={!items.length} onClick={order}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 16 16 8M9 8h7v7" /></svg>
                  <span>Visit Samplize to Add More</span>
                </button>
              ) : (
                <button type="button" className="addchip" aria-expanded={adding} aria-label={adding ? "Hide suggestions" : `Add colors near ${last.n}`} onClick={() => setAdding((v) => !v)}><i /></button>
              )}
              {saved.map((c) => {
                const at = pick.indexOf(c.id);
                return (
                  <div key={c.id} className="chip traychip" data-on={at >= 0 || undefined}>
                    <button type="button" className="face" style={{ "--c": c.hex }} aria-pressed={at >= 0} aria-label={`${at >= 0 ? "Put down" : "Pick up"} ${c.n}`} onClick={() => toggle(c.id)}>
                      {at >= 0 && <i style={{ color: ink(c.hex) }}>{at + 1}</i>}
                    </button>
                    <Link className="lbl" href={`/${c.brandKey}/${c.slug}`}><b>{c.n}</b><span>{c.brand}</span><span>{[c.code, c.lrv == null ? "" : "LRV " + c.lrv].filter(Boolean).join(" · ")}</span></Link>
                    <button type="button" className="trayx" aria-label={`Remove ${c.n}`} onClick={() => removeSaved(c.id)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M7 7l10 10M17 7 7 17" /></svg></button>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="trayfoot">
            <button type="button" className="btn trayorder" disabled={!items.length} onClick={order}>
              {items.length ? `Order ${items.length === n ? "all " : ""}${items.length} ${items.length === 1 ? "sample" : "samples"}` : "Order samples"}
            </button>
            <button type="button" className="trayclear" onClick={clearSaved}>Clear</button>
            <button type="button" className="btn traycompare" disabled={held.length < 2} onClick={() => router.push(`/compare/${held.map((c) => c.id).join("-vs-")}`)}>
              {held.length < 2 ? "Pick two to compare" : `Compare ${held.length} side by side`}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
