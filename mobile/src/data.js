// The whole paint database, bundled with the app (assets/colors.json, copied from the website by
// scripts/sync-data.mjs). Ids, search ranking and color math are the website's own files.
import raw from "../assets/colors.json";
import { BRANDS, codeSlug } from "../../site/lib/ids.js";
import { searchIndex } from "../../site/lib/index-client.js";
import { hexToLab, deltaE2000, matchLabel, computeLrv, oklch } from "../../engine/color.mjs";
import { POPULAR } from "../../site/lib/popular.js";

export { BRANDS };
export const FAMILIES = ["White", "Neutral", "Black", "Brown", "Red", "Orange", "Yellow", "Green", "Blue", "Purple", "Pink"].filter((f) => raw.families.includes(f));

// Same row shape as the website's loadIndex().
const list = raw.c.map(([n, code, hex, lrv, slug, bi, fi]) => {
  const brandKey = BRANDS[bi].key;
  return { n, code, hex: "#" + hex, lrv, slug, brandKey, brand: BRANDS[bi].name, family: raw.families[fi], id: `${slug}-${codeSlug(code)}`, key: n.toLowerCase(), ckey: code.toLowerCase().replace(/[^a-z0-9]/g, "") };
});
// Light to dark. A color with no published LRV is placed by its computed one, and still shows "n/a".
const light = (c) => (c.lrv == null ? computeLrv(c.hex) : c.lrv);
export const COLORS = [...list].sort((a, b) => light(b) - light(a));
export const TOTAL = COLORS.length;
const byId = new Map(COLORS.map((c) => [c.id, c]));
export const colorById = (id) => byId.get(id);
export const colorsByIds = (ids) => ids.map(colorById).filter(Boolean);

// The unfiltered first screen: the most searched colors, then everything else around the color wheel.
const popSet = new Set(POPULAR.map(([b, s]) => b + "/" + s));
const pop = POPULAR.map(([b, s]) => COLORS.find((c) => c.brandKey === b && c.slug === s)).filter(Boolean);
const hueOf = (c) => { const o = oklch(c.hex); return o.C < 0.018 ? -1 : o.h; };
const HOME = [...pop, ...COLORS.filter((c) => !popSet.has(c.brandKey + "/" + c.slug)).map((c) => [hueOf(c), c]).sort((x, y) => x[0] - y[0]).map((x) => x[1])];

export const filterColors = (brand, family) => (brand === "all" && family === "all" ? HOME : COLORS.filter((c) => (brand === "all" || c.brandKey === brand) && (family === "all" || c.family === family)));
export const search = (within, q, limit = 300) => searchIndex(within, q, limit);

// CIELAB for every color, worked out once on first use.
let labs = null;
const allLabs = () => labs || (labs = COLORS.map((c) => hexToLab(c.hex)));

// The n closest colors to a hex by CIEDE2000. A cheap straight-line distance narrows the field
// first; the final order and the number shown are always CIEDE2000, as on the website.
export function nearest(hex, { n = 8, brandKey = null, skipId = null, pool = 24 } = {}) {
  const L = hexToLab(hex), labsAll = allLabs(), rough = [];
  for (let i = 0; i < COLORS.length; i++) {
    const c = COLORS[i];
    if ((brandKey && c.brandKey !== brandKey) || c.id === skipId) continue;
    const p = labsAll[i];
    rough.push([(p.L - L.L) ** 2 + (p.a - L.a) ** 2 + (p.b - L.b) ** 2, i]);
  }
  rough.sort((a, b) => a[0] - b[0]);
  return rough.slice(0, Math.max(pool, n * 3)).map(([, i]) => ({ c: COLORS[i], dE: deltaE2000(L, labsAll[i]) })).sort((a, b) => a.dE - b.dE).slice(0, n).map((m) => ({ ...m, label: matchLabel(m.dE) }));
}

// The top match in each of the other brands.
export const closestInOtherBrands = (c) => BRANDS.filter((b) => b.key !== c.brandKey).map((b) => nearest(c.hex, { n: 1, brandKey: b.key })[0]).filter(Boolean);
