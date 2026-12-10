// Shared body of the Palette pages: what goes with one wall color.
import Link from "next/link";
import Builder from "./Builder.jsx";
import SchemeNav from "./SchemeNav.jsx";
import { Wheel } from "./Pairings.jsx";
import { Chip, HeroInk, paint, fl, ink } from "./bits.jsx";
import { paletteData, profile, hrefOf } from "../lib/db.js";
import { SCHEMES } from "../lib/schemes.js";
import { ogFor, breadcrumbs, colorTrail, ldScript } from "../lib/seo.js";

export function paletteMeta(c, scheme) {
  const s = scheme && SCHEMES[scheme];
  const title = s ? `${c.name} ${s.name.toLowerCase()} color palette` : `What colors go with ${c.name}`;
  const description = `Colors that go with ${c.brand} ${c.name}: trim whites, coordinating colors and ${s ? s.name.toLowerCase() : "color-theory"} accents for furniture and decor.`;
  const url = `/palette/${c.id}${scheme ? "/" + scheme : ""}`;
  return { title, description, alternates: { canonical: url }, ...ogFor(c, { title: title + " | Prizmio", description, url }) };
}

export default function PaletteView({ c, scheme, explicit }) {
  const p = paletteData(c, scheme), d = profile(c.brandKey, c.slug);
  const trim = [...d.whites].sort((a, b) => (b.pick ? 1 : 0) - (a.pick ? 1 : 0));
  // The opening is the palette itself: one full-screen composition where each color takes the share
  // of a room it would cover. Walls most, then trim, then the large pieces, the accents as slim
  // stripes. Paint colors (walls, trim, nearest paints for accents) lead to their own pages.
  const blocks = [
    { hex: c.hex, role: "Walls", n: c.name, grow: 50, wall: true },
    trim[0] && { hex: trim[0].hex, role: "Trim", n: trim[0].n, grow: 14, href: `/${trim[0].brandKey || c.brandKey}/${trim[0].slug}` },
    ...p.large.map((x, i) => ({ hex: x.hex, role: x.use.split(",")[0], n: x.n, grow: [12, 9, 6][i] })),
    ...p.acc.map((x) => ({ hex: x.hex, role: "Accent", n: x.n, grow: 3, href: x.paint?.href })),
  ].filter(Boolean);
  const s = scheme && SCHEMES[scheme];
  const trail = [...colorTrail(c), ["What goes with it", `/palette/${c.id}`], ...(s ? [[s.name, `/palette/${c.id}/${scheme}`]] : [])];
  return (
    <div style={paint(c.hex)}>
      <script type="application/ld+json" dangerouslySetInnerHTML={ldScript([breadcrumbs(trail)])} />
      <HeroInk hex={c.hex} />
      <header className="pboard" data-hero aria-label={`${p.name} palette for ${c.name}`}>
        {blocks.map((b) => {
          const inner = (
            <>
              {b.wall && <h1 className="disp">{explicit ? `${c.name}: ${p.name} palette` : `What goes with ${c.name}`}</h1>}
              {b.grow >= 8 && <span className="pb-lbl"><em>{b.role}</em><b>{b.n}</b></span>}
            </>
          );
          const style = { "--c": b.hex, "--fg": ink(b.hex), "--g": b.grow, flexGrow: b.grow };
          return b.href ? <Link key={b.role + b.n} href={b.href} className="pb" style={style} aria-label={`${b.role}: ${b.n}`}>{inner}</Link> : <div key={b.role + b.n} className={"pb" + (b.wall ? " wall" : "")} style={style}>{inner}</div>;
        })}
      </header>
      <SchemeNav id={c.id} schemes={p.schemes} current={p.key} />

      <section className="sec">
        <div className="wrap">
          <div className="sechead"><h2 className="title">{p.name}</h2></div>
          <div className="two">
            <div><Wheel hex={c.hex} scheme={scheme} size={220} /></div>
            <div>
              <span className="lab">Furniture and decor accents</span>
              <div className="accrow">
                {p.acc.map((a) => (
                  <div className="acc" key={a.n}>
                    <div className="blk sw" style={{ background: a.hex }} />
                    <h3>{a.n}</h3><p className="mut small">{a.use}</p>
                    {a.paint && <Link className="near" href={a.paint.href}><i className="sw" style={{ background: a.paint.hex }} /><span><b>{a.paint.n}</b><br /><span className="mut small">Nearest paint</span></span></Link>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {trim.length > 0 && (
        <section className="sec">
          <div className="wrap">
            <div className="sechead"><h2 className="title">Trim and ceiling whites</h2>{trim.some((w) => w.pick) && <p>{c.brand} pairs it with {trim.filter((w) => w.pick).map((w) => w.n).join(" and ")}.</p>}</div>
            <div className="chips">{trim.map((w) => <Chip key={w.code} c={w} sub={`${w.code} · LRV ${fl(w.lrv)}`} />)}</div>
          </div>
        </section>
      )}
      {p.coord.length > 0 && (
        <section className="sec">
          <div className="wrap">
            <div className="sechead"><h2 className="title">Coordinating colors from {c.brand}</h2></div>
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
