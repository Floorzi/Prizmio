import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import FitText from "../../../components/FitText.jsx";
import { nameLines } from "../../../lib/names.js";
import Tilt from "../../../components/Tilt.jsx";
import ProfileCompare from "../../../components/ProfileCompare.jsx";
import ColorMap from "../../../components/ColorMap.jsx";
import Pairings from "../../../components/Pairings.jsx";
import AfterHero from "../../../components/AfterHero.jsx";
import Calculator from "../../../components/Calculator.jsx";
import { ogFor, roomImages, breadcrumbs, colorTrail } from "../../../lib/seo.js";
import { SITE } from "../../../lib/site.js";
import { Code } from "../../../components/Code.jsx";
import CopyButton from "../../../components/CopyButton.jsx";
import RoomScenes from "../../../components/RoomScenes.jsx";
import BallColor from "../../../components/BallColor.jsx";
import { Chip, Cta, Dock, HeroInk, paint, fl } from "../../../components/bits.jsx";
import { profile, popular, colorBySlug, matchLists, bestOf, lite } from "../../../lib/db.js";
import { BRANDS } from "../../../lib/ids.js";
import { brandName } from "../../../lib/ids.js";
import { labToHex } from "../../../lib/lab.js";

export const dynamicParams = true;
export const revalidate = 86400;
export const generateStaticParams = () => popular().map((c) => ({ top: c.brandKey, slug: c.slug }));

const APPROX = "Farrow & Ball does not publish screen color values. Hex, RGB and LRV here are approximate.";
const APPROX_SZ = "Farrow & Ball does not publish screen color values. This color is the one Samplize publishes for its sample of the real paint, and the LRV is calculated from it.";
const PLAIN = ["Neutral", "White", "Black"];
function intro(c) {
  const fam = c.family.toLowerCase(), ut = c.undertone.toLowerCase(), none = ut === "none";
  if (fam === "white" || fam === "black") return `A ${none ? "" : ut + " "}${fam}.`;
  return none ? `A ${c.tone} ${fam}.` : `A ${c.tone}, ${ut} ${fam}.`;
}
// One line on what the undertone is. A cool neutral with no green or blue in it is cool only
// because it carries less yellow than most, so it is described that way.
const undertoneLine = (c) => { const h = c.d.hue; return c.undertone === "None" ? "Close to a pure gray." : c.undertone === "Cool" && (h < 105 || h >= 330) ? "Less yellow than most whites and grays." : `A small amount of ${undertoneWord(c)}.`; };
const undertoneWord = (c) => { const h = c.d.hue; return c.undertone === "Warm" ? (h >= 345 || h < 30 ? "red" : h < 70 ? "orange" : "yellow") : h < 190 ? "green" : h < 270 ? "blue" : "purple"; };
const hsl = (rgb) => { const [r, g, b] = rgb.map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0; let h = 0; if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; } return `${Math.round(h)}°, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%`; };

export async function generateMetadata({ params }) {
  const { top, slug } = await params, d = profile(top, slug);
  if (!d) return {};
  // Owner-approved format (2026-12-09). The title leads with what people type ("sherwin williams
  // agreeable gray") and stays under Google's ~60 characters; the description under ~155.
  const c = d.c;
  const title = `${c.brand} ${c.n} ${c.code}: Undertones & LRV`;
  const description = `${c.n} (${c.code}) by ${c.brand} is ${intro(c).toLowerCase().replace(/\.$/, "")}${c.lrv == null ? "" : `, LRV ${c.lrv}`}. Explore its undertones, pairings and closest matches in other brands.`;
  return {
    title: { absolute: title }, description,
    alternates: { canonical: `/${top}/${slug}` },
    // the living room scene is the share image and the thumbnail search results show (lib/seo.js)
    ...ogFor(c, { title, description, url: `/${top}/${slug}` }),
  };
}

