import Link from "next/link";
import { notFound } from "next/navigation";
import FitText from "../../../components/FitText.jsx";
import { nameLines } from "../../../lib/names.js";
import Tilt from "../../../components/Tilt.jsx";
import ProfileCompare from "../../../components/ProfileCompare.jsx";
import ProfileMatches from "../../../components/ProfileMatches.jsx";
import ColorMap from "../../../components/ColorMap.jsx";
import Pairings from "../../../components/Pairings.jsx";
import AfterHero from "../../../components/AfterHero.jsx";
import Calculator from "../../../components/Calculator.jsx";
import CopyButton from "../../../components/CopyButton.jsx";
import { Chip, Cta, Dock, HeroInk, paint, fl } from "../../../components/bits.jsx";
import { profile, popular } from "../../../lib/db.js";
import { brandName } from "../../../lib/ids.js";
import { labToHex } from "../../../lib/lab.js";

export const dynamicParams = true;
export const revalidate = 86400;
export const generateStaticParams = () => popular().map((c) => ({ top: c.brandKey, slug: c.slug }));

const APPROX = "Farrow & Ball does not publish screen color values. Hex, RGB and LRV here are approximate.";
const PLAIN = ["Neutral", "White", "Black"];
function intro(c) {
  const fam = c.family.toLowerCase(), ut = c.undertone.toLowerCase(), none = ut === "none";
  if (fam === "white" || fam === "black") return `A ${none ? "" : ut + " "}${fam}.`;
  return none ? `A ${c.tone} ${fam}.` : `A ${c.tone}, ${ut} ${fam}.`;
}
const undertoneWord = (c) => { const h = c.d.hue; return c.undertone === "Warm" ? (h >= 345 || h < 30 ? "red" : h < 70 ? "orange" : "yellow") : h < 190 ? "green" : h < 270 ? "blue" : "purple"; };
const hsl = (rgb) => { const [r, g, b] = rgb.map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0; let h = 0; if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; } return `${Math.round(h)}°, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%`; };

export async function generateMetadata({ params }) {
  const { top, slug } = await params, d = profile(top, slug);
  if (!d) return {};
  const c = d.c, lrv = c.lrv == null ? "" : ` LRV ${c.lrv}.`;
  return {
    title: `${c.n} ${c.code} by ${c.brand}: LRV, undertone and closest matches`,
    description: `${c.n} (${c.code}) is ${intro(c).toLowerCase().replace(/\.$/, "")} from ${c.brand}.${lrv} Hex ${c.hex.toUpperCase()}. Compare it with similar colors and see its closest match in other brands.`,
    alternates: { canonical: `/${top}/${slug}` },
  };
}

