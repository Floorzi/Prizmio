// Server-side data access for every page. Reads the shared paint data one folder up.
import path from "node:path";
import { pageData, load, links } from "../../scripts/paint/page-data.mjs";
import { deltaE2000, matchLabel, matchScore, scoreLabel, oklch, hexToLab, paintLab } from "../../engine/color.mjs";
import { idOf, BRANDS, brandName } from "./ids.js";
import { FAMILIES } from "./families.js";
import { POPULAR } from "./popular.js";
import { differences, closeness, verdict, satPct, mainDifference } from "./words.js";
import { buildScheme, SCHEMES } from "./schemes.js";
import { PAIRS } from "../app/compare/pairs.js";

process.env.PRIZMIO_DATA_DIR ||= path.join(/*turbopackIgnore: true*/ process.cwd(), "..", "data", "paint");

let memo = null;
export function db() {
  if (memo) return memo;
  const raw = load(), byId = new Map(), all = [];
  for (const { key } of BRANDS) {
    for (const c of raw[key].colors) {
      c.brandKey = key; c.brand = raw[key].brand; c.id = idOf(c); c.ok = oklch(c.hex);
      byId.set(c.id, c); all.push(c);
      for (const x of c.alsoNumbered || []) byId.set(idOf(x), c); // its other numbers' ids lead to it
    }
  }
  return (memo = { raw, byId, all });
}
export const lite = (c, extra = {}) => ({ n: c.name, code: c.code, hex: c.hex, lrv: c.lrv, slug: c.slug, id: c.id, brandKey: c.brandKey, brand: c.brand, family: c.family, ...extra });
export const colorById = (id) => db().byId.get(id) || null;
export const colorBySlug = (brandKey, slug) => db().raw[brandKey]?.bySlug.get(slug) || null;
export const hrefOf = (c) => `/${c.brandKey}/${c.slug}`;
const dE = (a, b) => deltaE2000(paintLab(a), paintLab(b));

export function profile(brandKey, slug) {
  const { raw } = db();
  const d = pageData(brandKey, slug);
  if (!d) return null;
  delete d.all; delete d.brands;
  // Every color on the page carries its id, family and its own sample and shop links.
  const rich = (x) => {
    const key = x.brandKey || brandKey, full = raw[key].bySlug.get(x.slug);
    return { ...x, id: idOf(x), brandKey: key, brand: raw[key].brand, family: full?.family, ...(full ? links(key, full) : {}) };
  };
  d.c.id = idOf(d.c);
  for (const k of ["strip", "coord", "compare", "whites", "matches", "refs"]) d[k] = d[k].map(rich);
  d.count = raw[brandKey].count;
  return d;
}

// The colors people most often search by name. Order follows measured search demand (plan doc).
export const popular = () => POPULAR.map(([b, s]) => colorBySlug(b, s)).filter(Boolean).map((c) => lite(c));

// ---- Compare: two to four colors ----
export function parsePair(pair) {
  const ids = String(pair).split("-vs-");
  if (ids.length < 2 || ids.length > 4) return null;
  const cs = ids.map(colorById);
  return cs.every(Boolean) && new Set(ids).size === ids.length ? cs : null;
}
export const pairSlug = (cs) => cs.map((c) => c.id).join("-vs-");
export function compareData(cs) {
  const a = lite(cs[0]);
  const rows = cs.map((c) => ({ ...lite(c), rgb: c.rgb, sat: satPct(c.hex), undertone: c.undertone, lab: c.lab, familyShown: c.familyShown || c.family, ...links(c.brandKey, c), href: hrefOf(c) }));
  const others = cs.slice(1).map((c) => { const b = lite(c), { parts, dE: d } = differences(a, b); return { id: c.id, parts, dE: +d.toFixed(1), score: matchScore(d), label: closeness(d), verdict: verdict(a, b) }; });
  return { rows, others };
}

// ---- Match: the closest colors in other brands ----
export function matchData(c, brandKey, k = 6) {
  const out = [];
  for (const { key } of BRANDS) {
    if (key === c.brandKey || (brandKey && key !== brandKey)) continue;
    const seen = new Set();
    const best = db().raw[key].colors.map((x) => ({ x, d: dE(c, x) })).sort((p, q) => p.d - q.d).filter(({ x }) => !seen.has(x.name) && seen.add(x.name)).slice(0, k);
    out.push({ key, brand: brandName(key), list: best.map(({ x, d }) => ({ ...lite(x), dE: +d.toFixed(2), label: matchLabel(d), diff: differences(lite(c), lite(x)).parts, ...links(key, x), href: hrefOf(x) })) });
  }
  return out;
}

