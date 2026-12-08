"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import FitText from "./FitText.jsx";
import Search from "./Search.jsx";
import SaveButton from "./SaveButton.jsx";
import { ink, fl, BRANDS } from "../lib/ids.js";
import { loadIndex } from "../lib/index-client.js";
import { deckPools, pickDeck, START } from "../lib/deck.js";
import { oklch } from "../../engine/color.mjs";

// The home page hero: a painted wall, an edge-to-edge headline and a fan deck in front of it.
// One chip per color family. The three sliders set the LRV, saturation and warmth every chip aims for, the
// brand row narrows the paints to one or more brands, and each family shows its closest paint. Pick a chip
// and the whole wall is repainted, and the two buttons follow it: that paint on the left, the
// whole family on the right. The whole hero fits one screen, so nothing here needs a scroll.
const TIPS = {
  LRV: "Light Reflectance Value: how much light a paint reflects, from 0 (black) to 100 (white).",
  Saturation: "How strong the color is, from gray at 0 to vivid at 100.",
  Warmth: "Cooler to the left, warmer to the right. On whites, grays and blacks this is the undertone.",
};
export default function HeroDeck({ colors }) {
  const [fam, setFam] = useState(START.fam), [lrv, setLrv] = useState(START.lrv), [sat, setSat] = useState(START.sat), [warm, setWarm] = useState(START.warm), [brands, setBrands] = useState([]), [pools, setPools] = useState(null), [open, setOpen] = useState(false), [tip, setTip] = useState(null);
  const acc = useRef(null);
  useEffect(() => { loadIndex().then((ix) => setPools(deckPools(ix.list))).catch(() => {}); }, []);
  const deck = useMemo(() => (pools ? pickDeck(pools, lrv, sat, brands, warm) : colors), [pools, lrv, sat, brands, warm, colors]);
  const i = Math.max(0, deck.findIndex((x) => x.fam === fam));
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
  // Reset shows only once something has been moved off the page's opening state.
  const changed = lrv !== START.lrv || sat !== START.sat || warm !== START.warm || brands.length > 0 || fam !== START.fam;
  const reset = () => { setLrv(START.lrv); setSat(START.sat); setWarm(START.warm); setBrands([]); setFam(START.fam); setOpen(false); };
  const n = deck.length, spread = 96 / (n - 1);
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
            <div key={x.fam} role="button" tabIndex={0} className="fan" aria-pressed={k === i} aria-label={`${x.fam}: paint the wall ${x.n}`}
              onClick={() => setFam(x.fam)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFam(x.fam); } }}
              style={{ "--c": x.hex, "--a": (k - (n - 1) / 2) * spread + "deg", "--z": (k === i ? 40 : 10 - Math.abs(k - (n - 1) / 2) * 6) + "px", zIndex: k === i ? 20 : 10 - Math.abs(k - i) }}>
              <span>{x.fam}<small>{x.n}</small></span><u />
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
            <div className="seg">{pick(null, "All")}{BRANDS.map((b) => pick(b.key, b.name))}</div>
            <div className="acc" ref={acc}>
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