export default async function Page({ params }) {
  const { top, slug } = await params;
  if (!brandName(top)) notFound();
  // another number for the same paint (Benjamin Moore White Dove PM-19 is OC-17): go to its one page
  const own = colorBySlug(top, slug);
  if (own && own.slug !== slug) permanentRedirect(`/${top}/${own.slug}`);
  const d = profile(top, slug);
  if (!d) notFound();
  const c = d.c, plain = PLAIN.includes(c.family), lpos = c.lrv == null ? 50 : c.lrv;
  const approx = c.hexSource === "samplize.com" ? APPROX_SZ : APPROX;
  const lrvNote = c.hexSource === "samplize.com" ? APPROX_SZ : [c.lrvSource && c.lrvSource !== "published" ? `Not published as an LRV. This value is ${c.lrvSource}.` : "", c.approximate ? APPROX : ""].filter(Boolean).join(" ");
  const L0 = c.d.lab, neutral = labToHex(L0.L, 0, 0), strong = labToHex(L0.L, L0.a * 5, L0.b * 5);
  const lists = matchLists(colorBySlug(top, slug), 10), best = bestOf(lists, BRANDS.map((b) => b.key))[0], far = best && best.score < 83;
  const use = c.interior && c.exterior ? "Interior and exterior" : c.interior ? "Interior" : c.exterior ? "Exterior" : "";
  const stripAt = d.strip.findIndex((s) => s.code === c.code);
  const specs = [
    ["Brand", <Link className="tlink" href={`/${top}`}>{c.brand}</Link>], ["Color number", c.code], ["Color family", c.familyShown], ["Undertone", c.undertone],
    ["LRV", c.lrv == null ? "Not published" : String(c.lrv)], ["Saturation", c.saturation + "%"], use && ["Use", use],
    ["Hex", c.hex.toUpperCase(), true], ["RGB", c.rgb.join(", "), true], ["HSL", hsl(c.rgb), true], ["CIELAB", `${L0.L}, ${L0.a}, ${L0.b}`, true], ["Hue angle", c.d.hue + "°"], ["Chroma", String(c.d.chroma)],
    own?.alsoNumbered?.length > 0 && ["Also numbered", own.alsoNumbered.map((x) => x.code).join(", ")],
    c.collections.length > 0 && ["Collections", c.collections.join(", ")], c.stripId && ["Color strip", String(c.stripId) + (stripAt >= 0 && d.strip.length > 1 ? `, ${stripAt + 1} of ${d.strip.length}` : "")],
  ].filter(Boolean);
  const half = Math.ceil(specs.length / 2);
  const table = (rows) => (<table><tbody>{rows.map(([k, v, copy]) => <tr key={k}><th scope="row">{k}</th><td>{v}{copy && <CopyButton value={v} />}</td></tr>)}</tbody></table>);
  const byBrand = BRANDS.filter((b) => b.key !== top && lists[b.key]?.length).map((b) => lists[b.key][0]);
  const qa = [
    [`What is the LRV of ${c.n}?`, c.lrv == null ? `${c.brand} does not publish an LRV for ${c.n}.` : `${c.n} has an LRV of ${c.lrv}.${lrvNote ? " " + lrvNote : ""}`],
    plain
      ? [`What undertone does ${c.n} have?`, c.undertone === "None" ? `${c.n} sits close to a pure gray, with no clear undertone.` : `${c.n} has a ${c.undertone.toLowerCase()} undertone. ${undertoneLine(c)}`]
      : [`How strong a color is ${c.n}?`, `${c.n} is ${c.saturation}% saturated. ${c.lean || ""}`.trim()],
    [`What is the hex code for ${c.n}?`, `${c.hex.toUpperCase()}, or RGB ${c.rgb.join(", ")}.${c.approximate ? " " + approx : ""}`],
    byBrand.length > 0 && [`What is the closest color to ${c.n} in other brands?`, byBrand.map((m) => `${m.brand}: ${m.n}, Match Score ${m.score} (${m.label})`).join(". ") + "."],
    d.whites.length > 0 && [`What white trim goes with ${c.n}?`, `${d.whites.filter((w) => w.pick).length ? c.brand + " pairs it with " + d.whites.filter((w) => w.pick).map((w) => w.n).join(" and ") + ". Other whites" : "Whites"} from ${c.brand} that work: ${d.whites.filter((w) => !w.pick).slice(0, 3).map((w) => w.n).join(", ")}.`],
  ].filter(Boolean);
  // Structured data: the page with its room scenes as its images (for image search), the trail
  // Home > brand > color, and the quick answers.
  const url = SITE + `/${c.brandKey}/${c.slug}`, imgs = roomImages(c).map((i) => ({ "@type": "ImageObject", contentUrl: i.url, url: i.url, caption: i.alt, name: i.alt, width: i.width, height: i.height }));
  const ld = { "@context": "https://schema.org", "@graph": [
    { "@type": "WebPage", "@id": url, url, name: `${c.brand} ${c.n} ${c.code}`, primaryImageOfPage: imgs[0], image: imgs, breadcrumb: { "@id": url + "#trail" }, isPartOf: { "@id": SITE + "/#website" } },
    { ...breadcrumbs(colorTrail(c)), "@id": url + "#trail" },
    { "@type": "FAQPage", mainEntity: qa.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  ] };

  return (
    <div style={paint(c.hex)}>
      <HeroInk hex={c.hex} />
      <BallColor hex={c.hex} />
      <header className="phero wall onpaint" data-hero>
        <Tilt />
        <div className="corner tl"><b>{c.brand}</b>{c.code}</div>
        <div className="corner tr"><b>{c.hex.toUpperCase()}</b>RGB {c.rgb.join(", ")}</div>
        <div className="tilt"><Chip c={c} href={false} sub={<>{c.brand} · <Code>{c.code}</Code></>} /></div>
        <FitText lines={nameLines(c.n)} maxVh={46} />
        <div className="pfoot">
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <p className="lead">{c.description || intro(c)}</p>
            <Cta c={c} />
          </div>
          <div className="facts">
            {[[c.familyShown, "Color family"], [c.undertone, "Undertone"], [fl(c.lrv), "LRV"], [c.saturation + "%", "Saturation"]].map(([v, k]) => <div key={k}><b>{v}</b><span>{k}</span></div>)}
          </div>
        </div>
      </header>
      <nav className="subnav" aria-label="On this page"><div className="wrap"><a href="#color">Color</a><a href="#rooms">In a Room</a><a href="#compare">Compare</a><a href="#pairings">Pairings</a><a href="#specs">Specs</a></div></nav>

      <section className="sec" id="color">
        <div className="wrap">
          <h2 className="title" style={{ marginBottom: 32 }}>{plain ? "Lightness and undertone" : "Lightness and saturation"}</h2>
          <div className="inst">
            <div><h3>LRV</h3><div className="bignum disp">{fl(c.lrv)}</div><p className="mut">{c.lrv == null ? "Not published." : ""}{lrvNote}</p></div>
            <div className="scale" style={{ background: `linear-gradient(90deg, ${c.lrvBar.join(",")})` }}>
              <span className="lb" style={{ left: 0 }}>0 Darkest</span><span className="lb" style={{ right: 0 }}>100 Lightest</span>
              {c.lrv != null && <><i className="me" style={{ left: c.lrv + "%" }} /><span className="lb t" style={{ "--p": lpos + "%" }}>{c.n} {c.lrv}</span></>}
            </div>
          </div>
          {plain ? (
            <div className="inst">
              <div><h3>Undertone</h3><div className="bignum disp">{c.undertone}</div><p className="mut">{undertoneLine(c)}</p></div>
              <div className="und">
                {[[neutral, "Pure gray"], [c.hex, c.n], [strong, "Undertone (Isolated)"]].map(([h, t]) => <div key={t}><div className="sw" style={{ background: h }} /><p>{t}</p></div>)}
              </div>
            </div>
          ) : (
            <div className="inst">
              <div><h3>Saturation</h3><div className="bignum disp">{c.saturation}%</div><p className="mut">{c.lean}</p></div>
              <div className="scale" style={{ background: `linear-gradient(90deg, ${c.satBar.gray}, ${c.satBar.vivid})` }}>
                <span className="lb" style={{ left: 0 }}>Gray</span><span className="lb" style={{ right: 0 }}>Most vivid</span>
                <i className="me" style={{ left: c.satBar.pct + "%" }} /><span className="lb t" style={{ "--p": c.satBar.pct + "%" }}>{c.n} {c.saturation}%</span>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="sec" id="rooms">
        <div className="wrap">
          {/* LATER: a "See in My Room" button goes beside this header, once Paint My Photo (/paint)
              is working for visitors. Owner request, 2026-12-09. */}
          <div className="sechead"><h2 className="title">In a Room</h2></div>
          <RoomScenes c={c} />
        </div>
      </section>

      <section className="sec" id="compare">
        <div className="wrap">
          <div className="sechead"><h2 className="title">Compare</h2></div>
          <ProfileCompare c={c} strip={d.strip} lists={lists} first={best || d.strip.find((x) => x.code !== c.code)} lead={best ? (far ? `No close match. The nearest is ${best.n} from ${best.brand}, Match Score ${best.score}.` : `The closest match is ${best.n} from ${best.brand}, Match Score ${best.score}.`) : ""} />
          <h3 className="sub title">All {c.brand} colors</h3>
          <ColorMap c={c} />
        </div>
      </section>

      <section className="sec" id="pairings">
        <div className="wrap">
          <div className="sechead"><h2 className="title">Pairings</h2></div>
          <Pairings c={c} whites={d.whites} />
          {d.coord.length > 0 && (
            <>
              <h3 className="sub title">Coordinating colors from {c.brand}</h3>
              <div className="chips coordrow" style={{ "--n": d.coord.length }}>{d.coord.map((x) => <Chip key={x.code} c={x} sub={<><Code>{x.code}</Code> · <Code>LRV {fl(x.lrv)}</Code></>} />)}</div>
            </>
          )}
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
          <div className="sechead"><h2 className="title">Full specs</h2>{c.approximate && <p>{approx}</p>}</div>
          <div className="two">{table(specs.slice(0, half))}{table(specs.slice(half))}</div>
        </div>
      </section>

      {/* Buying is the sticky bar's job (Dock): no second Sample and Buy panel down here. */}
      <section className="sec" id="paint">
        <div className="wrap">
          <div className="sechead"><h2 className="title">How Much Paint</h2></div>
          <Calculator />
        </div>
      </section>
      <AfterHero><Dock c={c} /></AfterHero>
    </div>
  );
}
