// Builds everything one Color Profile page needs, for any color in any loaded brand.
// Used by the mockup server now; the site build will use the same function.
import { mergeAliases } from "./aliases.mjs";
import fs from "node:fs";
import path from "node:path";
import { deltaE2000, matchLabel, differenceNote, describe, paintLab } from "./color-math.mjs";
import { saturation, oklch, maxChroma, hexOf } from "./oklch.mjs";

// The site runs from site/, so it points PRIZMIO_DATA_DIR at the data folder.
const dataDir = () => process.env.PRIZMIO_DATA_DIR || path.join(process.cwd(), "data", "paint");
// Our own short description of each color (data/paint/descriptions.json, keyed "brand/slug").
// A brand's own marketing text is never shown: a color with no line of ours falls back to the
// one-line summary worked out from its numbers.
let own;
const ownWords = () => { if (own) return own; const f = path.join(dataDir(), "descriptions.json"); return (own = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {}); };
const BRANDS = ["sherwin-williams", "benjamin-moore", "behr", "farrow-ball"];
// What is shown is what can earn: only colors Samplize sells a sample of (data/paint/samplize.json,
// rewritten on a schedule by sync-samplize.mjs). The brand files keep every color; a color that
// is not sold is simply not loaded. Set PRIZMIO_ALL_COLORS=1 to load the whole database.
export function sold() {
  const f = path.join(dataDir(), "samplize.json");
  return process.env.PRIZMIO_ALL_COLORS === "1" || !fs.existsSync(f) ? null : JSON.parse(fs.readFileSync(f, "utf8")).brands;
}
// The affiliate wrapper for outgoing links (data/paint/affiliate.json). "samplize" holds the
// tracking link from CJ with {url} where the destination goes; left empty, links go out plain.
let aff = null;
const affiliate = () => {
  if (aff) return aff;
  const f = path.join(dataDir(), "affiliate.json");
  return (aff = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {});
};
// Tracked links may only be served from prizmio.com, the one address registered with CJ. So they
// are switched on only in the live production build, where next.config.mjs also sends every
// other address (the host's own .vercel.app names) on to prizmio.com. Preview builds and this
// computer send plain links. PRIZMIO_TRACK=1 forces them on for a local test.
export const trackingOn = () => process.env.VERCEL_ENV === "production" || process.env.PRIZMIO_TRACK === "1";
export const tracked = (store, url) => { const t = trackingOn() && affiliate()[store]; return t && t.includes("{url}") ? t.replace("{url}", encodeURIComponent(url)) : url; };

let cache = null;
// Benjamin Moore publishes its color strips through its numbering, which our source data does not
// record as strips. Color Preview colors come in strips of seven sharing four digits (2066-10 to
// 2066-70). Classic Colors come in strips of seven consecutive numbers: 1-7, 8-14 and on to 1680
// (benjaminmoore.com lists October Mist 1495 with its strip, 1492 to 1498). Other collections
// (Off-White, Historical, Affinity...) are sold as single chips, so they get none.
function bmStrips(colors) {
  const groups = new Map();
  for (const c of colors) {
    let k = null;
    if (/^\d{4}-\d0$/.test(c.code)) k = "p" + c.code.slice(0, 4);
    else if (/^\d{1,4}$/.test(c.code) && +c.code >= 1 && +c.code <= 1680) k = "c" + Math.floor((+c.code - 1) / 7);
    if (k) (groups.get(k) || groups.set(k, []).get(k)).push(c);
  }
  for (const g of groups.values()) if (g.length > 1) for (const c of g) if (!c.strip?.length) c.strip = g.map((x) => x.code);
}

