import Builder from "../../components/Builder.jsx";
import { Chip } from "../../components/bits.jsx";
import { popular } from "../../lib/db.js";

export const metadata = { title: "Build a color palette around a paint color", description: "See what goes with any paint color: trim whites, the brand's coordinating colors and color-theory accents for furniture and decor.", alternates: { canonical: "/palette" } };

export default function Page() {
  return (
    <>
      <div className="wrap tool">
        <h1 className="title" style={{ fontSize: "clamp(48px, 9vw, 150px)" }}>Build a palette</h1>
        <Builder mode="palette" focus />
      </div>
      <section className="sec">
        <div className="wrap">
          <div className="sechead"><h2 className="title">Popular</h2></div>
          <div className="chips">{popular().map((c) => <Chip key={c.id} c={c} href={`/palette/${c.id}`} />)}</div>
        </div>
      </section>
    </>
  );
}
