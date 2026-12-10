import Link from "next/link";
import { notFound } from "next/navigation";
import ColorWall from "../../components/ColorWall.jsx";
import ChipBrowser from "../../components/ChipBrowser.jsx";
import { brandColors, familyList, familyLists, lite } from "../../lib/db.js";
import { BRANDS, brandName } from "../../lib/ids.js";
import { breadcrumbs, ldScript } from "../../lib/seo.js";
import { SITE } from "../../lib/site.js";
// Structured data for a list page: the trail Home > list, and its first colors as an ordered list.
const listLd = (name, path, cs) => ldScript([breadcrumbs([["Home", "/"], [name, path]]), { "@type": "ItemList", name, url: SITE + path, numberOfItems: cs.length, itemListElement: cs.slice(0, 50).map((c, i) => ({ "@type": "ListItem", position: i + 1, name: `${c.brand} ${c.name}`, url: SITE + `/${c.brandKey}/${c.slug}` })) }]);

export const generateStaticParams = () => [...BRANDS.map((b) => ({ top: b.key })), ...familyLists().map((f) => ({ top: `${f.slug}-paint-colors` }))];
export const dynamicParams = false;
const byLight = (a, b) => (b.lrv ?? 0) - (a.lrv ?? 0);
const row = (c) => { const l = lite(c); return { n: l.n, code: l.code, hex: l.hex, lrv: l.lrv, slug: l.slug, brandKey: l.brandKey, brand: l.brand, family: l.family }; };

export async function generateMetadata({ params }) {
  const { top } = await params, f = familyList(top), b = brandName(top);
  if (b) return { title: `${b} paint colors, with LRV`, description: `Every ${b} paint color with its LRV, undertone and hex. Compare any two and find the closest match in other brands.`, alternates: { canonical: `/${top}` } };
  if (f) return { title: `${f.name} paint colors, with LRV`, description: `${f.name} paint colors from Sherwin-Williams, Benjamin Moore, Behr and Farrow & Ball, each with its LRV. Sort light to dark and compare.`, alternates: { canonical: `/${top}` } };
  return {};
}

export default async function Page({ params }) {
  const { top } = await params, b = brandName(top);
  if (b) {
    const cs = brandColors(top), sorted = [...cs].sort(byLight), n = cs.length.toLocaleString("en-US");
    const fams = Object.entries(Object.groupBy(cs, (c) => c.family)).sort((x, y) => y[1].length - x[1].length);
    return (
      <>
        <script type="application/ld+json" dangerouslySetInnerHTML={listLd(`${b} paint colors`, `/${top}`, sorted)} />
        <div className="wrap phead">
          <h1 className="title" style={{ fontSize: "clamp(48px, 9vw, 150px)" }}>{b}</h1>
        </div>
        <ColorWall brandKey={top} total={cs.length} />
        <section className="sec">
          <div className="wrap">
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
      <script type="application/ld+json" dangerouslySetInnerHTML={listLd(`${f.name} paint colors`, `/${top}`, sorted)} />
      <div className="wrap phead">
        <h1 className="title" style={{ fontSize: "clamp(44px, 8vw, 132px)" }}>{f.name} paint colors</h1>
      </div>
      <section className="sec" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <ChipBrowser items={sorted.map(row)} initial={sorted.slice(0, 96).map(row)} total={sorted.length} />
          <p className="mut small" style={{ marginTop: 28 }}>Our own grouping, by measured lightness, strength and hue.</p>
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
