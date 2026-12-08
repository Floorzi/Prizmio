import Builder from "../../components/Builder.jsx";
import { Chip } from "../../components/bits.jsx";
import { popular } from "../../lib/db.js";

export const metadata = { title: "Match a paint color in another brand", description: "Find the closest Sherwin-Williams, Benjamin Moore, Behr or Farrow & Ball color to any paint color, and see how close the match really is.", alternates: { canonical: "/match" } };

export default function Page() {
  return (
    <>
      <div className="wrap tool">
        <h1 className="title" style={{ fontSize: "clamp(48px, 9vw, 150px)" }}>Match a color</h1>
        <p className="lead mut">Pick any color. You get the closest colors in every other brand, and how close each one really is.</p>
        <Builder mode="match" focus />
      </div>
      <section className="sec">
        <div className="wrap">
          <div className="sechead"><h2 className="title">Start with a popular color</h2></div>
          <div className="chips">{popular().map((c) => <Chip key={c.id} c={c} href={`/match/${c.id}`} />)}</div>
        </div>
      </section>
    </>
  );
}