// ---- Palette ----
export function paletteData(c, scheme) {
  const s = buildScheme(c.hex, scheme), B = db().raw[c.brandKey];
  const nearestPaint = (hex) => {
    const o = { lab: hexToLab(hex) };
    let best = null, bd = 1e9;
    for (const x of B.colors) { if (x === c) continue; const d = dE(o, x); if (d < bd) { bd = d; best = x; } }
    return best && { ...lite(best), href: hrefOf(best) };
  };
  const coord = (c.coordinating || []).map((k) => B.byCode.get(k)).filter(Boolean).map((x) => ({ ...lite(x), href: hrefOf(x) }));
  return { ...s, acc: s.acc.map((x) => ({ ...x, paint: nearestPaint(x.hex) })), coord, schemes: Object.entries(SCHEMES).map(([key, v]) => ({ key, name: v.name })) };
}

// ---- Color-word lists ----
let famMemo = null;
export function familyLists() {
  if (famMemo) return famMemo;
  const { all } = db();
  return (famMemo = FAMILIES.map((f) => ({ ...f, colors: all.filter((c) => f.test(c, c.ok)) })));
}
export const familyList = (slug) => familyLists().find((f) => `${f.slug}-paint-colors` === slug) || null;
export const brandColors = (key) => db().raw[key]?.colors || null;
export const totalCount = () => db().all.length;
export { links };

// The closest colors to c in every brand, its own included: the ten best per brand, each with its
// Match Score. The match list (components/MatchList.jsx) merges whichever brands are picked and
// shows the best of them, so the color page and the Match page rank the same way.
export function matchLists(c, per = 10) {
  const { raw } = db(), me = lite(c), out = {};
  for (const { key } of BRANDS) {
    const seen = new Set();
    out[key] = raw[key].colors.filter((x) => x !== c).map((x) => ({ x, d: dE(c, x) })).sort((p, q) => p.d - q.d)
      .filter(({ x }) => !seen.has(x.name) && seen.add(x.name)).slice(0, per)
      .map(({ x, d }) => { const s = matchScore(d); return { ...lite(x), dE: +d.toFixed(2), score: s, label: scoreLabel(s), diff: differences(me, lite(x)).parts, vs: mainDifference(me, lite(x)), ...links(key, x) }; });
  }
  return out;
}
export const bestOf = (lists, keys) => keys.flatMap((k) => lists[k] || []).sort((p, q) => p.dE - q.dE);

// "Most Compared" for one color on the Compare page. No per-pair search data exists, so this
// predicts it: the pairs people are known to search come first, then the most searched colors
// that look close to it, then its nearest look-alikes (Sherwin-Williams and Benjamin Moore, the
// most searched brands, a little ahead), one per name.
export function compareSuggest(c, k = 6) {
  const out = [], seen = new Set([c.id]), names = new Set([c.name]);
  const put = (x) => { if (!x || seen.has(x.id) || names.has(x.name) || out.length >= k) return; seen.add(x.id); names.add(x.name); out.push(x); };
  for (const p of PAIRS) {
    const cs = p.map(([b, s]) => colorBySlug(b, s));
    const i = cs.indexOf(c);
    if (i >= 0) put(cs[1 - i]);
  }
  POPULAR.map(([b, s]) => colorBySlug(b, s)).filter((x) => x && x !== c).map((x) => ({ x, d: dE(c, x) })).filter(({ d }) => d <= 12).sort((p, q) => p.d - q.d).forEach(({ x }) => put(x));
  const w = { "sherwin-williams": 1, "benjamin-moore": 1, behr: 1.2, "farrow-ball": 1.2 };
  db().all.filter((x) => x !== c).map((x) => ({ x, d: dE(c, x) * w[x.brandKey] })).sort((p, q) => p.d - q.d).slice(0, 40).forEach(({ x }) => put(x));
  return out.map((x) => ({ ...lite(x), href: hrefOf(x) }));
}
