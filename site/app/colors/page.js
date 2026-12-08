import Link from "next/link";
import { familyLists, brandColors } from "../../lib/db.js";
import { BRANDS } from "../../lib/ids.js";

export const metadata = { title: "Paint colors by color and by brand", description: "Browse paint colors by color word, from white and greige to sage green and navy blue, or by brand.", alternates: { canonical: "/colors" } };

export default function Page() {
  const fams = familyLists();
  return (
    <>
      <div className="wrap phead"><h1 className="title" style={{ fontSize: "clamp(48px, 9vw, 150px)" }}>Paint colors</h1><p className="lead">Pick a color word or a brand.</p></div>
      <section className="sec" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="words disp">{fams.map((f) => <Link key={f.slug} href={`/${f.slug}-paint-colors`} style={{ "--c": f.colors[Math.floor(f.colors.length / 2)].hex }}><i />{f.name}</Link>)}</div>
        </div>
      </section>
      <section className="sec">
        <div className="wrap">
          <div className="words disp">{BRANDS.map((b) => <Link key={b.key} href={`/${b.key}`} style={{ "--c": "var(--ink)" }}><i />{b.name} <span className="mut" style={{ fontSize: ".4em" }}>{brandColors(b.key).length.toLocaleString("en-US")}</span></Link>)}</div>
        </div>
      </section>
    </>
  );
}
