// Browser-side copy of the whole database (public/colors.json), fetched once on first use.
import { BRANDS, codeSlug } from "./ids.js";

let promise = null;
export function loadIndex() {
  if (promise) return promise;
  promise = fetch("/colors.json").then((r) => r.json()).then((j) => {
    const list = j.c.map(([n, code, hex, lrv, slug, bi, fi, co]) => {
      const brandKey = BRANDS[bi].key;
      return { n, code, hex: "#" + hex, lrv, slug, brandKey, brand: BRANDS[bi].name, family: j.families[fi], id: `${slug}-${codeSlug(code)}`, href: `/${brandKey}/${slug}`, key: n.toLowerCase(), ckey: code.toLowerCase().replace(/[^a-z0-9]/g, ""), co };
    });
    // the brand's pairings arrive as row numbers: turn them into color ids
    for (const c of list) if (c.co) c.co = c.co.map((i) => list[i].id);
    return { list, byId: new Map(list.map((c) => [c.id, c])), brands: j.brands };
  });
  promise.catch(() => { promise = null; });
  return promise;
}

// Name matches first (starts with, then word starts with, then contains), then color numbers.
export function searchIndex(list, q, limit = 8) {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const sc = s.replace(/[^a-z0-9]/g, ""), out = [];
  for (const c of list) {
    let r = -1;
    if (c.key === s) r = 0;
    else if (c.key.startsWith(s)) r = 1;
    else if (c.key.includes(" " + s)) r = 2;
    else if (sc.length >= 2 && c.ckey === sc) r = 0;
    else if (sc.length >= 3 && c.ckey.includes(sc)) r = 3;
    else if (s.length >= 3 && c.key.includes(s)) r = 4;
    if (r >= 0) out.push([r, c]);
  }
  // Within a rank, shorter names first, then Sherwin-Williams and Benjamin Moore (most searched).
  const order = { "sherwin-williams": 0, "benjamin-moore": 1, "farrow-ball": 2, behr: 3 };
  return out.sort((a, b) => a[0] - b[0] || a[1].n.length - b[1].n.length || order[a[1].brandKey] - order[b[1].brandKey]).slice(0, limit).map((x) => x[1]);
}
