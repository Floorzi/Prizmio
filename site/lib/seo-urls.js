// Every address Prizmio wants found in search, grouped for the sitemaps (app/sitemaps/sitemap.js,
// indexed by app/sitemap.xml/route.js). One sitemap holds at most 50,000 addresses, so each kind
// of page gets its own:
//   core     home, tools, brand pages, color-word lists and every color page
//   match    each color's closest match in every brand ("[color] equivalent")
//   brands   each color's closest colors in each other brand ("[color] in Benjamin Moore")
//   palette  what goes with each color
//   compare  the comparisons people search: each color against its two nearest colors in its own
//            brand ("agreeable gray vs repose gray"), the listed pairs, and for the most searched
//            colors their closest color in each other brand ("alabaster vs white dove")
// Left out on purpose: the five color-scheme pages under each palette (near copies of the palette
// page that would thin the site's standing in search), alias numbers (they redirect), and
// My Palette (one visitor's own colors).
import { db, familyLists, popular, colorBySlug, pairSlug, matchLists } from "./db.js";
import { BRANDS } from "./ids.js";
import { PAIRS, canonicalOrder } from "../app/compare/pairs.js";
import { paintLab, deltaE2000 } from "../../engine/color.mjs";
import { roomImages } from "./seo.js";

export const KINDS = ["core", "match", "brands", "palette", "compare"];
let memo = null;

function comparePairs() {
  const { raw } = db(), seen = new Set(), out = [];
  const push = (cs) => { const o = canonicalOrder(cs), k = pairSlug(o); if (!seen.has(k)) { seen.add(k); out.push(k); } };
  for (const p of PAIRS) { const cs = p.map(([b, s]) => colorBySlug(b, s)); if (cs.every(Boolean)) push(cs); }
  for (const { key } of BRANDS) {
    const cs = raw[key].colors, L = cs.map(paintLab);
    for (let i = 0; i < cs.length; i++) {
      // a quick straight-line distance finds the dozen nearest, CIEDE2000 picks the two
      const near = [];
      for (let j = 0; j < cs.length; j++) {
        if (j === i || cs[j].name === cs[i].name) continue;
        const d = (L[i].L - L[j].L) ** 2 + (L[i].a - L[j].a) ** 2 + (L[i].b - L[j].b) ** 2;
        if (near.length < 12) { near.push([d, j]); near.sort((p, q) => p[0] - q[0]); } else if (d < near[11][0]) { near[11] = [d, j]; near.sort((p, q) => p[0] - q[0]); }
      }
      near.map(([, j]) => [deltaE2000(L[i], L[j]), j]).sort((p, q) => p[0] - q[0]).slice(0, 2).forEach(([, j]) => push([cs[i], cs[j]]));
    }
  }
  for (const p of popular()) {
    const c = db().byId.get(p.id), lists = matchLists(c, 1);
    for (const { key } of BRANDS) { if (key === c.brandKey) continue; const m = lists[key]?.[0]; if (m) push([c, db().byId.get(m.id)]); }
  }
  return out;
}

// Each color page's images (its room scenes), by address, for the image sitemap.
let imgMemo = null;
export function seoImages() {
  return (imgMemo ||= new Map(db().all.map((c) => [`/${c.brandKey}/${c.slug}`, roomImages({ ...c, n: c.name }).map((i) => i.url)])));
}

export function seoUrls() {
  if (memo) return memo;
  const all = db().all;
  memo = {
    core: ["/", "/sphere", "/match", "/pick", "/compare", "/colors", ...BRANDS.map((b) => "/" + b.key), ...familyLists().map((f) => `/${f.slug}-paint-colors`), ...all.map((c) => `/${c.brandKey}/${c.slug}`)],
    match: all.map((c) => `/match/${c.id}`),
    brands: all.flatMap((c) => BRANDS.filter((b) => b.key !== c.brandKey).map((b) => `/match/${c.id}/${b.key}`)),
    palette: all.map((c) => `/palette/${c.id}`),
    compare: comparePairs().map((k) => `/compare/${k}`),
  };
  return memo;
}
