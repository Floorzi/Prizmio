// The home page fan deck: one paint per main color family, chosen by the two sliders.
// Pure, so the server draws the same deck the browser lands on.
import { oklch, saturation } from "../../engine/color.mjs";

// Rainbow order, then neutrals, blacks and whites. `at` is the family's typical shade: when the
// sliders leave a choice, the paint nearer that hue wins, so a green stays a green as it moves.
// `lim` keeps a family to the paints that still read as that family: a white stays light and
// barely tinted, a black stays dark, a neutral stays quiet, a yellow never drops to olive.
export const DECK = [
  ["Red", "#b5383a", { s: [22, 100] }], ["Orange", "#d9772e", { l: [28, 100], s: [30, 100] }], ["Yellow", "#e8c04f", { l: [42, 100], s: [30, 100] }],
  ["Green", "#4f8055", { s: [18, 100] }], ["Blue", "#3f6ea5", { s: [18, 100] }], ["Purple", "#6f5593", { s: [15, 100] }], ["Pink", "#e3a0ae", { s: [18, 100] }], ["Brown", "#6f4e37", { s: [15, 100] }],
  ["Neutral", "#cfc8ba", { s: [0, 22] }], ["Black", null, { s: [0, 10] }], ["White", "#f1ede2", { l: [84, 100], s: [0, 12] }],
].map(([fam, at, lim = {}]) => ({ fam, plural: fam + "s", famHref: `/${fam.toLowerCase()}-paint-colors`, hue: at ? oklch(at).h : null, l: lim.l || [0, 100], s: lim.s || [0, 100] }));
export const START = { lrv: 20, sat: 70, fam: "Blue" };

// colors: [{ family, hex, lrv, brandKey, ... }] -> one list per deck family, each paint with its
// measures and whether it sits inside the family's limits
export function deckPools(colors) {
  const by = new Map(DECK.map((d) => [d.fam, []])), lim = new Map(DECK.map((d) => [d.fam, d]));
  for (const c of colors) {
    const pool = by.get(c.family);
    if (!pool || c.lrv == null) continue;
    const d = lim.get(c.family), s = saturation(c.hex).pct;
    pool.push({ c, l: c.lrv, s, h: oklch(c.hex).h, ok: c.lrv >= d.l[0] && c.lrv <= d.l[1] && s >= d.s[0] && s <= d.s[1] });
  }
  return by;
}

// The paint in each family closest to the chosen LRV and saturation, from the chosen brands (none chosen means all).
// A family only ever offers its own paints, so a black stays black at any LRV and a neutral stays
// neutral at any saturation. A brand with nothing inside a family's limits shows its nearest paint
// of that family; a brand with no paint of that family at all has no chip for it.
export function pickDeck(pools, lrv, sat, brands = []) {
  return DECK.map((d) => {
    const mine = brands.length ? pools.get(d.fam).filter((p) => brands.includes(p.c.brandKey)) : pools.get(d.fam);
    const inLim = mine.filter((p) => p.ok), from = inLim.length ? inLim : mine;
    let best = null, bd = Infinity;
    for (const p of from) {
      const dl = (p.l - lrv) / 100, ds = (p.s - sat) / 100;
      let dist = dl * dl + ds * ds;
      if (d.hue != null) { const dh = Math.abs(((p.h - d.hue + 540) % 360) - 180) / 180; dist += 4 * dh * dh * Math.min(1, p.s / 30); }
      if (dist < bd) { bd = dist; best = p; }
    }
    return best && { ...best.c, sat: best.s, fam: d.fam, plural: d.plural, famHref: d.famHref };
  }).filter(Boolean);
}
