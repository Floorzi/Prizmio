import Link from "next/link";
import HeroDeck from "../components/HeroDeck.jsx";
import ColorWall from "../components/ColorWall.jsx";
import Split from "../components/Split.jsx";
import { Chip, paint } from "../components/bits.jsx";
import { popular, colorBySlug, lite, totalCount, familyLists, brandColors, compareData, matchData, pairSlug } from "../lib/db.js";
import { BRANDS } from "../lib/ids.js";
import { buildScheme } from "../lib/schemes.js";

const DECK = [["farrow-ball", "setting-plaster"], ["sherwin-williams", "evergreen-fog"], ["benjamin-moore", "revere-pewter"], ["sherwin-williams", "naval"], ["sherwin-williams", "urbane-bronze"], ["benjamin-moore", "october-mist"], ["farrow-ball", "hague-blue"]];

// A brand's whole range as one band: its colors in hue order, sampled into a gradient.
function spectrum(key) {
  const cs = brandColors(key).filter((c) => c.ok.C > 0.03 && c.ok.L > 0.45 && c.ok.L < 0.8).sort((a, b) => a.ok.h - b.ok.h);
  const stops = [];
  for (let i = 0; i < 48; i++) stops.push(cs[Math.floor((i * cs.length) / 48)].hex);
  return `linear-gradient(90deg, ${stops.map((h, i) => `${h} ${(i / 48 * 100).toFixed(2)}% ${((i + 1) / 48 * 100).toFixed(2)}%`).join(", ")})`;
}

export default function Home() {
  const deck = DECK.map(([b, s]) => lite(colorBySlug(b, s)));
  const total = totalCount();
  const ag = colorBySlug("sherwin-williams", "agreeable-gray"), rg = colorBySlug("sherwin-williams", "repose-gray");
  const cmp = compareData([ag, rg]);
  const naval = colorBySlug("sherwin-williams", "naval"), navalMatch = matchData(naval, null, 1).map((b) => b.list[0]);
  const fog = colorBySlug("sherwin-williams", "evergreen-fog"), pal = buildScheme(fog.hex, "complementary");
  const fams = familyLists().filter((f) => f.colors.length >= 40);
  const mid = (f) => f.colors.slice().sort((a, b) => b.ok.C - a.ok.C)[Math.floor(f.colors.length * 0.3)].hex;
  const rows = [
    { href: `/compare/${pairSlug([ag, rg])}`, h: "Compare", p: "Any two to four colors side by side, with the difference in plain words.", ex: [ag.hex, rg.hex], hover: ag.hex },
    { href: `/match/${naval.id}`, h: "Match", p: "The closest color in every other brand, and how close it really is.", ex: [naval.hex, ...navalMatch.map((m) => m.hex)], hover: naval.hex },
    { href: `/palette/${fog.id}`, h: "Palette", p: "What goes with a color: trim whites, and accents for furniture and decor.", ex: [fog.hex, ...pal.acc.map((a) => a.hex)], hover: fog.hex },
    { href: "/pick", h: "From a photo", p: "Tap anything in a photo and get the paint colors closest to it.", ex: ["#b9a38c", "#6f7f6a", "#2f3d4c"], hover: "#6f7f6a" },
  ];
  return (
    <>
      <HeroDeck colors={deck} total={total} />

      <section className="sec">
        <div className="wrap">
          <div className="sechead"><h2 className="title">All {total.toLocaleString("en-US")}, in one view</h2><p>Hue runs left to right. Light to dark runs top to bottom. Point at any square to read it.</p></div>
        </div>
        <ColorWall total={total} />
      </section>

      <section className="sec">
        <div className="wrap">
          <div className="sechead"><h2 className="title">{ag.name} vs {rg.name}</h2><p>Drag the divider. Every comparison comes with the numbers and a one-sentence answer.</p></div>
          <Split a={cmp.rows[0]} b={cmp.rows[1]} />
          <div className="vd">
            <p className="verdict">{cmp.others[0].verdict}</p>
            <div className="cta" style={{ justifyContent: "flex-end" }}><Link className="btn" href={`/compare/${pairSlug([ag, rg])}`}>Open this comparison</Link><Link className="btn o" href="/compare">Compare any colors</Link></div>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <div className="rows">
            {rows.map((r) => (
              <Link key={r.h} href={r.href} style={paint(r.hover)}>
                <h3 className="title">{r.h}</h3>
                <p>{r.p}</p>
                <div className="ex">{r.ex.map((h, i) => <i key={i} style={{ background: h }} />)}</div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <div className="sechead"><h2 className="title">Most searched</h2><p>The colors people look up by name more than any others.</p></div>
          <div className="rail">{popular().map((c) => <Chip key={c.id} c={c} />)}</div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <div className="sechead"><h2 className="title">By color</h2></div>
          <div className="words disp">{fams.map((f) => <Link key={f.slug} href={`/${f.slug}-paint-colors`} style={{ "--c": mid(f) }}><i />{f.name}</Link>)}</div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <div className="sechead"><h2 className="title">By brand</h2></div>
          <div>
            {BRANDS.map((b) => (
              <Link key={b.key} href={`/${b.key}`} className="brandrow">
                <h3 className="title">{b.name}</h3>
                <div className="bar" style={{ background: spectrum(b.key) }} />
                <span className="mut">{brandColors(b.key).length.toLocaleString("en-US")} colors</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