export function load() {
  if (cache) return cache;
  cache = {};
  const only = sold();
  for (const key of BRANDS) {
    const f = path.join(dataDir(), `${key}.json`);
    if (!fs.existsSync(f)) continue;
    const j = JSON.parse(fs.readFileSync(f, "utf8"));
    if (key === "benjamin-moore") bmStrips(j.colors);
    if (only) {
      const map = only[key]?.map || {};
      j.colors = j.colors.filter((c) => { const m = map[`${c.slug}|${c.code}`]; if (m) c.samplize = { handle: m[0], item: m[1], large: m[2] || null }; return !!m; });
      j.count = j.colors.length;
    }
    j.colors = mergeAliases(j.colors);
    j.count = j.colors.length;
    // a color's other numbers and old addresses lead to it too
    j.byCode = new Map(j.colors.flatMap((c) => [[c.code, c], ...(c.alsoNumbered || []).map((x) => [x.code, c])]));
    j.bySlug = new Map(j.colors.flatMap((c) => [[c.slug, c], ...(c.alsoNumbered || []).map((x) => [x.slug, c])]));
    cache[key] = j;
  }
  return cache;
}
const dE = (a, b) => deltaE2000(paintLab(a), paintLab(b));
const lite = (c, extra = {}) => ({ n: c.name, code: c.code, hex: c.hex, lrv: c.lrv, slug: c.slug, ...extra });
const diff = (a, b) => {
  if (["Neutral", "White", "Black"].includes(a.family)) return differenceNote(a.lab, b.lab).map((s) => s.replace(/ \(.*?\)/, ""));
  const out = [], dL = b.lab.L - a.lab.L, dC = b.chroma - a.chroma;
  if (Math.abs(dL) >= 1.5) out.push(dL > 0 ? "lighter" : "darker");
  if (Math.abs(dC) >= 3) out.push(dC > 0 ? "more vivid" : "more muted");
  return out;
};
const nearest = (c, pool, k) =>
  pool.filter((x) => x !== c && x.name !== c.name).map((x) => ({ x, d: dE(c, x) })).sort((p, q) => p.d - q.d).slice(0, k);

// Which way a color leans inside its family. Hue is measured in OKLCH, where a pure blue sits
// near 264 degrees (CIELAB puts it near 306, which wrongly reads as purple).
const LEAN = {
  Red: (h) => (h >= 36 && h < 180 ? "orange" : h >= 330 || h < 12 ? "pink" : ""),
  Orange: (h) => (h < 48 ? "red" : h > 70 ? "yellow" : ""),
  Yellow: (h) => (h < 88 ? "orange" : h > 110 ? "green" : ""),
  Green: (h) => (h < 128 ? "yellow" : h > 170 ? "blue" : ""),
  Blue: (h) => (h < 235 ? "green" : h > 278 ? "purple" : ""),
  Purple: (h) => (h < 295 ? "blue" : h > 322 ? "pink" : ""),
  Pink: (h) => (h >= 300 && h < 340 ? "purple" : h >= 20 && h < 120 ? "orange" : ""),
  Brown: (h) => (h < 45 ? "red" : h > 78 ? "yellow" : ""),
};
function lean(c) {
  const f = LEAN[c.family];
  if (!f) return "";
  const w = f(oklch(c.hex).h);
  return w ? `Leans ${w}.` : "";
}
// The LRV bar in the color's own hue: each point shows this color at that lightness, so the
// spot under the marker is the color itself. Position p has luminance p/100.
function lrvBar(hex) {
  const o = oklch(hex), rel = (() => { const m = maxChroma(o.L, o.h); return m < 0.004 ? 0 : Math.min(1, o.C / m); })();
  const stops = [];
  for (let p = 0; p <= 100; p += 5) { const L = Math.cbrt(p / 100); stops.push(hexOf(L, rel * maxChroma(L, o.h), o.h)); }
  return stops;
}

// Sample goes to the color's own Samplize product. (The guesses below are only used when the
// whole database is loaded and a color has no Samplize product on file.)
const GUESS = {
  "sherwin-williams": (c) => `https://samplize.com/products/${c.slug}-${c.code.replace(/^SW /, "")}-12x12`,
  "benjamin-moore": (c) => `https://samplize.com/products/${c.slug}-${c.code.toLowerCase()}-12x12`,
  behr: (c) => `https://samplize.com/search?q=${encodeURIComponent(c.name + " Behr")}`,
  "farrow-ball": (c) => `https://samplize.com/search?q=${encodeURIComponent(c.name + " Farrow & Ball")}`,
};
const STORE = { "sherwin-williams": "Sherwin-Williams", "benjamin-moore": "Benjamin Moore", behr: "Home Depot", "farrow-ball": "Farrow & Ball" };
export const links = (key, c) => ({ sample: tracked("samplize", c.samplize ? `https://samplize.com/products/${c.samplize.handle}` : GUESS[key](c)), shop: c.shop || c.url, store: STORE[key] });

