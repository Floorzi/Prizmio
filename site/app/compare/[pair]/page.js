import Link from "next/link";
import { notFound } from "next/navigation";
import Split from "../../../components/Split.jsx";
import Builder from "../../../components/Builder.jsx";
import FitText from "../../../components/FitText.jsx";
import { Code } from "../../../components/Code.jsx";
import { HeroInk, paint, fl } from "../../../components/bits.jsx";
import { parsePair, compareData, pairSlug, colorBySlug } from "../../../lib/db.js";
import { PAIRS, canonicalOrder } from "../pairs.js";
import { ogFor, breadcrumbs, colorTrail, ldScript } from "../../../lib/seo.js";

export const revalidate = 86400;
export const generateStaticParams = () => PAIRS.map((p) => ({ pair: pairSlug(p.map(([b, s]) => colorBySlug(b, s))) }));
const names = (cs) => cs.map((c) => c.name).join(" vs ");

export async function generateMetadata({ params }) {
  const { pair } = await params, cs = parsePair(pair);
  if (!cs) return {};
  const d = compareData(cs);
  const title = `${names(cs)}: the difference, side by side`, description = `${d.others[0].verdict} ${d.rows.map((r) => `${r.n} LRV ${fl(r.lrv)}`).join(", ")}.`, url = `/compare/${pairSlug(canonicalOrder(cs))}`;
  return { title, description, alternates: { canonical: url }, ...ogFor(cs[0], { title: title + " | Prizmio", description, url }) };
}

// Two colors: the slider is the page's opening (its overlays carry each color's brand, name and
// featured specs, and See plus +), then what the comparison is, the verdict, and only the facts
// the slider does not show. Three or four: a panel each, with a fuller table.
export default async function Page({ params }) {
  const { pair } = await params, cs = parsePair(pair);
  if (!cs) notFound();
  const d = compareData(cs), [a, b] = d.rows, two = cs.length === 2;
  const rows = two
    ? [["Color family", (r) => r.familyShown], ["Undertone", (r) => r.undertone]]
    : [["Brand", (r) => r.brand], ["LRV", (r) => fl(r.lrv)], ["Color family", (r) => r.familyShown], ["Undertone", (r) => r.undertone], ["Saturation", (r) => r.sat + "%"], ["Hex", (r) => r.hex.toUpperCase()], ["RGB", (r) => r.rgb.join(", ")]];
  const trail = [...colorTrail(cs[0]), [names(cs), `/compare/${pairSlug(canonicalOrder(cs))}`]];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={ldScript([breadcrumbs(trail)])} />
      {two ? (
        <div className="mhero"><Split a={a} b={b} see /></div>
      ) : (<><HeroInk hex={a.hex} />
      <div className="panels" data-hero>
        {d.rows.map((r) => (
          <Link key={r.id} href={r.href} className="panel wall" style={paint(r.hex)} aria-label={`See ${r.n}`}>
            <h2 className="disp">{r.n}</h2>
            <dl><dt>{r.brand}</dt><dd><Code>{r.code}</Code></dd><dt>LRV</dt><dd>{fl(r.lrv)}</dd><dt>Undertone</dt><dd>{r.undertone}</dd></dl>
          </Link>
        ))}
      </div></>)}

      <section className="sec cmpsec">
        <div className="wrap">
          <div className="mlist-title"><FitText as="h1" lines={[names(cs)]} maxVh={9} /></div>
          {d.others.map((o) => <p key={o.id} className="verdict" style={{ maxWidth: "28em", marginBottom: 14 }}>{o.verdict}</p>)}
          <div style={{ overflowX: two ? "visible" : "auto", marginTop: 36 }}>
            <table className="cmp" style={{ minWidth: two ? 0 : 640 }}>
              <thead><tr><th></th>{d.rows.map((r) => <th key={r.id} style={{ color: "var(--ink)", fontWeight: 700 }}><span className="sw" style={{ display: "inline-block", width: 14, height: 14, background: r.hex, marginRight: 8, verticalAlign: -2 }} />{r.n}</th>)}</tr></thead>
              <tbody>{rows.map(([k, f]) => <tr key={k}><th scope="row">{k}</th>{d.rows.map((r) => <td key={r.id}>{f(r)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <h2 className="title">Change the colors</h2>
          <Builder mode="compare" start={d.rows.map((r) => ({ id: r.id, n: r.n, hex: r.hex, brand: r.brand, brandKey: r.brandKey, slug: r.slug, code: r.code }))} />
        </div>
      </section>
    </>
  );
}
