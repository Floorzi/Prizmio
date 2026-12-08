"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SCHEMES, SCHEME_KEYS, buildScheme, defaultScheme, ok } from "../lib/schemes.js";
import { oklch, hexToLab } from "../../engine/color.mjs";
import { fl, ink } from "../lib/ids.js";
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
function Cabinets({ P, T, name }) {
  const door = (x, y, w, h, k) => (<g key={k}><rect x={x} y={y} width={w} height={h} fill={P} {...HL} /><rect x={x + 16} y={y + 16} width={w - 32} height={h - 32} fill="none" stroke="#000" strokeOpacity=".22" /></g>);
  const xs = [40, 224, 408, 592];
  return (
    <svg viewBox="0 0 800 520" role="img" aria-label={`Diagram of kitchen cabinets in ${name}`}>
      <rect width="800" height="520" fill={T} />
      {xs.map((x) => <g key={x}>{door(x, 36, 168, 170, "u")}<circle cx={x + 84} cy="188" r="4" fill="#3a3a3a" /></g>)}
      <rect x="24" y="252" width="752" height="16" fill="#ededed" {...HL} />
      {xs.map((x) => <g key={x}>{door(x, 272, 168, 52, "d")}{door(x, 328, 168, 136, "l")}<rect x={x + 64} y="294" width="40" height="5" rx="2" fill="#3a3a3a" /><rect x={x + 64} y="346" width="40" height="5" rx="2" fill="#3a3a3a" /></g>)}
      <rect x="40" y="464" width="720" height="14" fill="#222" /><rect y="478" width="800" height="42" fill="#b9b9b9" />
    </svg>
  );
}
function Exterior({ P, T, D, name }) {
  const lines = []; for (let y = 96; y < 470; y += 17) lines.push(<line key={y} x1="120" x2="680" y1={y} y2={y} stroke="#000" strokeOpacity=".12" />);
  return (
    <svg viewBox="0 0 800 520" role="img" aria-label={`Diagram of a house exterior in ${name}`}>
      <rect width="800" height="520" fill="#e4e4e4" /><rect y="466" width="800" height="54" fill="#b9b9b9" /><clipPath id="hs"><path d="M400 70 688 214V466H112V214Z" /></clipPath><g clipPath="url(#hs)"><rect width="800" height="520" fill={P} />{lines}</g>
      <path d="M92 222 400 62 708 222" fill="none" stroke="#2b2b2b" strokeWidth="14" strokeLinejoin="round" /><rect x="112" y="214" width="12" height="252" fill={T} /><rect x="676" y="214" width="12" height="252" fill={T} />
      {[168, 512].map((x) => <g key={x}><rect x={x} y="262" width="120" height="150" fill={T} {...HL} /><rect x={x + 9} y="271" width="102" height="132" fill="#8e8e8e" /><rect x={x + 57} y="271" width="6" height="132" fill={T} /><rect x={x + 9} y="334" width="102" height="6" fill={T} /></g>)}
      <rect x="346" y="278" width="108" height="188" fill={T} {...HL} /><rect x="357" y="289" width="86" height="177" fill={D} /><circle cx="430" cy="384" r="4" fill="#c9c9c9" />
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

const whiteNote = (w, lv) => { const gap = w.lrv == null ? NaN : w.lrv - lv, c = isNaN(gap) ? "" : `${gap >= 24 ? "Clear" : gap >= 20 ? "Gentle" : "Low"} contrast, `; return `${c}${hexToLab(w.hex).b >= 5 ? "warm" : "clean"} white`; };

// Pairings: what goes with this wall color, as one flow.
//   The room is the result: it redraws with every choice.
//   1. Color scheme: the five color-theory options, each shown as the wall with its three
//      accents on it, so the choice is visible before it is made.
//   2. Trim and ceiling: the whites, by name.
//   The palette under them lists everything in the room, wall to accents, as one paint card.
export default function Pairings({ c, whites, darkest }) {
  const ws = [...whites].sort((a, b) => (b.pick ? 1 : 0) - (a.pick ? 1 : 0));
  const [trim, setTrim] = useState(ws[0] || { n: "White", code: "", hex: "#fafafa", lrv: null });
  const [scheme, setScheme] = useState(defaultScheme(c.family)), [view, setView] = useState("Wall");
  const s = buildScheme(c.hex, scheme), L = s.large.map((x) => x.hex), A = s.acc.map((x) => x.hex), lv = c.lrv ?? 50;
  const options = SCHEME_KEYS.map((k) => ({ k, name: SCHEMES[k].name, acc: buildScheme(c.hex, k).acc.map((x) => x.hex) }));
  const card = [
    { role: "Wall", n: c.n, hex: c.hex },
    { role: "Trim", n: trim.n, hex: trim.hex },
    ...s.large.map((x) => ({ role: x.use.split(",")[0], n: x.n, hex: x.hex })),
    ...s.acc.map((x) => ({ role: "Accent", n: x.n, hex: x.hex })),
  ];
  return (
    <div className="prs">
      <div className="prs-room">
        <div className="seg" role="group" aria-label="Room">{["Wall", "Cabinets", "Exterior"].map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{v}</button>)}</div>
        {view === "Wall" ? <Wall P={c.hex} T={trim.hex} L={L} A={A} name={c.n} /> : view === "Cabinets" ? <Cabinets P={c.hex} T={trim.hex} name={c.n} /> : <Exterior P={c.hex} T={trim.hex} D={darkest || "#2b2b2b"} name={c.n} />}
      </div>

      <div className="prs-pick">
        <section>
          <h3><i>1</i>Color scheme</h3>
          <div className="prs-schemes" role="group" aria-label="Color scheme">
            {options.map((o) => (
              <button key={o.k} type="button" className="prs-scheme" aria-pressed={scheme === o.k} onClick={() => setScheme(o.k)}>
                <span className="prs-mini" style={{ background: c.hex }}>{o.acc.map((h, i) => <i key={i} style={{ background: h }} />)}</span>
                <b>{o.name}</b>
              </button>
            ))}
          </div>
          <div className="prs-why">
            <Wheel hex={c.hex} scheme={scheme} size={84} />
            <p>{s.text}</p>
          </div>
        </section>

        {ws.length > 0 && (
          <section>
            <h3><i>2</i>Trim and ceiling</h3>
            <div className="prs-whites" role="group" aria-label="Trim and ceiling white">
              {ws.map((w) => (
                <button key={w.code} type="button" className="prs-white" aria-pressed={w.code === trim.code} onClick={() => setTrim(w)}>
                  <span style={{ background: w.hex }} /><b>{w.n}</b>
                </button>
              ))}
            </div>
            <p className="prs-note">LRV {fl(trim.lrv)} · {whiteNote(trim, lv)}{trim.pick ? ` · ${c.brand} pairs it with this one` : ""}</p>
            {trim.slug && <div className="cta"><Link className="btn sm o" href={`/${c.brandKey}/${trim.slug}`}>See {trim.n}</Link>{trim.sample && <a className="btn sm o" href={trim.sample} target="_blank" rel="sponsored noopener">Sample</a>}<SaveButton c={{ ...trim, brandKey: trim.brandKey || c.brandKey, brand: trim.brand || c.brand }} className="inline" /></div>}
          </section>
        )}
      </div>

      <div className="prs-card" aria-label="The palette">
        {card.map((x, i) => <div key={i} style={{ background: x.hex, color: ink(x.hex) }}><small>{x.role}</small><b>{x.n}</b></div>)}
      </div>
      <div className="cta prs-go"><Link className="btn" href={`/palette/${c.id}/${scheme}`}>See this palette</Link></div>
    </div>
  );
}