export default async function Page({ params }) {
  const { top, slug } = await params;
  if (!brandName(top)) notFound();
  const d = profile(top, slug);
  if (!d) notFound();
  const c = d.c, plain = PLAIN.includes(c.family), lpos = c.lrv == null ? 50 : c.lrv;
  const lrvNote = [c.lrvSource && c.lrvSource !== "published" ? `Not published as an LRV. This value is ${c.lrvSource}.` : "", c.approximate ? APPROX : ""].filter(Boolean).join(" ");
  const L0 = c.d.lab, neutral = labToHex(L0.L, 0, 0), strong = labToHex(L0.L, L0.a * 5, L0.b * 5);
  const best = d.matches[0], far = best && ["loosely related", "similar"].includes(best.label);
  const use = c.interior && c.exterior ? "Interior and exterior" : c.interior ? "Interior" : c.exterior ? "Exterior" : "";
  const stripAt = d.strip.findIndex((s) => s.code === c.code);
  const specs = [
    ["Brand", <Link className="tlink" href={`/${top}`}>{c.brand}</Link>], ["Color number", c.code], ["Color family", c.familyShown], ["Undertone", c.undertone],
    ["LRV", c.lrv == null ? "Not published" : String(c.lrv)], ["Saturation", c.saturation + "%"], use && ["Use", use],
    ["Hex", c.hex.toUpperCase(), true], ["RGB", c.rgb.join(", "), true], ["HSL", hsl(c.rgb), true], ["CIELAB", `${L0.L}, ${L0.a}, ${L0.b}`, true], ["Hue angle", c.d.hue + "°"], ["Chroma", String(c.d.chroma)],
    c.collections.length > 0 && ["Collections", c.collections.join(", ")], c.stripId && ["Color strip", String(c.stripId) + (stripAt >= 0 && d.strip.length > 1 ? `, ${stripAt + 1} of ${d.strip.length}` : "")],
  ].filter(Boolean);
  const half = Math.ceil(specs.length / 2);
  const table = (rows) => (<table><tbody>{rows.map(([k, v, copy]) => <tr key={k}><th scope="row">{k}</th><td>{v}{copy && <CopyButton value={v} />}</td></tr>)}</tbody></table>);
  const byBrand = Object.values(Object.groupBy(d.matches, (m) => m.brandKey)).map((l) => l[0]);
  const qa = [
    [`What is the LRV of ${c.n}?`, c.lrv == null ? `${c.brand} does not publish an LRV for ${c.n}.` : `${c.n} has an LRV of ${c.lrv}. It reflects about ${Math.round(c.lrv)}% of the light that reaches it, which makes it a ${c.tone} color.${lrvNote ? " " + lrvNote : ""}`],
    plain
      ? [`What undertone does ${c.n} have?`, c.undertone === "None" ? `${c.n} sits close to a pure gray, with no clear undertone.` : `${c.n} has a ${c.undertone.toLowerCase()} undertone: a small amount of ${undertoneWord(c)}.`]
      : [`How strong a color is ${c.n}?`, `${c.n} is ${c.saturation}% saturated, measured against the most vivid color possible at the same lightness. ${c.lean || ""}`.trim()],
    [`What is the hex code for ${c.n}?`, `${c.hex.toUpperCase()}, or RGB ${c.rgb.join(", ")}.${c.approximate ? " " + APPROX : ""} A screen can only approximate paint, so check a real sample.`],
    byBrand.length > 0 && [`What is the closest color to ${c.n} in other brands?`, byBrand.map((m) => `${m.brand}: ${m.n} (${m.label})`).join(". ") + ". A match is a different paint, not the same formula."],
    d.whites.length > 0 && [`What white trim goes with ${c.n}?`, `${d.whites.filter((w) => w.pick).length ? c.brand + " pairs it with " + d.whites.filter((w) => w.pick).map((w) => w.n).join(" and ") + ". Other whites" : "Whites"} from ${c.brand} that work: ${d.whites.filter((w) => !w.pick).slice(0, 3).map((w) => w.n).join(", ")}.`],
  ].filter(Boolean);
  const ld = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: qa.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };

  return (
    <div style={paint(c.hex)}>
      <HeroInk hex={c.hex} />
      <header className="phero wall onpaint" data-hero>
        <Tilt />
        <div className="corner tl"><b>{c.brand}</b>{c.code}</div>
        <div className="corner tr"><b>{c.hex.toUpperCase()}</b>RGB {c.rgb.join(", ")}</div>
        <div className="tilt"><Chip c={c} href={false} sub={`${c.brand} · ${c.code}`} /></div>
        <FitText lines={nameLines(c.n)} maxVh={46} />
        <div className="pfoot">
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <p className="lead">{intro(c)}{c.description ? " " + c.description : ""}</p>
            <Cta name={c.n} hex={c.hex} sample={c.sample} shop={c.shop} store={c.store} />
          </div>
          <div className="facts">
            {[[c.familyShown, "Color family"], [c.undertone, "Undertone"], [fl(c.lrv), "LRV"], [c.saturation + "%", "Saturation"]].map(([v, k]) => <div key={k}><b>{v}</b><span>{k}</span></div>)}
          </div>
        </div>
      </header>
      <nav className="subnav" aria-label="On this page"><div className="wrap"><i /><a href="#color">Color</a><a href="#compare">Compare</a>{d.matches.length > 0 && <a href="#matches">Other brands</a>}<a href="#pairings">Pairings</a><a href="#calculator">Calculator</a><a href="#specs">Specs</a><a href="#buy">Buy</a></div></nav>

      <section className="sec" id="color">
        <div className="wrap">
          <h2 className="title" style={{ marginBottom: 32 }}>{plain ? "Lightness and undertone" : "Lightness and saturation"}</h2>
          <div className="inst">
            <div><h3>Light Reflectance Value</h3><div className="bignum disp">{fl(c.lrv)}</div><p className="mut">{c.lrv == null ? "LRV not published." : `Reflects about ${Math.round(c.lrv)}% of light. 0 is black, 100 is white.`}{lrvNote ? " " + lrvNote : ""}</p></div>
            <div className="scale" style={{ background: `linear-gradient(90deg, ${c.lrvBar.join(",")})` }}>
              <span className="lb" style={{ left: 0 }}>0 Darkest</span><span className="lb" style={{ right: 0 }}>100 Lightest</span>
              {c.lrv != null && <><i className="me" style={{ left: c.lrv + "%" }} /><span className="lb t" style={{ "--p": lpos + "%" }}>{c.n} {c.lrv}</span></>}
            </div>
          </div>
          {plain ? (
            <div className="inst">
              <div><h3>Undertone</h3><div className="bignum disp">{c.undertone}</div><p className="mut">{c.undertone === "None" ? "Close to a pure gray." : `A small amount of ${undertoneWord(c)}. Undertone decides whether a neutral feels warm or cool next to the other things in a room.`}</p></div>
              <div className="und">
                {[[neutral, "Pure gray, no undertone"], [c.hex, `${c.n}, as published`], [strong, "The undertone, 5 times stronger"]].map(([h, t]) => <div key={t}><div className="sw" style={{ background: h }} /><p>{t}</p></div>)}
              </div>
            </div>
          ) : (
            <div className="inst">
              <div><h3>Saturation</h3><div className="bignum disp">{c.saturation}%</div><p className="mut">How colorful the paint is, as a share of the most vivid color possible at the same lightness. {c.lean}</p></div>
              <div className="scale" style={{ background: `linear-gradient(90deg, ${c.satBar.gray}, ${c.satBar.vivid})` }}>
                <span className="lb" style={{ left: 0 }}>Gray</span><span className="lb" style={{ right: 0 }}>Most vivid</span>
                <i className="me" style={{ left: c.satBar.pct + "%" }} /><span className="lb t" style={{ "--p": c.satBar.pct + "%" }}>{c.n} {c.saturation}%</span>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="sec" id="compare">
        <div className="wrap">
          <div className="sechead"><h2 className="title">Compare</h2><p>{c.n} beside the {c.brand} colors nearest to it.</p></div>
          <ProfileCompare c={c} strip={d.strip} compare={d.compare} />
          {d.matches.length > 0 && (
            <div id="matches">
              <h3 className="sub title">Closest in other brands</h3>
              <p className="lead" style={{ marginBottom: 28 }}>{far ? `No close match in other brands. The nearest is ${best.n} from ${best.brand}.` : `The closest match is ${best.n} from ${best.brand}: ${best.label}.`}</p>
              <ProfileMatches c={c} matches={d.matches.slice(0, 5)} />
            </div>
          )}
          <h3 className="sub title">All {d.count.toLocaleString("en-US")} {c.brand} colors</h3>
          <ColorMap c={c} />
        </div>
      </section>

      <section className="sec" id="pairings">
        <div className="wrap">
          <div className="sechead"><h2 className="title">Pairings</h2><p>Trim whites from {c.brand}, and accent colors for the furniture and decor in the room.</p></div>
          <Pairings c={c} whites={d.whites} darkest={d.strip.length ? d.strip[d.strip.length - 1].hex : null} />
          {d.coord.length > 0 && (
            <>
              <h3 className="sub title">Coordinating colors from {c.brand}</h3>
              <div className="chips" style={{ maxWidth: 760 }}>{d.coord.map((x) => <Chip key={x.code} c={x} sub={`${x.code} · LRV ${fl(x.lrv)}`} />)}</div>
            </>
          )}
        </div>
      </section>

      <section className="sec" id="calculator">
        <div className="wrap">
          <div className="sechead"><h2 className="title">How much paint</h2></div>
          <Calculator />
        </div>
      </section>

      <section className="sec" id="answers">
        <div className="wrap">
          <div className="sechead"><h2 className="title">Quick answers</h2></div>
          <div>{qa.map(([q, a]) => <div className="qa" key={q}><h3>{q}</h3><p>{a}</p></div>)}</div>
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
        </div>
      </section>

      <section className="sec" id="specs">
        <div className="wrap">
          <div className="sechead"><h2 className="title">Full specs</h2>{c.approximate && <p>{APPROX}</p>}</div>
          <div className="two">{table(specs.slice(0, half))}{table(specs.slice(half))}</div>
        </div>
      </section>

      <section className="sec" id="buy">
        <div className="wrap">
          <div className="buy">
            <div className="sw" style={{ background: c.hex }} />
            <div>
              <h2 className="title">{c.n}</h2>
              <p className="mut">{[c.brand, c.code, c.lrv == null ? "" : "LRV " + c.lrv].filter(Boolean).join(" · ")}. Screens vary, so see a real sample on your wall before you buy.</p>
              <Cta name={c.n} hex={c.hex} sample={c.sample} shop={c.shop} store={c.store} />
            </div>
          </div>
        </div>
      </section>
      <AfterHero><Dock c={c} /></AfterHero>
    </div>
  );
}
