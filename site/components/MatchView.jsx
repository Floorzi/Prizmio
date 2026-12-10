// Shared body of the Match pages: the ten closest colors to one color, ranked by Match Score.
// /match/<id> starts on All brands; /match/<id>/<brand> starts with that brand picked.
import Link from "next/link";
import Builder from "./Builder.jsx";
import MatchList from "./MatchList.jsx";
import { lite, matchLists, bestOf } from "../lib/db.js";
import { BRANDS, brandName } from "../lib/ids.js";
import { ogFor, breadcrumbs, colorTrail, ldScript } from "../lib/seo.js";
import { SITE } from "../lib/site.js";

const ALL = BRANDS.map((b) => b.key);
export function matchMeta(c, brandKey) {
  const best = bestOf(matchLists(c, 1), brandKey ? [brandKey] : ALL)[0], b = brandKey && brandName(brandKey);
  const title = b ? `${c.name} in ${b}: the closest match` : `${c.name}: the closest match in every brand`;
  const description = `The closest ${b ? b + " color" : "paint color"} to ${c.brand} ${c.name} is ${best.n}${b ? "" : " from " + best.brand}, with a Match Score of ${best.score} (${best.label}). The ten closest, ranked and side by side.`;
  const url = `/match/${c.id}${brandKey ? "/" + brandKey : ""}`;
  return { title, description, alternates: { canonical: url }, ...ogFor(c, { title: title + " | Prizmio", description, url }) };
}

export default function MatchView({ c, brandKey }) {
  const lists = matchLists(c, 10), me = lite(c), b = brandKey && brandName(brandKey);
  // Structured data: the trail Home > brand > color > matches (> brand), and the ten closest as a ranked list.
  const path = `/match/${c.id}${brandKey ? "/" + brandKey : ""}`, top = bestOf(lists, brandKey ? [brandKey] : ALL).slice(0, 10);
  const trail = [...colorTrail(c), ["Closest matches", `/match/${c.id}`], ...(b ? [[b, path]] : [])];
  const ld = [breadcrumbs(trail), { "@type": "ItemList", name: b ? `Closest ${b} matches for ${c.name}` : `Closest matches for ${c.name}`, url: SITE + path, itemListOrder: "https://schema.org/ItemListOrderDescending", numberOfItems: top.length, itemListElement: top.map((m, i) => ({ "@type": "ListItem", position: i + 1, name: `${m.brand} ${m.n}`, url: SITE + `/${m.brandKey}/${m.slug}` })) }];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={ldScript(ld)} />
      <MatchList c={me} lists={lists} brands={brandKey ? [brandKey] : undefined} hero title={b ? `Closest ${b} matches for ${c.name}` : `Closest matches for ${c.name}`} />
      <section className="mview">
        <div className="wrap">
          {/* Each brand's own match page, for search: one quiet line, the color named once. */}
          <p className="mbrands"><span>Closest to {c.name} in</span>{BRANDS.filter((x) => x.key !== brandKey && x.key !== c.brandKey).map((x) => <Link key={x.key} href={`/match/${c.id}/${x.key}`}>{x.name}</Link>)}{brandKey && <Link href={`/match/${c.id}`}>All brands</Link>}</p>
        </div>
      </section>
      <section className="sec">
        <div className="wrap" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <h2 className="title">Match another color</h2>
          <div style={{ maxWidth: 620 }}><Builder mode="match" /></div>
        </div>
      </section>
    </>
  );
}
