"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import FitText from "./FitText.jsx";
import Search from "./Search.jsx";
import { ink, fl } from "../lib/ids.js";

// The home page hero: a painted wall, an edge-to-edge headline and a fan deck in front of it.
// Pick a chip and the whole wall is repainted. The deck leans toward the pointer.
export default function HeroDeck({ colors, total }) {
  const [i, setI] = useState(Math.floor(colors.length / 2));
  const stage = useRef(null), c = colors[i], pink = ink(c.hex);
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
  const n = colors.length, spread = 15;
  return (
    <section className="hero wall" data-hero style={{ "--paint": c.hex, "--pink": pink }}>
      <div className="corner tl"><b>{c.brand}</b>{c.n} · {c.code}</div>
      <div className="corner tr"><b>LRV {fl(c.lrv)}</b>{c.hex.toUpperCase()}</div>
      <div className="herohead">
        <FitText lines={[`${total.toLocaleString("en-US")} paint colors`]} narrow={[total.toLocaleString("en-US"), "paint colors"]} maxVh={34} />
      </div>
      <div className="stage" ref={stage}>
        <div className="deck">
          {colors.map((x, k) => (
            <button key={x.id} type="button" className="fan" aria-pressed={k === i} aria-label={`Paint the wall ${x.n}`} onClick={() => setI(k)}
              style={{ "--c": x.hex, "--a": (k - (n - 1) / 2) * spread + "deg", "--z": (k === i ? 40 : 10 - Math.abs(k - (n - 1) / 2) * 6) + "px", zIndex: k === i ? 20 : 10 - Math.abs(k - i) }}>
              <span>{x.n}<small>{x.code}</small></span><u />
            </button>
          ))}
        </div>
      </div>
      <div className="herofoot">
        <p>Every color from Sherwin-Williams, Benjamin Moore, Behr and Farrow &amp; Ball. Look one up, compare two, or find its closest match in another brand.</p>
        <div className="glass"><Search up placeholder="Search a color name or number" /></div>
        <Link className="open tlink" href={`/${c.brandKey}/${c.slug}`}>Open {c.n}</Link>
      </div>
    </section>
  );
}
