// The home page fan deck: one paint per main color family, chosen by the three sliders
// (LRV, saturation, warmth). Pure, so the server draws the same deck the browser lands on.
import { oklch, saturation, hexToLab } from "../../engine/color.mjs";

// Rainbow order, then neutrals, blacks and whites.
// `at` is the family's typical shade: with Warmth in the middle, the paint nearest that hue wins.
// `warm` says which way round the color wheel is "warmer" for that family (+1 hue rising, -1 hue
// falling): a red warms toward orange, a green toward yellow, a blue and a purple toward red.
// Neutrals, blacks and whites have no hue to speak of; their warmth is their undertone (yellow and
// red against blue and green), so they carry no `warm` direction.
// `lim` keeps a family to the paints that still read as that family: a white stays light and
// barely tinted, a black stays dark, a neutral stays quiet, a yellow never drops to olive.
export const DECK = [
  ["Red", "#b5383a", 1, { s: [22, 100] }], ["Orange", "#d9772e", -1, { l: [28, 100], s: [30, 100] }], ["Yellow", "#e8c04f", -1, { l: [42, 100], s: [30, 100] }],
  ["Green", "#4f8055", -1, { s: [18, 100] }], ["Blue", "#3f6ea5", 1, { s: [18, 100] }], ["Purple", "#6f5593", 1, { s: [15, 100] }], ["Pink", "#e3a0ae", 1, { s: [18, 100] }], ["Brown", "#6f4e37", -1, { s: [15, 100] }],
  ["Neutral", null, 0, { s: [0, 22] }], ["Black", null, 0, { s: [0, 10] }], ["White", null, 0, { l: [84, 100], s: [0, 12] }],
].map(([fam, at, warm, lim = {}]) => ({ fam, plural: fam + "s", famHref: `/${fam.toLowerCase()}-paint-colors`, hue: at ? oklch(at).h : null, warm, l: lim.l || [0, 100], s: lim.s || [0, 100] }));
export const START = { lrv: 20, sat: 100, warm: 50, fam: "Blue" };
const HUE_REACH = 28;

// colors: [{ family, hex, lrv, brandKey, ... }] -> one list per deck family. Each paint carries its
// LRV, its saturation, whether it sits inside the family's limits, and its warmth `w`: where it
// stands from the family's coolest paint (0) to its warmest (100), with the typical one at 50.
export function deckPools(colors) {
  const by = new Map(DECK.map((d) => [d.fam, []])), def = new Map(DECK.map((d) => [d.fam, d]));
  for (const c of colors) {
    const pool = by.get(c.family);
    if (!pool || c.lrv == null) continue;
    const d = def.get(c.family), s = saturation(c.hex).pct;
    let raw;
    if (d.warm) raw = d.warm * ((((oklch(c.hex).h - d.hue + 540) % 360) - 180)); // degrees toward the warm side
    else { const lab = hexToLab(c.hex); raw = lab.b + lab.a; }                     // undertone: yellow and red against blue and green
    // a member more than HUE_REACH degrees from the family's typical hue reads as the next family along
    pool.push({ c, l: c.lrv, s, raw, ok: c.lrv >= d.l[0] && c.lrv <= d.l[1] && s >= d.s[0] && s <= d.s[1] && (!d.warm || Math.abs(raw) <= HUE_REACH) });
  }
  for (const [fam, pool] of by) {
    const d = def.get(fam), inLim = pool.filter((p) => p.ok), ref = (inLim.length ? inLim : pool).map((p) => p.raw).sort((a, b) => a - b);
    // the middle of the scale: the typical hue for a color family, the median undertone otherwise
    const mid = d.warm ? 0 : ref.length ? ref[ref.length >> 1] : 0;
    const cool = ref.filter((r) => r < mid), warmer = ref.filter((r) => r > mid);
    const below = (list, r) => { let n = 0; for (const x of list) if (x <= r) n++; return n; };
    for (const p of pool) p.w = p.raw < mid ? (cool.length ? 50 * below(cool, p.raw) / cool.length : 50) : p.raw > mid ? 50 + (warmer.length ? 50 * below(warmer, p.raw) / warmer.length : 0) : 50;
  }
  return by;
}

// The paint in each family closest to the chosen LRV, saturation and warmth, from the chosen
// brands (none chosen means all). A family only ever offers its own paints, so a black stays
// black at any LRV and a neutral stays neutral at any saturation. A brand with nothing inside a
// family's limits shows its nearest paint of that family; a brand with no paint of that family at
// all has no chip for it.
export function pickDeck(pools, lrv, sat, brands = [], warm = START.warm) {
  return DECK.map((d) => {
    const mine = brands.length ? pools.get(d.fam).filter((p) => brands.includes(p.c.brandKey)) : pools.get(d.fam);
    const inLim = mine.filter((p) => p.ok), from = inLim.length ? inLim : mine;
    // A family cannot follow a slider past its own range (no purple is 100% saturated, no white is
    // LRV 20). Past that point the target stops at the family's limit, so the chip holds still
    // instead of chasing the last point of one number at the cost of everything else.
    let l0 = Infinity, l1 = -Infinity, s0 = Infinity, s1 = -Infinity;
    for (const p of from) { if (p.l < l0) l0 = p.l; if (p.l > l1) l1 = p.l; if (p.s < s0) s0 = p.s; if (p.s > s1) s1 = p.s; }
    const tl = Math.min(l1, Math.max(l0, lrv)), ts = Math.min(s1, Math.max(s0, sat));
    let best = null, bd = Infinity;
    for (const p of from) {
      const dl = (p.l - tl) / 100, ds = (p.s - ts) / 100, dw = (p.w - warm) / 100;
      // hue means little on a nearly gray member of a color family, so warmth counts for less there
      const dist = dl * dl + ds * ds + 1.2 * dw * dw * (d.warm ? Math.min(1, p.s / 30) : 1);
      if (dist < bd) { bd = dist; best = p; }
    }
    return best && { ...best.c, sat: best.s, fam: d.fam, plural: d.plural, famHref: d.famHref };
  }).filter(Boolean);
}
