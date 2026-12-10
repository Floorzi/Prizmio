import Link from "next/link";
import { notFound } from "next/navigation";
import Split from "../../../components/Split.jsx";
import Builder from "../../../components/Builder.jsx";
import SaveButton from "../../../components/SaveButton.jsx";
import { HeroInk, paint, fl } from "../../../components/bits.jsx";
import { parsePair, compareData, pairSlug, colorBySlug } from "../../../lib/db.js";
import { PAIRS } from "../pairs.js";

export const revalidate = 86400;
export const generateStaticParams = () => PAIRS.map((p) => ({ pair: pairSlug(p.map(([b, s]) => colorBySlug(b, s))) }));
const names = (cs) => cs.map((c) => c.name).join(" vs ");

export async function generateMetadata({ params }) {
  const { pair } = await params, cs = parsePair(pair);
  if (!cs) return {};
  const d = compareData(cs);
  return { title: `${names(cs)}: the difference, side by side`, description: `${d.others[0].verdict} ${d.rows.map((r) => `${r.n} LRV ${fl(r.lrv)}`).join(", ")}.`, alternates: { canonical: `/compare/${pair}` } };
}

export default async function Page({ params }) {
  const { pair } = await params, cs = parsePair(pair);
  if (!cs) notFound();
  const d = compareData(cs), [a, b] = d.rows;
  const rows = [["Brand", (r) => r.brand], ["Color number", (r) => r.code], ["LRV", (r) => fl(r.lrv)], ["Color family", (r) => r.familyShown], ["Undertone", (r) => r.undertone], ["Saturation", (r) => r.sat + "%"], ["Hex", (r) => r.hex.toUpperCase()], ["RGB", (r) => r.rgb.join(", ")], ["CIELAB", (r) => `${r.lab.L}, ${r.lab.a}, ${r.lab.b}`]];
  return (
    <>
      <HeroInk hex={a.hex} />
      <h1 className="title" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{names(cs)}</h1>
      <div className="panels" data-hero>
        {d.rows.map((r) => (
          <Link key={r.id} href={r.href} className="panel wall" style={paint(r.hex)} aria-label={`See ${r.n}`}>
            <h2 className="disp">{r.n}</h2>
            <dl><dt>{r.brand}</dt><dd>{r.code}</dd><dt>LRV</dt><dd>{fl(r.lrv)}</dd><dt>Undertone</dt><dd>{r.undertone}</dd></dl>
          </Link>
        ))}
      </div>

      <section className="sec">
        <div className="wrap">
          {d.others.map((o) => <p key={o.id} className="verdict" style={{ maxWidth: "28em", marginBottom: 14 }}>{o.verdict}</p>)}
          {cs.length === 2 && <div style={{ marginTop: 40 }}><Split a={a} b={b} /></div>}
          <div style={{ overflowX: "auto", marginTop: 48 }}>
            <table className="cmp" style={{ minWidth: cs.length > 2 ? 640 : 0 }}>
              <thead><tr><th></th>{d.rows.map((r) => <th key={r.id} style={{ color: "var(--ink)", fontWeight: 700 }}><span className="sw" style={{ display: "inline-block", width: 14, height: 14, background: r.hex, marginRight: 8, verticalAlign: -2 }} />{r.n}</th>)}</tr></thead>
              <tbody>
                {rows.map(([k, f]) => <tr key={k}><th scope="row">{k}</th>{d.rows.map((r) => <td key={r.id}>{f(r)}</td>)}</tr>)}
                <tr><th scope="row">Sample</th>{d.rows.map((r) => <td key={r.id}><a className="tlink" href={r.sample} target="_blank" rel="sponsored noopener">Sample</a></td>)}</tr>
                <tr><th scope="row">Buy</th>{d.rows.map((r) => <td key={r.id}><a className="tlink" href={r.shop} target="_blank" rel="sponsored noopener" aria-label={`Buy ${r.n} at ${r.store}`}>Buy</a></td>)}</tr>
                <tr><th scope="row">Save</th>{d.rows.map((r) => <td key={r.id}><SaveButton c={r} className="inline" /></td>)}</tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <h2 className="title">Change the colors</h2>
          <Builder mode="compare" start={d.rows.map((r) => ({ id: r.id, n: r.n, hex: r.hex, brand: r.brand, code: r.code }))} />
        </div>
      </section>
    </>
  );
}
