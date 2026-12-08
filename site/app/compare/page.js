import Link from "next/link";
import Builder from "../../components/Builder.jsx";
import { colorBySlug, pairSlug } from "../../lib/db.js";
import { PAIRS } from "./pairs.js";

export const metadata = { title: "Compare paint colors side by side", description: "Compare any two to four paint colors from Sherwin-Williams, Benjamin Moore, Behr and Farrow & Ball. See the difference in plain words, with LRV and undertone.", alternates: { canonical: "/compare" } };

export default function Page() {
  const pairs = PAIRS.map((p) => p.map(([b, s]) => colorBySlug(b, s)));
  return (
    <>
      <div className="wrap tool">
        <h1 className="title" style={{ fontSize: "clamp(48px, 9vw, 150px)" }}>Compare colors</h1>
        <p className="lead mut">Pick two to four colors from any brand. You get them side by side, the numbers, and the difference in one sentence.</p>
        <Builder mode="compare" />
      </div>
      <section className="sec">
        <div className="wrap">
          <div className="sechead"><h2 className="title">Most compared</h2></div>
          <div>
            {pairs.map((p) => (
              <Link key={pairSlug(p)} href={`/compare/${pairSlug(p)}`} className="brandrow">
                <h3 className="title" style={{ fontSize: "clamp(22px, 2.6vw, 38px)" }}>{p[0].name} vs {p[1].name}</h3>
                <div className="bar" style={{ background: `linear-gradient(90deg, ${p[0].hex} 50%, ${p[1].hex} 50%)` }} />
                <span className="mut small">LRV {p[0].lrv} and {p[1].lrv}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
