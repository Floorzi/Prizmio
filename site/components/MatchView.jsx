// Shared body of the Match pages: one color, and the closest colors in other brands.
import Link from "next/link";
import Split from "./Split.jsx";
import Builder from "./Builder.jsx";
import SaveButton from "./SaveButton.jsx";
import FitText from "./FitText.jsx";
import { HeroInk, paint, fl } from "./bits.jsx";
import { nameLines } from "../lib/names.js";
import { lite, matchData, hrefOf } from "../lib/db.js";
import { BRANDS, brandName } from "../lib/ids.js";

export function matchMeta(c, brandKey) {
  const groups = matchData(c, brandKey, 1), best = groups.map((g) => g.list[0]).sort((a, b) => a.dE - b.dE)[0];
  const b = brandKey && brandName(brandKey);
  return {
    title: b ? `${c.name} in ${b}: the closest match` : `${c.name} matches in other brands`,
    description: `The closest ${b || "other-brand"} color to ${c.brand} ${c.name} is ${best.n}${b ? "" : " from " + best.brand}: ${best.label}. See how they differ, side by side.`,
    alternates: { canonical: `/match/${c.id}${brandKey ? "/" + brandKey : ""}` },
  };
}

export default function MatchView({ c, brandKey }) {
  const groups = matchData(c, brandKey, brandKey ? 10 : 5), me = lite(c), b = brandKey && brandName(brandKey);
  const best = groups.map((g) => g.list[0]).sort((x, y) => x.dE - y.dE)[0], far = ["loosely related", "similar"].includes(best.label);
  const say = (m) => `${m.n} is ${m.label}${m.diff.length ? ": " + m.diff.join(", ") : ""}.`;
  return (
    <div style={paint(c.hex)}>
      <HeroInk hex={c.hex} />
      <header className="phero short wall onpaint" data-hero>
        <div className="corner tl"><b>{c.brand}</b>{c.code}</div>
        <div className="corner tr"><b>LRV {fl(c.lrv)}</b>{c.hex.toUpperCase()}</div>
        <FitText lines={nameLines(c.name)} maxVh={34} as="div" />
        <div className="pfoot">
          <div>
            <h1 className="lead" style={{ fontWeight: 600 }}>{b ? `${c.name} in ${b}` : `${c.name} in other brands`}</h1>
            <p className="lead" style={{ marginTop: 10 }}>{far ? `Nothing ${b ? "in " + b : "in another brand"} is a close match. The nearest is ${best.n}${b ? "" : " from " + best.brand}.` : `The closest ${b ? b + " color" : "match"} is ${best.n}${b ? "" : " from " + best.brand}: ${best.label}.`}</p>
          </div>
          <div className="cta" style={{ justifyContent: "flex-end" }}><Link className="btn o" href={hrefOf(c)}>See {c.name}</Link></div>
        </div>
      </header>
      <nav className="subnav" aria-label="Brands"><div className="wrap"><i />
        <Link href={`/match/${c.id}`} style={!brandKey ? { color: "var(--ink)" } : undefined}>All brands</Link>
        {BRANDS.filter((x) => x.key !== c.brandKey).map((x) => <Link key={x.key} href={`/match/${c.id}/${x.key}`} style={brandKey === x.key ? { color: "var(--ink)" } : undefined}>{x.name}</Link>)}
      </div></nav>

      {groups.map((g) => (
        <section className="sec" key={g.key}>
          <div className="wrap">
            <div className="sechead"><h2 className="title">{g.brand}</h2><p>{say(g.list[0])}</p></div>
            <div className="two">
              <Split a={me} b={g.list[0]} height="clamp(240px, 30vw, 440px)" />
              <div>
                {g.list.map((x) => (
                  <div key={x.code} className="mt" style={{ cursor: "default" }}>
                    <i className="sw" style={{ background: x.hex }} />
                    <span><b>{x.n}</b><small>{x.code} · LRV {fl(x.lrv)}{x.diff.length ? " · " + x.diff.join(", ") : ""}</small></span>
                    <span className="c3"><small>{x.label}</small><span className="bar"><u style={{ width: Math.max(8, 100 - x.dE * 30) + "%" }} /></span></span>
                    <span className="ml"><Link className="tlink" href={`/compare/${c.id}-vs-${x.id}`}>Compare</Link><a className="tlink" href={x.sample} target="_blank" rel="sponsored noopener">Sample</a><a className="tlink" href={x.shop} target="_blank" rel="sponsored noopener" aria-label={`Buy ${x.n} at ${x.store}`}>Buy</a><SaveButton c={x} className="inline" /></span>
                  </div>
                ))}
                {!brandKey && <div className="cta" style={{ marginTop: 20 }}><Link className="btn sm o" href={`/match/${c.id}/${g.key}`}>More from {g.brand}</Link></div>}
              </div>
            </div>
          </div>
        </section>
      ))}
      <section className="sec">
        <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <h2 className="title">Match another color</h2>
          <div style={{ maxWidth: 620 }}><Builder mode="match" /></div>
        </div>
      </section>
    </div>
  );
}
