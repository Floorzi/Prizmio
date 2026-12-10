"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MAX, addSaved, clearSaved, removeSaved, reorderSaved, restoreSaved, swatchOf, toggleSaved, useSaved } from "../lib/saved.js";
import { GhostChip, usePaletteIdeas } from "./PaletteRun.jsx";
import { weave } from "../lib/suggest.js";
import { loadIndex } from "../lib/index-client.js";
import { featuredSpecs } from "../lib/specs.js";
import { ink } from "../lib/ids.js";

const MAXSPLIT = 4, HINT_KEY = "prizmio:split-seen";

// Where a dragged chip would land among the panes: `count` is how many panes there will be.
// The panes always stand side by side as columns, so nothing ends up behind the drawer.
const slotAt = (x, count, W) => Math.max(0, Math.min(count - 1, Math.floor((x / W) * count)));

// My Palette: the drawer of saved colors, docked along the bottom edge of every page once a
// color has been saved. Tap its handle or drag it to open and shut it. It stays small when
// open: one row of chips that scrolls sideways, with the buttons under it.
//   - Tap a chip: go to that color's page.
//   - Press and hold: a larger preview with the color's numbers, for as long as it is held.
//   - Hold, then drag along the row: move the chip next to another one. The order is kept.
//   - Hold, then drag up onto the page: compare. The first chip takes the left or right half of
//     the screen, the next takes the other half, and a third and fourth squeeze in wherever
//     they are dropped, always as columns. A fifth replaces the pane it is dropped on.
// Wherever a color's numbers are shown they are the featured specs (lib/specs.js).
// The dashed + chip at the end of the row brings in the suggestions (the recommendation engine,
// lib/suggest.js): they slide into the row as ghost chips, each in the spot it would fill, and an
// added one stays in that spot. The + chip, now an x, takes them away again. Share makes a link that
// opens the same swatches on another device. Clear All can be undone for a few seconds.
export default function Tray() {
  const saved = useSaved(), path = usePathname(), router = useRouter();
  const [open, setOpen] = useState(false), [bump, setBump] = useState(0), [shop, setShop] = useState(null), [adding, setAdding] = useState(false);
  const [hold, setHold] = useState(null), [dragId, setDragId] = useState(null), [ghost, setGhost] = useState(null), [split, setSplit] = useState({ ids: [], side: "left" });
  const [toast, setToast] = useState(null), [hint, setHint] = useState(false);
  const panel = useRef(null), drag = useRef(null), row = useRef(null), dg = useRef(null), flipFrom = useRef(null), quiet = useRef(0), toastTimer = useRef(0), ghostRef = useRef(null);
  const n = saved.length, full = n >= MAX, grew = useRef(0);
  const acts = useRef({});
  const ideas = usePaletteIdeas(saved, open && adding), run = adding ? weave(saved, ideas) : saved.map((c) => ({ c }));
  const onPage = path === "/palette";
  useEffect(() => {
    const h = (e) => { const a = e.detail; if (a === "prep") { if (!shop) fetch("/samples.json").then((r) => r.json()).then(setShop).catch(() => {}); } else acts.current[a]?.(); };
    window.addEventListener("prizmio:palette", h); return () => window.removeEventListener("prizmio:palette", h);
  }, [shop]);
  const say = (t, ms = 5000) => { clearTimeout(toastTimer.current); setToast(t); toastTimer.current = setTimeout(() => setToast(null), ms); };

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

  // A shared link (?swatches=id,id,...): put those colors in My Palette and open the drawer.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("swatches");
    if (!q) return;
    try { setHint(!localStorage.getItem(HINT_KEY)); } catch {}
    loadIndex().then((ix) => {
      const want = q.split(",").slice(0, MAX).map((id) => ix.byId.get(id)).filter(Boolean).map(swatchOf).filter(Boolean);
      const added = addSaved(want);
      const url = new URL(window.location.href); url.searchParams.delete("swatches");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      if (want.length) { setOpen(true); say(added === want.length ? `${added} ${added === 1 ? "swatch" : "swatches"} added` : added ? `${added} of ${want.length} added. My Palette is full` : "Those swatches are already here", 4000); }
    }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { setHint(!localStorage.getItem(HINT_KEY)); } catch {} }, []);

  // Pages leave room for the closed drawer along their bottom edge.
  useEffect(() => { if (n) document.documentElement.dataset.tray = "1"; else delete document.documentElement.dataset.tray; }, [n]);
  useEffect(() => { setOpen(false); setSplit({ ids: [], side: "left" }); }, [path]);
  useEffect(() => { if (!open || full) setAdding(false); }, [open, full]);
  useEffect(() => { setSplit((s) => ({ ...s, ids: s.ids.filter((id) => saved.some((c) => c.id === id)) })); if (!saved.length) setOpen(false); }, [saved]);
  useEffect(() => {
    if (!open && !split.ids.length) return;
    const esc = (e) => { if (e.key !== "Escape") return; if (split.ids.length) setSplit({ ids: [], side: "left" }); else setOpen(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open, split.ids.length]);
  // The store's item numbers and the tracking link, fetched the first time the drawer opens so
  // the order button can act the instant it is tapped.
  useEffect(() => { if (open && !shop) fetch("/samples.json").then((r) => r.json()).then(setShop).catch(() => {}); }, [open, shop]);
  // While a chip is lifted the row must not scroll under the finger.
  useEffect(() => {
    const el = row.current; if (!el) return;
    const stop = (e) => { if (dg.current?.lifted) e.preventDefault(); };
    el.addEventListener("touchmove", stop, { passive: false });
    return () => el.removeEventListener("touchmove", stop);
  }, [n > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  // A color was added: bring the end of the row, with the new chip and the +, into view.
  // (Not while the suggestions are in: a color added from them stays where it was, in view.)
  useEffect(() => { if (n > grew.current && row.current && !adding) row.current.scrollTo({ left: row.current.scrollWidth, behavior: grew.current ? "smooth" : "auto" }); grew.current = n; }, [n, open]); // eslint-disable-line react-hooks/exhaustive-deps
  // The suggestions came in: glide the row back to the first of them.
  const firstIdea = ideas[0]?.c.id;
  useEffect(() => { if (!adding || !firstIdea || !row.current) return; const g = row.current.querySelector(".chip.ghost"); if (g) row.current.scrollTo({ left: Math.max(0, g.offsetLeft - 16), behavior: "smooth" }); }, [adding, firstIdea]); // eslint-disable-line react-hooks/exhaustive-deps
  // After a reorder, slide the other chips to their new places.
  useLayoutEffect(() => {
    const from = flipFrom.current; flipFrom.current = null;
    if (!from || !row.current) return;
    for (const el of row.current.querySelectorAll(".traychip")) {
      const was = from.get(el.dataset.id); if (!was) continue;
      const dx = was.left - el.getBoundingClientRect().left;
      if (dx) el.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.2, .7, .1, 1)" });
    }
  }, [saved]);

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
    else setOpen(Math.abs(d.dy) > 40 ? d.dy < 0 : d.pos < d.shut / 2);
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

  // ---- a chip under the finger: tap, hold, drag ----
  const showGhost = (g) => { const a = ghostRef.current; if (a?.id === g?.id && a?.index === g?.index && a?.side === g?.side && a?.replace === g?.replace) return; ghostRef.current = g; setGhost(g); };
  const lift = (d, preview) => {
    if (dg.current !== d || d.lifted) return;
    d.lifted = true; clearTimeout(d.timer);
    try { d.el.setPointerCapture(d.pid); } catch {}
    try { navigator.vibrate?.(8); } catch {}
    if (preview) { const r = d.el.getBoundingClientRect(); setHold({ id: d.id, x: r.left + r.width / 2, y: r.top }); }
  };
  const chipDown = (c) => (e) => {
    if (e.button || e.target.closest("button, a")) return;
    const el = e.currentTarget, r = el.getBoundingClientRect(), touch = e.pointerType !== "mouse";
    const d = (dg.current = { id: c.id, el, pid: e.pointerId, x0: e.clientX, y0: e.clientY, gx: e.clientX - r.left, gy: e.clientY - r.top, w: r.width, h: r.height, lifted: false, moved: false, touch });
    d.timer = setTimeout(() => lift(d, true), touch ? 260 : 380);
  };
  const chipMove = (e) => {
    const d = dg.current; if (!d || e.pointerId !== d.pid) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0, far = Math.hypot(dx, dy) > (d.touch && !d.lifted ? 10 : 7);
    if (!d.lifted) {
      if (!far) return;
      // A finger moving sideways is scrolling the row. One moving up is pulling the chip out to
      // compare, and need not wait out the hold first. A mouse drags at once.
      if (d.touch && !(dy < 0 && Math.abs(dy) > Math.abs(dx))) { clearTimeout(d.timer); dg.current = null; return; }
      lift(d, false);
    }
    if (!far && !d.moved) return;
    if (!d.moved) {
      // the hold has become a drag: the preview goes, and a copy of the chip follows the finger
      d.moved = true; setHold(null); setDragId(d.id);
      const p = (d.proxy = d.el.cloneNode(true));
      p.className = "chip traychip dragchip"; p.removeAttribute("data-id"); p.style.width = d.w + "px"; p.style.height = d.h + "px";
      document.body.appendChild(p);
    }
    d.proxy.style.transform = `translate(${e.clientX - d.gx}px, ${e.clientY - d.gy}px) scale(1.08) rotate(-2deg)`;
    const top = panel.current.getBoundingClientRect().top;
    if (e.clientY < top - 6) {
      // over the page: show where it would land in the comparison
      if (split.ids.includes(d.id)) return showGhost(null);
      const count = split.ids.length, W = window.innerWidth;
      if (count === 0) return showGhost({ id: d.id, index: 0, side: e.clientX < W / 2 ? "left" : "right" });
      if (count >= MAXSPLIT) return showGhost({ id: d.id, index: slotAt(e.clientX, count, W), replace: true });
      return showGhost({ id: d.id, index: slotAt(e.clientX, count + 1, W) });
    }
    showGhost(null);
    // along the row: reorder
    const sc = row.current.getBoundingClientRect();
    if (e.clientX < sc.left + 44) row.current.scrollLeft -= 10; else if (e.clientX > sc.right - 44) row.current.scrollLeft += 10;
    if (performance.now() < quiet.current) return;
    const over = [...row.current.querySelectorAll(".traychip")].find((el) => { if (el === d.el) return false; const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right; });
    if (!over) return;
    const ids = saved.map((x) => x.id), from = ids.indexOf(d.id), to = ids.indexOf(over.dataset.id);
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    flipFrom.current = new Map([...row.current.querySelectorAll(".traychip")].filter((el) => el !== d.el).map((el) => [el.dataset.id, el.getBoundingClientRect()]));
    quiet.current = performance.now() + 240;
    reorderSaved(ids);
  };
  const chipUp = (ok) => (e) => {
    const d = dg.current; if (!d || (e && e.pointerId !== d.pid)) return;
    clearTimeout(d.timer); dg.current = null; setHold(null); setDragId(null);
    d.proxy?.remove();
    const g = ghostRef.current; ghostRef.current = null; setGhost(null);
    if (!ok) return;
    if (d.moved) {
      if (!g) return;
      // dropped on the page: into the comparison
      setSplit((s) => {
        if (!s.ids.length) return { ids: [g.id], side: g.side };
        const ids = [...s.ids];
        if (g.replace) ids[g.index] = g.id; else ids.splice(g.index, 0, g.id);
        return { ids: ids.slice(0, MAXSPLIT), side: s.side };
      });
      try { localStorage.setItem(HINT_KEY, "1"); } catch {}
      setHint(false);
    } else if (!d.lifted) {
      const c = saved.find((x) => x.id === d.id);
      if (c) router.push(`/${c.brandKey}/${c.slug}`); // a tap goes to the color's page
    }
  };

  const share = async () => {
    const url = `${window.location.origin}/?swatches=${saved.map((c) => c.id).join(",")}`;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share({ title: "My Palette on Prizmio", url }); return; }
    } catch (err) { if (err?.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(url); say("Link copied", 3000); } catch { say("Could not copy the link", 3000); }
  };
  const clearAll = () => { const kept = saved; clearSaved(); say({ undo: kept, text: `${kept.length} ${kept.length === 1 ? "swatch" : "swatches"} cleared` }, 7000); };
  const add = (c) => { const sw = swatchOf(c); if (sw && toggleSaved(sw) === true) window.dispatchEvent(new CustomEvent("prizmio:saved", { detail: { hex: sw.hex, from: null } })); };
  const closeSplit = () => setSplit({ ids: [], side: "left" });
  // The My Palette page uses the drawer's own order, share and clear (prizmio:palette events).
  acts.current = { order, share, clear: clearAll };

  const toastEl = toast && (
    <div className="traytoast" role="status">
      <span>{typeof toast === "string" ? toast : toast.text}</span>
      {toast.undo && <button type="button" onClick={() => { restoreSaved(toast.undo); clearTimeout(toastTimer.current); setToast(null); setOpen(true); }}>Undo</button>}
    </div>
  );
  if (!n || onPage) return toastEl || null; // the My Palette page shows all of this itself

  // the comparison on the page, with the chip being dragged shown where it would land
  const by = (id) => saved.find((c) => c.id === id);
  const shown = ghost ? (split.ids.length ? (ghost.replace ? split.ids.map((id, i) => (i === ghost.index ? ghost.id : id)) : [...split.ids.slice(0, ghost.index), ghost.id, ...split.ids.slice(ghost.index)]) : [ghost.id]) : split.ids;
  const side = shown.length === 1 ? (split.ids.length ? split.side : ghost.side) : null;
  const hc = hold && by(hold.id);
  return (
    <>
      {(shown.length > 0 || dragId) && (
        <div className={`cmpstage n${shown.length}` + (side ? " " + side : "") + (dragId ? " dragging" : "")} aria-label="Comparison">
          {shown.map((id) => {
            const c = by(id); if (!c) return null;
            const isGhost = ghost?.id === id;
            return (
              <div key={id} className={"pane wall" + (isGhost ? " ghost" : "")} style={{ "--paint": c.hex, "--pink": ink(c.hex) }}>
                {!isGhost && <button type="button" className="iconbtn" aria-label={`Take ${c.n} out of the comparison`} onClick={() => setSplit((s) => ({ ...s, ids: s.ids.filter((x) => x !== id) }))}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button>}
                <div className="pinfo">
                  <p>{c.brand}</p>
                  <h3 className="disp">{c.n}</h3>
                  <dl>{featuredSpecs(c).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
                </div>
              </div>
            );
          })}
          {shown.length === 1 && <div className="pane empty"><span>Drag another swatch here</span></div>}
          {shown.length === 0 && dragId && <><div className="pane empty"><span>Drop to compare</span></div><div className="pane empty"><span>Drop to compare</span></div></>}
          {split.ids.length > 0 && !dragId && (
            <div className="stagebar">
              {split.ids.length > 1 && <Link className="btn sm" href={`/compare/${split.ids.join("-vs-")}`}>See full comparison</Link>}
              <button type="button" className="btn sm o" onClick={closeSplit}>Close</button>
            </div>
          )}
        </div>
      )}
      <div className={"tray" + (open ? " open" : "")}>
        <section className="traypanel" ref={panel} aria-label="My Palette">
          <div className="trayhandle" role="button" tabIndex={0} aria-expanded={open} aria-label={open ? "Close My Palette" : `Open My Palette: ${n}`}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen((v) => !v); } }}>
            <i className="grab" />
            <div className="row">
              <b className="disp">My Palette</b><span key={bump} className="count">{n}</span>
              {open && <Link className="trayopen" href="/palette" onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); setOpen(false); }}>Open My Palette<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></Link>}
              <div className="minis" aria-hidden="true">{saved.slice(-9).map((c) => <i key={c.id} style={{ "--c": c.hex }} />)}</div>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 14 6-6 6 6" /></svg>
            </div>
          </div>
          <div className="traybody" inert={!open}>
            <div className="trayrow" ref={row}>
              {run.map(({ c, ghost, at }, gi) => ghost ? <GhostChip key={"g" + ghost.c.id} s={ghost} at={at} saved={saved} i={gi} /> : (
                <div key={c.id} data-id={c.id} className="chip traychip" data-away={dragId === c.id || undefined} data-held={hold?.id === c.id || undefined} data-in={split.ids.includes(c.id) || undefined} role="link" tabIndex={0}
                  aria-label={`${c.n}, ${c.brand}. Tap to open, hold to preview, hold and drag to move or compare.`}
                  onPointerDown={chipDown(c)} onPointerMove={chipMove} onPointerUp={chipUp(true)} onPointerCancel={chipUp(false)} onContextMenu={(e) => e.preventDefault()}
                  onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) router.push(`/${c.brandKey}/${c.slug}`); }}>
                  <div className="face" style={{ "--c": c.hex }} />
                  <div className="lbl"><b>{c.n}</b><span>{c.brand}</span></div>
                  <button type="button" className="trayx" aria-label={`Remove ${c.n}`} onClick={() => removeSaved(c.id)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M7 7l10 10M17 7 7 17" /></svg></button>
                </div>
              ))}
              {full ? (
                // Full: the blank chip sends what is saved to Samplize, where more can be added.
                <button type="button" className="addchip more" disabled={!items.length} onClick={order}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 16 16 8M9 8h7v7" /></svg>
                  <span>Visit Samplize to Add More</span>
                </button>
              ) : (
                <button type="button" className="addchip" aria-expanded={adding} aria-label={adding ? "Hide suggested colors" : "Suggested colors to add"} onClick={() => setAdding((v) => !v)}><i /></button>
              )}
            </div>
            {hint && n > 1 && <p className="trayhint">Hold a swatch and drag it up to compare</p>}
            <div className="trayfoot">
              <button type="button" className="btn trayorder" disabled={!items.length} onClick={order}>
                {items.length ? `Order ${items.length === n ? "all " : ""}${items.length} ${items.length === 1 ? "sample" : "samples"}` : "Order samples"}
              </button>
              <button type="button" className="traysub" onClick={share}>Share</button>
              <button type="button" className="traysub" onClick={clearAll}>Clear All</button>
            </div>
          </div>
        </section>
      </div>
      {hc && (
        // held: a larger look at the chip with its numbers, gone the moment it is let go
        <div className="holdcard wall" style={{ "--paint": hc.hex, "--pink": ink(hc.hex), "--x": hold.x + "px", "--y": hold.y + "px" }} aria-hidden="true">
          <p>{hc.brand}</p>
          <h3 className="disp">{hc.n}</h3>
          <dl>{featuredSpecs(hc).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        </div>
      )}
      {toastEl}
    </>
  );
}
