// Shared body of the Palette pages: what goes with one wall color.
import Link from "next/link";
import FitText from "./FitText.jsx";
import Builder from "./Builder.jsx";
import { Wall, Wheel } from "./Pairings.jsx";
import { Chip, HeroInk, paint, fl } from "./bits.jsx";
import { nameLines } from "../lib/names.js";
import { paletteData, profile, hrefOf } from "../lib/db.js";
import { SCHEMES } from "../lib/schemes.js";

export function paletteMeta(c, scheme) {
  const s = scheme && SCHEMES[scheme];
  return {
    title: s ? `${c.name} ${s.name.toLowerCase()} color palette` : `What colors go with ${c.name}`,
    description: `Colors that go with ${c.brand} ${c.name}: trim whites, coordinating colors and ${s ? s.name.toLowerCase() : "color-theory"} accents for furniture and decor.`,
    alternates: { canonical: `/palette/${c.id}${scheme ? "/" + scheme : ""}` },
  };
}

export default function PaletteView({ c, scheme, explicit }) {
  const p = paletteData(c, scheme), d = profile(c.brandKey, c.slug);
  const trim = [...d.whites].sort((a, b) => (b.pick ? 1 : 0) - (a.pick ? 1 : 0));
  const T = trim[0]?.hex || "#fafafa";
  return (
    <div style={paint(c.hex)}>
      <HeroInk hex={c.hex} />
      <header className="phero short wall onpaint" data-hero>
        <div className="corner tl"><b>{c.brand}</b>{c.code}</div>
        <div className="corner tr"><b>LRV {fl(c.lrv)}</b>{c.hex.toUpperCase()}</div>
        <FitText lines={nameLines(c.name)} maxVh={34} as="div" />
        <div className="pfoot">
          <div>
            <h1 className="lead" style={{ fontWeight: 600 }}>{explicit ? `${c.name}: ${p.name.toLowerCase()} palette` : `What goes with ${c.name}`}</h1>
            <p className="lead" style={{ marginTop: 10 }}>{trim.length ? `For trim, ${trim.slice(0, 2).map((w) => w.n).join(" or ")}. ` : ""}For furniture and decor, {p.acc.map((a) => a.n.toLowerCase()).join(", ")}.</p>
          </div>
          <div className="cta" style={{ justifyContent: "flex-end" }}><Link className="btn o" href={hrefOf(c)}>See {c.name}</Link></div>
        </div>
      </header>
      <nav className="subnav" aria-label="Palettes"><div className="wrap"><i />
        {p.schemes.map((s) => <Link key={s.key} href={`/palette/${c.id}/${s.key}`} style={s.key === scheme ? { color: "var(--ink)" } : undefined}>{s.name}</Link>)}
      </div></nav>

      <section className="sec">
        <div className="wrap">
          <div className="sechead"><h2 className="title">{p.name}</h2><p>{p.text} These are colors for sofas, rugs, cushions and art, with the nearest {c.brand} paint under each.</p></div>
          <div className="two">
            <div>
              <Wall P={c.hex} T={T} L={p.large.map((x) => x.hex)} A={p.acc.map((x) => x.hex)} name={c.name} />
              <p className="mut small" style={{ marginTop: 10 }}>A diagram of where each color goes, not a photo.</p>
            </div>
            <div>
              <div className="si" style={{ gridTemplateColumns: "140px minmax(0,1fr)", marginBottom: 28 }}><Wheel hex={c.hex} scheme={scheme} size={140} /><p className="mut">{c.name} sits at the outlined dot. The other dots are the accent hues.</p></div>
              <span className="lab">Accents</span>
              <div className="accrow">
                {p.acc.map((a) => (
                  <div className="acc" key={a.n}>
                    <div className="blk sw" style={{ background: a.hex }} />
                    <h3>{a.n}</h3><p className="mut small">{a.use}</p>
                    {a.paint && <Link className="near" href={a.paint.href}><i className="sw" style={{ background: a.paint.hex }} /><span><b>{a.paint.n}</b><br /><span className="mut small">Nearest paint</span></span></Link>}
                  </div>
                ))}
              </div>
              <span className="lab" style={{ marginTop: 32 }}>Large pieces</span>
              <div className="accrow">{p.large.map((a) => <div className="acc" key={a.n}><div className="blk sw" style={{ background: a.hex, aspectRatio: "4 / 2" }} /><h3>{a.n}</h3><p className="mut small">{a.use}</p></div>)}</div>
            </div>
          </div>
        </div>
      </section>

      {trim.length > 0 && (
        <section className="sec">
          <div className="wrap">
            <div className="sechead"><h2 className="title">Trim and ceiling whites</h2><p>Whites from {c.brand}, from clean to warm.{trim.some((w) => w.pick) ? ` ${c.brand} pairs ${c.name} with ${trim.filter((w) => w.pick).map((w) => w.n).join(" and ")}.` : ""}</p></div>
            <div className="chips">{trim.map((w) => <Chip key={w.code} c={w} sub={`${w.code} · LRV ${fl(w.lrv)}`} />)}</div>
          </div>
        </section>
      )}
      {p.coord.length > 0 && (
        <section className="sec">
          <div className="wrap">
            <div className="sechead"><h2 className="title">Coordinating colors from {c.brand}</h2><p>The colors {c.brand} itself suggests with {c.name}.</p></div>
            <div className="chips" style={{ maxWidth: 760 }}>{p.coord.map((x) => <Chip key={x.code} c={x} sub={`${x.code} · LRV ${fl(x.lrv)}`} />)}</div>
          </div>
        </section>
      )}
      <section className="sec">
        <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <h2 className="title">Try another wall color</h2>
          <div style={{ maxWidth: 620 }}><Builder mode="palette" /></div>
        </div>
      </section>
    </div>
  );
}
