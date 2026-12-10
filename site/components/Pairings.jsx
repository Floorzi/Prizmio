"use client";
import { useEffect, useRef, useState } from "react";
import { SCHEMES, SCHEME_KEYS, buildScheme, defaultScheme, ok } from "../lib/schemes.js";
import { oklch } from "../../engine/color.mjs";
import SaveButton from "./SaveButton.jsx";

const HL = { stroke: "#000", strokeOpacity: 0.16 };
// Flat room diagrams. They show which surface takes which color; they are not photos.
export function Wall({ P, T, L, A, name }) {
  return (
    <svg viewBox="0 0 800 520" role="img" aria-label={`Diagram of a wall in ${name} with the chosen trim and decor colors`}>
      <rect width="800" height="520" fill={P} /><rect width="800" height="14" fill={T} /><rect y="470" width="800" height="50" fill="#b9b9b9" /><rect y="444" width="800" height="26" fill={T} {...HL} />
      <rect x="84" y="92" width="196" height="352" fill={T} {...HL} /><rect x="100" y="108" width="164" height="336" fill={T} {...HL} /><rect x="118" y="126" width="128" height="130" fill="none" {...HL} /><rect x="118" y="274" width="128" height="150" fill="none" {...HL} /><circle cx="250" cy="282" r="5" fill="#3a3a3a" />
      <rect x="452" y="96" width="150" height="190" fill="#fafafa" stroke="#111" strokeWidth="3" /><rect x="474" y="118" width="106" height="146" fill={L[0]} /><path d="M492 264v-56a35 35 0 0 1 70 0v56z" fill={A[0]} /><circle cx="560" cy="150" r="14" fill={A[1]} />
      <rect x="336" y="476" width="430" height="24" fill={L[1]} /><rect x="388" y="322" width="330" height="48" rx="6" fill={L[0]} {...HL} /><rect x="372" y="352" width="362" height="80" rx="6" fill={L[0]} {...HL} /><rect x="392" y="432" width="8" height="18" fill={L[2]} /><rect x="706" y="432" width="8" height="18" fill={L[2]} />
      <rect x="404" y="330" width="60" height="60" rx="5" fill={A[0]} /><rect x="470" y="340" width="50" height="50" rx="5" fill={A[2]} /><rect x="644" y="330" width="60" height="60" rx="5" fill={A[1]} />
      <rect x="296" y="398" width="56" height="7" fill={L[2]} /><rect x="321" y="405" width="6" height="45" fill={L[2]} /><rect x="312" y="360" width="24" height="38" rx="8" fill={A[1]} />
    </svg>
  );
}
export function Wheel({ hex, scheme, size = 240 }) {
  const ref = useRef(null);
  useEffect(() => {
    const w = ref.current, g = w.getContext("2d"), O = oklch(hex), s = buildScheme(hex, scheme);
    const css = getComputedStyle(document.documentElement), ik = css.getPropertyValue("--ink").trim(), bg = css.getPropertyValue("--bg").trim();
    g.clearRect(0, 0, 240, 240);
    for (let a = 0; a < 360; a += 2) { g.beginPath(); g.arc(120, 120, 94, ((a - 1.2) * Math.PI) / 180, ((a + 2.4) * Math.PI) / 180); g.strokeStyle = ok(0.7, 0.07, a); g.lineWidth = 20; g.stroke(); }
    const pt = (a, r) => [120 + r * Math.cos((a * Math.PI) / 180), 120 + r * Math.sin((a * Math.PI) / 180)];
    g.strokeStyle = ik; g.lineWidth = 1;
    [O.h, ...s.hues].forEach((a) => { const [x, y] = pt(a, 84); g.beginPath(); g.moveTo(120, 120); g.lineTo(x, y); g.stroke(); });
    s.hues.forEach((a) => { const [x, y] = pt(a, 94); g.beginPath(); g.arc(x, y, 11, 0, 7); g.fillStyle = ok(0.5, s.ca, a); g.fill(); g.strokeStyle = bg; g.lineWidth = 3; g.stroke(); });
    const [x0, y0] = pt(O.h, 94); g.beginPath(); g.arc(x0, y0, 13, 0, 7); g.fillStyle = hex; g.fill(); g.strokeStyle = ik; g.lineWidth = 2; g.stroke();
  }, [hex, scheme]);
  return <canvas ref={ref} width="240" height="240" style={{ width: size, height: size }} role="img" aria-label={`Color wheel showing the ${SCHEMES[scheme].name.toLowerCase()} colors`} />;
}

// Pairings: the wall scene, then one toggle under it.
//   Trim: three recommended trim colors. Picking one shows it in the room and stays on Trim, so
//   several can be tried before moving to Accents. Each can be saved for a sample.
//   Accents: the five color schemes in one row, each shown as its three accent colors. These are
//   furniture and decor, not paint, so they have no sample button.
export default function Pairings({ c, whites }) {
  const ws = [...whites].sort((a, b) => (b.pick ? 1 : 0) - (a.pick ? 1 : 0)).slice(0, 3);
  const [trim, setTrim] = useState(ws[0] || { n: "White", code: "", hex: "#fafafa", lrv: null });
  const [scheme, setScheme] = useState(defaultScheme(c.family)), [tab, setTab] = useState(ws.length ? "Trim" : "Accents");
  const s = buildScheme(c.hex, scheme), L = s.large.map((x) => x.hex), A = s.acc.map((x) => x.hex);
  const options = SCHEME_KEYS.map((k) => ({ k, name: SCHEMES[k].name, acc: buildScheme(c.hex, k).acc.map((x) => x.hex) }));
  return (
    <div className="prs">
      <Wall P={c.hex} T={trim.hex} L={L} A={A} name={c.n} />
      {ws.length > 0 && <div className="seg" role="group" aria-label="Pairings">{["Trim", "Accents"].map((v) => <button key={v} type="button" aria-pressed={tab === v} onClick={() => setTab(v)}>{v}</button>)}</div>}
      {tab === "Trim" ? (
        <div className="prs-trims" role="group" aria-label="Trim color">
          {ws.map((w) => (
            <div key={w.code} className="prs-trim">
              <button type="button" className="prs-tb" aria-pressed={w.code === trim.code} onClick={() => setTrim(w)}>
                <span style={{ background: w.hex }} /><b>{w.n}</b>
              </button>
              <SaveButton c={{ ...w, brandKey: w.brandKey || c.brandKey, brand: w.brand || c.brand }} />
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="prs-accents" role="group" aria-label="Accent colors">
            {options.map((o) => (
              <button key={o.k} type="button" aria-pressed={scheme === o.k} onClick={() => setScheme(o.k)}>
                <span>{o.acc.map((h, i) => <i key={i} style={{ background: h }} />)}</span>
                <b>{o.name}</b>
              </button>
            ))}
          </div>
          <div className="prs-why"><Wheel hex={c.hex} scheme={scheme} size={72} /><p>{s.text}</p></div>
        </>
      )}
    </div>
  );
}
