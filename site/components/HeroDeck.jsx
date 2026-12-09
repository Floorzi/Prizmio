"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import FitText from "./FitText.jsx";
import Search from "./Search.jsx";
import SaveButton from "./SaveButton.jsx";
import { ink, fl, BRANDS } from "../lib/ids.js";
import { loadIndex } from "../lib/index-client.js";
import { deckPools, pickDeck, START } from "../lib/deck.js";
import { oklch } from "../../engine/color.mjs";
import { featuredSpecs } from "../lib/specs.js";

// The home page hero: a painted wall, an edge-to-edge headline and a fan deck in front of it.
// One chip per color family. The three sliders set the LRV, saturation and warmth every chip aims for, the
// brand row narrows the paints to one or more brands, and each family shows its closest paint. Pick a chip
// and the whole wall is repainted, and the two buttons follow it: that paint on the left, the
// whole family on the right. The whole hero fits one screen, so nothing here needs a scroll.
const HOME_KEY = "prizmio:home";
const TIPS = {
  LRV: "Light Reflectance Value: how much light a paint reflects, from 0 (black) to 100 (white).",
  Saturation: "How strong the color is, from gray at 0 to vivid at 100.",
  Warmth: "Cooler to the left, warmer to the right. On whites, grays and blacks this is the undertone.",
};
export default function HeroDeck({ colors }) {
  const [fam, setFam] = useState(START.fam), [lrv, setLrv] = useState(START.lrv), [sat, setSat] = useState(START.sat), [warm, setWarm] = useState(START.warm), [brands, setBrands] = useState([]), [pools, setPools] = useState(null), [open, setOpen] = useState(false), [tip, setTip] = useState(null);
  const acc = useRef(null);
  useEffect(() => { loadIndex().then((ix) => setPools(deckPools(ix.list))).catch(() => {}); }, []);
  // The page is remembered for the visit: go to a color's page and come back, and the sliders,
  // the brands and the chip in front are as they were left. (Reset puts back the opening state.)
  const restored = useRef(false);
  useEffect(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem(HOME_KEY) || "null");
      if (v) { setLrv(v.lrv); setSat(v.sat); setWarm(v.warm); setBrands(Array.isArray(v.brands) ? v.brands : []); setFam(v.fam); }
    } catch {}
    restored.current = true;
  }, []);
  useEffect(() => { if (restored.current) try { sessionStorage.setItem(HOME_KEY, JSON.stringify({ lrv, sat, warm, brands, fam })); } catch {} }, [lrv, sat, warm, brands, fam]);
  const deck = useMemo(() => (pools ? pickDeck(pools, lrv, sat, brands, warm) : colors), [pools, lrv, sat, brands, warm, colors]);
  const i = Math.max(0, deck.findIndex((x) => x.fam === fam));
  const router = useRouter();
  const [peek, setPeek] = useState(null), press = useRef(null);
  const stage = useRef(null), c = deck[i], pink = ink(c.hex), hue = oklch(c.hex).h.toFixed(0);
  useEffect(() => { document.documentElement.style.setProperty("--hero-ink", pink); return () => document.documentElement.style.removeProperty("--hero-ink"); }, [pink]);
  useEffect(() => {
    const el = stage.current?.closest(".hero");
    if (!el || !matchMedia("(hover: hover)").matches) return;
    const move = (e) => {
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      el.style.setProperty("--ry", (x * 16).toFixed(2) + "deg");
      el.style.setProperty("--rx", (8 - y * 10).toFixed(2) + "deg");
      el.style.setProperty("--sweep", (x * 60).toFixed(1) + "deg");
    };
    el.addEventListener("pointermove", move);
    return () => el.removeEventListener("pointermove", move);
  }, []);
  useEffect(() => {
    if (!open) return;
    const out = (e) => { if (!acc.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, [open]);
  // Press and hold a chip: that chip grows where it sits on the fan and shows its numbers, for
  // as long as it is held. Slide the finger across the fan and the next chip grows instead.
  // Letting go after a drag brings the last chip to the front; a hold that never moved changes
  // nothing. The grown chip covers its neighbors, so the chip under the finger is read from the
  // finger's angle around the fan's pivot, not from what is drawn there.
  const famAt = (x, y) => {
    const d = stage.current?.querySelector(".deck"); if (!d) return null;
    const r = d.getBoundingClientRect(), h = d.firstElementChild?.offsetHeight || 0;
    const dx = x - r.left, dy = r.top - h * 0.06 - y;
    if (dy <= 0 && Math.abs(dx) < 4) return null;
    const a = Math.atan2(dx, Math.max(dy, 1)) * 180 / Math.PI, m = deck.length;
    return deck[Math.max(0, Math.min(m - 1, Math.round(a / (96 / (m - 1)) + (m - 1) / 2)))]?.fam;
  };
  // The size the held chip grows to: enough to read on a small phone, never out of proportion.
  // It is a real size, not a zoom, so the chip's text is drawn sharp at the larger size.
  const grow = (el) => { const w = el.offsetWidth || 176, k = Math.min(1.9, Math.max(1.35, 176 / w)); return { w: Math.round(w * k), h: Math.round(el.offsetHeight * k) }; };
  const fanDown = (x) => (e) => {
    if (e.button || e.target.closest(".save")) return;
    const p = (press.current = { pid: e.pointerId, x0: e.clientX, y0: e.clientY, held: false, el: e.currentTarget, fam: x.fam, start: x.fam });
    p.lift = () => {
      if (press.current !== p || p.held) return;
      clearTimeout(p.timer); p.held = true;
      try { p.el.setPointerCapture(p.pid); } catch {}
      try { navigator.vibrate?.(8); } catch {}
      setPeek({ fam: x.fam, ...grow(p.el) });
    };
    p.timer = setTimeout(p.lift, e.pointerType === "mouse" ? 380 : 260);
  };
  const fanMove = (e) => {
    const p = press.current; if (!p || e.pointerId !== p.pid) return;
    // a drag need not wait out the hold: it starts the preview at once
    if (!p.held) { if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) <= 8) return; p.lift(); }
    const f = famAt(e.clientX, e.clientY);
    if (f) { if (f !== p.fam) p.dragged = true; p.fam = f; }
    setPeek((v) => (v && v.fam === p.fam ? v : { fam: p.fam, ...(v ? { w: v.w, h: v.h } : grow(p.el)) }));
  };
  const fanUp = (e) => {
    const p = press.current; if (!p || (e && e.pointerId !== p.pid)) return;
    clearTimeout(p.timer); press.current = null;
    // let go after dragging across the fan: the last chip under the finger comes to the front
    if (p.held && p.dragged && e?.type === "pointerup") setFam(p.fam);
    if (p.held) { setPeek(null); skipClick.current = true; setTimeout(() => { skipClick.current = false; }, 350); }
  };
  const skipClick = useRef(false);
  // A tap on another chip brings it to the front and paints the wall. A tap on the chip already
  // in front opens that color's page.
  const pickFan = (x, front) => { if (front) router.push(`/${x.brandKey}/${x.slug}`); else setFam(x.fam); };
  // Reset shows only once something has been moved off the page's opening state.
  const changed = lrv !== START.lrv || sat !== START.sat || warm !== START.warm || brands.length > 0 || fam !== START.fam;
  const reset = () => { setLrv(START.lrv); setSat(START.sat); setWarm(START.warm); setBrands([]); setFam(START.fam); setOpen(false); };
  const n = deck.length, spread = 96 / (n - 1);
  // a grown chip at the edge of the fan would lean off a narrow screen, so it stands nearly upright there
  const tilt = typeof window !== "undefined" && window.innerWidth < 700 ? 7 : 30;
  // Any number of brands can be on at once. None on, or all of them on, both mean every brand.
  const toggle = (key) => pools && setBrands((cur) => {
    if (!key) return [];
    const next = cur.includes(key) ? cur.filter((k) => k !== key) : BRANDS.filter((b) => cur.includes(b.key) || b.key === key).map((b) => b.key);
    return next.length === BRANDS.length ? [] : next;
  });
  const isOn = (key) => (key ? brands.includes(key) : !brands.length);
  const OPTIONS = [{ key: null, name: "All brands" }, ...BRANDS];
  const chosen = !brands.length ? "All brands" : brands.length > 2 ? `${brands.length} brands` : BRANDS.filter((b) => brands.includes(b.key)).map((b) => b.name).join(", ");
  const bar = (label, value, set, track) => (
    <div className="bar">
      <button type="button" className={"tip" + (tip === label ? " on" : "")} aria-describedby={"tip-" + label} onClick={() => setTip((v) => (v === label ? null : label))} onBlur={() => setTip(null)}>{label}<span role="tooltip" id={"tip-" + label}>{TIPS[label]}</span></button>
      <input type="range" min="0" max="100" step="1" aria-label={label} value={value} onChange={(e) => set(+e.target.value)} style={{ "--track": track }} />
      <b>{value}</b>
    </div>
  );
  // The paint's details: above the headline on a phone, in the stage's free top corners when wider.
  const corners = (cls) => (
    <div className={"corners " + cls} aria-hidden={cls === "wd" ? "true" : undefined}>
      <div className="corner tl"><b>{c.brand}</b>{c.n} · {c.code}</div>
      <div className="corner tr"><b>LRV {fl(c.lrv)}</b>{c.hex.toUpperCase()}</div>
    </div>
  );
  const pick = (key, name) => (
    <button key={key || "all"} type="button" aria-pressed={isOn(key)} onClick={() => toggle(key)}>{name}</button>
  );
  return (
    <section className="hero wall" data-hero style={{ "--paint": c.hex, "--pink": pink }}>
      {corners("ph")}
      <div className="herohead">
        <FitText lines={["Choose Your Color"]} maxVh={12} />
      </div>
      <div className="stage" ref={stage}>
        {corners("wd")}
        <div className="deck">
          {deck.map((x, k) => (
            <div key={x.fam} data-fam={x.fam} data-peek={peek?.fam === x.fam || undefined} role="button" tabIndex={0} className="fan" aria-pressed={k === i} aria-label={k === i ? `${x.n}, ${x.fam}. Open this color` : `${x.fam}: paint the wall ${x.n}`}
              onPointerDown={fanDown(x)} onPointerMove={fanMove} onPointerUp={fanUp} onPointerCancel={fanUp} onContextMenu={(e) => e.preventDefault()}
              onClick={() => { if (!skipClick.current) pickFan(x, k === i); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickFan(x, k === i); } }}
              style={{ "--c": x.hex, "--a": (peek?.fam === x.fam ? Math.max(-tilt, Math.min(tilt, (k - (n - 1) / 2) * spread)) : (k - (n - 1) / 2) * spread) + "deg", "--z": (peek?.fam === x.fam ? 70 : k === i ? 40 : 10 - Math.abs(k - (n - 1) / 2) * 6) + "px", ...(peek?.fam === x.fam ? { "--w": peek.w + "px", "--h": peek.h + "px" } : null), zIndex: peek?.fam === x.fam ? 30 : k === i ? 20 : 10 - Math.abs(k - i) }}>
              <span>{x.fam}<small>{x.n}</small></span><u />
              {peek?.fam === x.fam && <dl className="fanspecs" style={{ color: ink(x.hex) }} aria-hidden="true">{featuredSpecs(x).map(([q, v]) => <div key={q}><dt>{q}</dt><dd>{v}</dd></div>)}</dl>}
              {k === i && <SaveButton c={x} />}
            </div>
          ))}
        </div>
      </div>
      <div className="herofoot onpaint">
        <div className="bars">
          {bar("LRV", lrv, setLrv, "linear-gradient(90deg, #111, #fff)")}
          {bar("Saturation", sat, setSat, `linear-gradient(90deg, oklch(0.66 0 0), oklch(0.66 0.21 ${hue}))`)}
          {bar("Warmth", warm, setWarm, "linear-gradient(90deg, #6fa3d6, #d8d8d4 50%, #e7a04e)")}
          <div className={"bar brand" + (changed ? " dirty" : "")}><span>Brand</span>
            <div className="brandseg">{pick(null, "All")}{BRANDS.map((b) => pick(b.key, b.name))}</div>
            <div className="brandmenu" ref={acc}>
              <button type="button" className="acchead" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
                <span>{chosen}</span><i />
              </button>
              <div className={"accpanel" + (open ? " on" : "")} role="listbox" aria-multiselectable="true" aria-label="Brand">
                {OPTIONS.map((o) => (
                  <button key={o.key || "all"} type="button" role="option" aria-selected={isOn(o.key)} tabIndex={open ? 0 : -1} onClick={() => toggle(o.key)}>
                    <span>{o.name}</span><i />
                  </button>
                ))}
              </div>
            </div>
            {changed && <button type="button" className="reset" onClick={reset}>Reset</button>}
          </div>
        </div>
        <Link className="btn o" href={`/${c.brandKey}/${c.slug}`} data-long={c.n.length > 22 ? "2" : c.n.length > 14 ? "1" : undefined}><span>Shop {c.n}</span></Link>
        <Link className="btn main" href={c.famHref}>Shop All {c.plural}</Link>
        <div className="glass"><Search up placeholder="Search colors" /></div>
      </div>
    </section>
  );
}