export function pageData(brandKey, slug) {
  const db = load(), B = db[brandKey];
  if (!B) return null;
  const c = B.bySlug.get(slug);
  if (!c) return null;
  const same = B.colors;
  const byCodes = (codes) => [...new Set((codes || []).map((k) => B.byCode.get(k)).filter(Boolean))];

  // lighter and darker: the brand's own strip where it publishes one
  const strip = byCodes(c.strip).sort((a, b) => (b.lrv ?? 0) - (a.lrv ?? 0)).map((x) => lite(x));
  // colors to compare with: the brand's own "similar" list where it has one, else the nearest in the brand
  const brandSimilar = byCodes(c.similar);
  const cmpSeen = new Set();
  const cmp = (brandSimilar.length >= 4 ? brandSimilar.filter((x) => x.name !== c.name).map((x) => ({ x, d: dE(c, x) })) : nearest(c, same, 12))
    .filter(({ x }) => !cmpSeen.has(x.name) && cmpSeen.add(x.name))
    .sort((p, q) => p.d - q.d).slice(0, 6)
    .map(({ x, d }) => lite(x, { dE: +d.toFixed(1), diff: diff(c, x) }));

  // closest in every other brand: the best three per brand, closest first
  const matches = [];
  for (const key of BRANDS) {
    if (key === brandKey || !db[key]) continue;
    const seenNames = new Set();
    for (const { x, d } of nearest(c, db[key].colors, 8).filter(({ x }) => !seenNames.has(x.name) && seenNames.add(x.name)).slice(0, 3))
      matches.push(lite(x, { brand: db[key].brand, brandKey: key, dE: +d.toFixed(2), label: matchLabel(d), diff: diff(c, x), ...links(key, x) }));
  }
  matches.sort((p, q) => p.dE - q.dE);

  // trim whites: the brand's coordinating whites first, then the brand's own whites spread from clean to warm
  const coord = byCodes(c.coordinating);
  const whitesPool = same.filter((x) => x.family === "White" && x.lrv != null && x.lrv >= 78 && x !== c);
  const picks = coord.filter((x) => x.family === "White");
  for (const target of [[96, 0, 1], [94, 0, 4], [93, 1, 7], [91, 1, 9], [95, -1, 3], [92, 0, 6]]) {
    if (picks.length >= 6) break;
    const best = whitesPool.filter((x) => !picks.includes(x))
      .map((x) => ({ x, d: (x.lab.L - target[0]) ** 2 + (x.lab.a - target[1]) ** 2 + (x.lab.b - target[2]) ** 2 }))
      .sort((p, q) => p.d - q.d)[0];
    if (best) picks.push(best.x);
  }
  const withLrv = same.filter((x) => x.lrv != null && x.lrv > 0.5);
  const lo = withLrv.reduce((a, b) => (b.lrv < a.lrv ? b : a), withLrv[0]);
  const hi = withLrv.reduce((a, b) => (b.lrv > a.lrv ? b : a), withLrv[0]);

  return {
    c: {
      n: c.name, code: c.code, hex: c.hex, rgb: c.rgb, lrv: c.lrv, lrvSource: c.lrvSource, slug: c.slug,
      brand: B.brand, brandKey, family: c.family, undertone: c.undertone, saturation: c.saturation,
      brandFamily: c.brandFamily, brandFamilies: c.brandFamilies || [], familyShown: c.familyShown || c.brandFamily || c.family, familyIsCalculated: !c.brandFamily, familyOverridden: !!c.familyOverridden, interior: c.interior, exterior: c.exterior, collections: c.collections || [],
      stripId: c.stripId, description: ownWords()[brandKey + "/" + c.slug] || null, d: describe(c.hex), ...links(brandKey, c),
      tone: c.lab.L >= 75 ? "light" : c.lab.L >= 40 ? "mid-tone" : "dark", satBar: saturation(c.hex), approximate: !!c.approximate, hexSource: c.hexSource || null, lean: lean(c), lrvBar: lrvBar(c.hex),
    },
    strip, coord: coord.map((x) => lite(x)), compare: cmp, matches,
    whites: picks.slice(0, 6).map((x) => lite(x, { pick: coord.includes(x) })),
    refs: [lite(lo), lite(hi)],
    all: same.map((x) => [x.name, x.code, x.hex.slice(1), x.lrv, x.slug]),
    brands: Object.fromEntries(Object.entries(db).map(([k, v]) => [k, { name: v.brand, count: v.count }])),
  };
}
