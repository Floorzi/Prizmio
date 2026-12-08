import Link from "next/link";
import { notFound } from "next/navigation";
import ColorWall from "../../components/ColorWall.jsx";
import ChipBrowser from "../../components/ChipBrowser.jsx";
import { brandColors, familyList, familyLists, lite } from "../../lib/db.js";
import { BRANDS, brandName } from "../../lib/ids.js";

export const generateStaticParams = () => [...BRANDS.map((b) => ({ top: b.key })), ...familyLists().map((f) => ({ top: `${f.slug}-paint-colors` }))];
export const dynamicParams = false;
const byLight = (a, b) => (b.lrv ?? 0) - (a.lrv ?? 0);
const row = (c) => { const l = lite(c); return { n: l.n, code: l.code, hex: l.hex, lrv: l.lrv, slug: l.slug, brandKey: l.brandKey, brand: l.brand, family: l.family }; };

export async function generateMetadata({ params }) {
  const { top } = await params, f = familyList(top), b = brandName(top);
  if (b) return { title: `${b} paint colors: all ${brandColors(top).length.toLocaleString("en-US")}, with LRV`, description: `Every ${b} paint color with its LRV, undertone and hex. Compare any two and find the closest match in other brands.`, alternates: { canonical: `/${top}` } };
  if (f) return { title: `${f.name} paint colors: ${f.colors.length} to compare, with LRV`, description: `${f.colors.length} ${f.name.toLowerCase()} paint colors from Sherwin-Williams, Benjamin Moore, Behr and Farrow & Ball, each with its LRV. Sort light to dark and compare.`, alternates: { canonical: `/${top}` } };
  return {};
}

export default async function Page({ params }) {
  const { top } = await params, b = brandName(top);
  if (b) {
    const cs = brandColors(top), sorted = [...cs].sort(byLight), n = cs.length.toLocaleString("en-US");
    const fams = Object.entries(Object.groupBy(cs, (c) => c.family)).sort((x, y) => y[1].length - x[1].length);
    return (
      <>
        <div className="wrap phead">
          <h1 className="title" style={{ fontSize: "clamp(48px, 9vw, 150px)" }}>{b}</h1>
          <p className="lead">All {n} {b} paint colors. {fams.slice(0, 3).map(([f, l]) => `${l.length.toLocaleString("en-US")} ${f.toLowerCase()}${["Neutral", "White", "Black", "Brown", "Pink", "Purple"].includes(f) ? "s" : "s"}`).join(", ")} and more, each with its LRV, undertone and closest matches.</p>
        </div>
        <ColorWall brandKey={top} total={cs.length} />
        <section className="sec">
          <div className="wrap">
            <div className="sechead"><h2 className="title">Browse {b}</h2><p>Point at the wall above to read any square, or filter the chips below.</p></div>
            <ChipBrowser brandKey={top} initial={sorted.slice(0, 96).map(row)} total={cs.length} />
          </div>
        </section>
      </>
    );
  }
  const f = familyList(top);
  if (!f) notFound();
  const sorted = [...f.colors].sort(byLight), withLrv = sorted.filter((c) => c.lrv != null);
  const per = BRANDS.map((x) => [x.name, f.colors.filter((c) => c.brandKey === x.key).length]).filter((x) => x[1]);
  const others = familyLists().filter((x) => x.slug !== f.slug && x.colors.length >= 30);
  return (
    <>
      <div className="wrap phead">
        <h1 className="title" style={{ fontSize: "clamp(44px, 8vw, 132px)" }}>{f.name} paint colors</h1>
        <p className="lead">{f.colors.length.toLocaleString("en-US")} {f.name.toLowerCase()} paint colors: {per.map(([nm, k]) => `${k} from ${nm}`).join(", ")}.{withLrv.length > 1 ? ` The lightest is ${withLrv[0].name} (LRV ${withLrv[0].lrv}) and the darkest is ${withLrv[withLrv.length - 1].name} (LRV ${withLrv[withLrv.length - 1].lrv}).` : ""}</p>
      </div>
      <section className="sec" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <ChipBrowser items={sorted.map(row)} initial={sorted.slice(0, 96).map(row)} total={sorted.length} />
          <p className="mut small" style={{ marginTop: 28 }}>This list is our own grouping, measured from each color&apos;s lightness, strength and hue, with the same rule for every brand.</p>
        </div>
      </section>
      <section className="sec">
        <div className="wrap">
          <div className="sechead"><h2 className="title">More colors</h2></div>
          <div className="words disp">{others.map((x) => <Link key={x.slug} href={`/${x.slug}-paint-colors`} style={{ "--c": x.colors[Math.floor(x.colors.length / 2)].hex }}><i />{x.name}</Link>)}</div>
        </div>
      </section>
    </>
  );
}
