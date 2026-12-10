// The My Palette recommendation engine: colors to add, worked out from everything in the palette.
// Runs in the browser on the color index (public/colors.json), so it answers the instant a color
// is added. Every choice is measured on the paint's own numbers (CIELAB from its LRV and hex,
// CIEDE2000, the Match Score), never picked by taste.
//
// What it looks for, in the order the cards are shown:
//   Trim          the palette has no white (nothing with LRV 80+): the brand's own trim pairing
//                 first (Sherwin-Williams publishes them), otherwise the white nearest the
//                 palette's undertone.
//   Bridge        two colors far apart in lightness (20+ CIELAB L): the paint halfway between, in
//                 the undertone of the two it sits between. The widest gaps first.
//   Deep anchor   nothing in the palette is dark (all CIELAB L over 40): a deep color in its undertone.
//   Coordinating  the brand's published pairings that the most colors in the palette share.
//   Complementary the opposite of the palette on the color wheel (its chroma-weighted hue; a
//                 palette of near-neutrals takes its undertone), one deep and one soft.
//   Like these    two or more saved colors that score Close (83+) with each other: the person is
//                 choosing between them, so the paint nearest their middle is one more option.
//   Lighter, Darker, Warmer, Cooler  one step from the newest color, in its own brand (what the
//                 drawer's + chip has always offered).
// Nothing offered is already saved or a near copy (Very close, 90+) of a saved color or of another
// suggestion; the four steps may sit closer to the color they step from, never at 95+.
// Paints come from the brands already in the palette.
//
// Each suggestion also says where it belongs in the palette (near: a saved color and a side), so
// it can be shown in that spot: Trim before the lightest color, Bridge right after the lighter of
// the two it joins, Deep anchor after the darkest, Like these after its group, Lighter before the
// newest color and the other steps after it; Coordinating and Complementary beside the saved color
// nearest them in lightness. weave() lays them in, light to dark around each saved color.
import { paintLab, deltaE2000, matchScore } from "../../engine/color.mjs";

const labs = new Map();
const lab = (c) => { let v = labs.get(c.id); if (!v) labs.set(c.id, (v = paintLab(c))); return v; };
const S = (a, b) => matchScore(deltaE2000(lab(a), lab(b)));
const hue = (a, b) => ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
const hueGap = (x, y) => { const d = Math.abs(x - y) % 360; return d > 180 ? 360 - d : d; };
const rad = (h) => (h * Math.PI) / 180;
const at = (L, C, h) => ({ L, a: C * Math.cos(rad(h)), b: C * Math.sin(rad(h)) });
const isWhite = (c) => (c.lrv ?? 0) >= 80;

export function suggest(saved, ix, k = 12) {
  if (!saved?.length || !ix) return [];
  const { list, byId } = ix;
  const pal = saved.map((c) => byId.get(c.id) || c).filter((c) => c.hex);
  if (!pal.length) return [];
  const brands = new Set(pal.map((c) => c.brandKey)), pool = list.filter((c) => brands.has(c.brandKey));
  const ids = new Set(pal.map((c) => c.id)), out = [];
  const taken = (x, near = 90) => ids.has(x.id) || out.some((o) => o.c.id === x.id) || pal.some((p) => S(p, x) >= near) || out.some((o) => S(o.c, x) >= 90);
  const nearest = (t, ok = () => true, from = pool, near = 90) => {
    const ranked = [];
    for (const x of from) if (ok(x)) ranked.push([deltaE2000(t, lab(x)), x]);
    ranked.sort((p, q) => p[0] - q[0]);
    for (const [, x] of ranked.slice(0, 60)) if (!taken(x, near)) return x;
    return null;
  };
  // near: [saved color, "before" | "after"]; left out, the saved color nearest in lightness
  const add = (c, tag, why, near) => {
    if (!c || out.length >= k) return;
    if (!near) { const p = pal.reduce((b, x) => (Math.abs(lab(x).L - lab(c).L) < Math.abs(lab(b).L - lab(c).L) ? x : b)); near = [p, lab(c).L > lab(p).L ? "before" : "after"]; }
    out.push({ c, tag, why, near: { id: near[0].id, side: near[1] } });
  };
  const byL = pal.slice().sort((x, y) => lab(y).L - lab(x).L), lightest = byL[0], darkest = byL[byL.length - 1];

  // the palette's undertone (mean a, b) and its chroma-weighted hue
  const mean = { a: pal.reduce((s, c) => s + lab(c).a, 0) / pal.length, b: pal.reduce((s, c) => s + lab(c).b, 0) / pal.length };
  const W = pal.reduce((s, c) => { const l = lab(c), C = Math.hypot(l.a, l.b); return { a: s.a + l.a * C, b: s.b + l.b * C }; }, { a: 0, b: 0 });
  const palHue = Math.hypot(W.a, W.b) > 1 ? hue(W.a, W.b) : 85; // pure grays read as faintly warm
  const tint = (f, lim) => { const C = Math.min(lim, Math.hypot(mean.a, mean.b) * f), h = hue(mean.a, mean.b); return { a: C * Math.cos(rad(h)), b: C * Math.sin(rad(h)) }; };

  // groups of saved colors that read as one choice (Close, 83+, with each other)
  const groups = [];
  for (const c of pal) { const g = groups.find((g) => g.some((x) => S(x, c) >= 83)); g ? g.push(c) : groups.push([c]); }
  const reps = groups.map((g) => g.slice().sort((x, y) => lab(y).L - lab(x).L)[0]).sort((x, y) => lab(y).L - lab(x).L);

  // the brand's published pairings, counted across the palette
  const coordCount = new Map(), coordFrom = new Map();
  for (const p of pal) for (const id of p.co || []) { if (ids.has(id)) continue; coordCount.set(id, (coordCount.get(id) || 0) + 1); if (!coordFrom.has(id)) coordFrom.set(id, p); }
  const coords = [...coordCount.entries()].sort((x, y) => y[1] - x[1]).map(([id]) => byId.get(id)).filter(Boolean);

  // Trim
  if (!pal.some(isWhite)) {
    const own = coords.filter(isWhite).find((x) => !taken(x));
    add(own || nearest({ L: 95, ...tint(0.35, 6) }, isWhite), "Trim", own ? `${own.brand} pairs it with ${coordFrom.get(own.id).n}` : "A white for trim and ceilings", [lightest, "before"]);
  }
  // Bridge: the widest lightness gaps first
  const gaps = [];
  for (let i = 0; i < reps.length - 1; i++) { const hi = lab(reps[i]), lo = lab(reps[i + 1]); if (hi.L - lo.L >= 20) gaps.push({ w: hi.L - lo.L, t: { L: (hi.L + lo.L) / 2, a: (hi.a + lo.a) / 2, b: (hi.b + lo.b) / 2 }, why: `Between ${reps[i].n} and ${reps[i + 1].n}`, near: [reps[i], "after"] }); }
  for (const g of gaps.sort((x, y) => y.w - x.w).slice(0, 2)) add(nearest(g.t), "Bridge", g.why, g.near);
  // Deep anchor
  if (!pal.some((c) => lab(c).L <= 40)) add(nearest({ L: 30, ...tint(1.6, 14) }), "Deep anchor", "A deep color to ground the palette", [darkest, "after"]);
  // Coordinating (not the whites, which are Trim's)
  let nc = 0;
  for (const x of coords) { if (nc >= 2) break; if (isWhite(x) || taken(x)) continue; add(x, "Coordinating", `${x.brand} pairs it with ${coordFrom.get(x.id).n}`); nc++; }
  // Complementary: the opposite hue, one deep and one soft, a real paint in that hue family
  const opp = (palHue + 180) % 360;
  const inHue = (x) => { const l = lab(x); return Math.hypot(l.a, l.b) >= 8 && hueGap(hue(l.a, l.b), opp) <= 35; };
  add(nearest(at(36, 24, opp), inHue), "Complementary", "Opposite your palette on the color wheel");
  add(nearest(at(66, 16, opp), inHue), "Complementary", "Opposite your palette, softer");
  // Like these
  for (const g of groups.filter((g) => g.length > 1).slice(0, 2)) {
    const m = { L: g.reduce((s, c) => s + lab(c).L, 0) / g.length, a: g.reduce((s, c) => s + lab(c).a, 0) / g.length, b: g.reduce((s, c) => s + lab(c).b, 0) / g.length };
    add(nearest(m), "Like these", `Like ${g.slice(0, 3).map((c) => c.n).join(" and ")}`, [g[g.length - 1], "after"]);
  }
  // One step from the newest color, in its own brand
  const f = pal[pal.length - 1], F = lab(f), same = pool.filter((x) => x.brandKey === f.brandKey && x.id !== f.id);
  const STEPS = [
    ["Lighter", { L: F.L + 8, a: F.a, b: F.b }, (l) => l.L - F.L >= 3 && l.L - F.L <= 16],
    ["Darker", { L: F.L - 8, a: F.a, b: F.b }, (l) => F.L - l.L >= 3 && F.L - l.L <= 16],
    ["Warmer", { L: F.L, a: F.a + 1.5, b: F.b + 5 }, (l) => l.b - F.b >= 1.5 && Math.abs(l.L - F.L) <= 6],
    ["Cooler", { L: F.L, a: F.a - 1.5, b: F.b - 5 }, (l) => F.b - l.b >= 1.5 && Math.abs(l.L - F.L) <= 6],
  ];
  for (const [tag, t, ok] of STEPS) add(nearest(t, (x) => ok(lab(x)), same, 95), tag, `${tag} than ${f.n}`, [f, tag === "Lighter" ? "before" : "after"]);
  return out;
}

// The palette with its suggestions laid in, in the palette's own order: each saved color with the
// suggestions that belong before and after it. at = how many saved colors come before the
// suggestion, which is where it goes in the palette when it is added.
export function weave(saved, sugs) {
  const out = [];
  saved.forEach((c, i) => {
    const side = (k) => sugs.filter((s) => s.near.id === c.id && s.near.side === k).sort((p, q) => lab(q.c).L - lab(p.c).L);
    for (const s of side("before")) out.push({ ghost: s, at: i });
    out.push({ c });
    for (const s of side("after")) out.push({ ghost: s, at: i + 1 });
  });
  return out;
}

// The full My Palette page's ADD bar: three sections, two colors each, every one measured against
// the whole palette and never already in it or a near copy (Very close, 90+) of a saved color.
//   Coordinating  fits neatly in the same palette: the brand's published pairings that the most
//                 saved colors share (Sherwin-Williams); then the paint that fills the palette's
//                 widest gap in lightness, in the undertone of the colors either side; then a
//                 lighter and a deeper step in the palette's own undertone.
//   Complementary the opposite of the palette on the color wheel: one deep, one soft.
//   Trim          whites (LRV 80+) for the colors already there: the brand's own trim pairings
//                 first, then a white leaning the palette's way and a clean white.
export function addSections(saved, ix) {
  if (!saved?.length || !ix) return null;
  const { list, byId } = ix;
  const pal = saved.map((c) => byId.get(c.id) || c).filter((c) => c.hex);
  if (!pal.length) return null;
  const brands = new Set(pal.map((c) => c.brandKey)), pool = list.filter((c) => brands.has(c.brandKey));
  const ids = new Set(pal.map((c) => c.id)), chosen = [];
  const free = (x, own = 90) => x && !ids.has(x.id) && !chosen.some((o) => o.id === x.id) && !pal.some((p) => S(p, x) >= 90) && !chosen.some((o) => S(o, x) >= own);
  const nearest = (t, ok = () => true, own) => {
    const ranked = [];
    for (const x of pool) if (ok(x)) ranked.push([deltaE2000(t, lab(x)), x]);
    ranked.sort((p, q) => p[0] - q[0]);
    for (const [, x] of ranked.slice(0, 80)) if (free(x, own)) return x;
    return null;
  };
  const take = (arr, c, why) => { if (c && arr.length < 2) { chosen.push(c); arr.push({ c, why }); } };
  const mean = { L: pal.reduce((s, c) => s + lab(c).L, 0) / pal.length, a: pal.reduce((s, c) => s + lab(c).a, 0) / pal.length, b: pal.reduce((s, c) => s + lab(c).b, 0) / pal.length };
  const tint = (f, lim) => { const C = Math.min(lim, Math.hypot(mean.a, mean.b) * f), h = hue(mean.a, mean.b); return { a: C * Math.cos(rad(h)), b: C * Math.sin(rad(h)) }; };
  const W = pal.reduce((s, c) => { const l = lab(c), C = Math.hypot(l.a, l.b); return { a: s.a + l.a * C, b: s.b + l.b * C }; }, { a: 0, b: 0 });
  const palHue = Math.hypot(W.a, W.b) > 1 ? hue(W.a, W.b) : 85;
  const coordCount = new Map(), coordFrom = new Map();
  for (const p of pal) for (const id of p.co || []) { if (ids.has(id)) continue; coordCount.set(id, (coordCount.get(id) || 0) + 1); if (!coordFrom.has(id)) coordFrom.set(id, p); }
  const coords = [...coordCount.entries()].sort((x, y) => y[1] - x[1]).map(([id]) => byId.get(id)).filter(Boolean);

  const trim = [], coordinating = [], complementary = [];
  // Trim first, so the whites are spoken for before Coordinating looks
  for (const x of coords) if (isWhite(x) && free(x, 96)) take(trim, x, `${x.brand} pairs it with ${coordFrom.get(x.id).n}`);
  take(trim, nearest({ L: 93, ...tint(1, 8) }, isWhite, 96), "A white leaning your palette's way");
  take(trim, nearest({ L: 96.5, ...tint(0.15, 2) }, isWhite, 96), "A clean white for trim");
  // Coordinating
  for (const x of coords) if (!isWhite(x) && free(x)) take(coordinating, x, `${x.brand} pairs it with ${coordFrom.get(x.id).n}`);
  const byL = pal.slice().sort((x, y) => lab(y).L - lab(x).L), gaps = [];
  for (let i = 0; i < byL.length - 1; i++) { const hi = lab(byL[i]), lo = lab(byL[i + 1]); if (hi.L - lo.L >= 14) gaps.push({ w: hi.L - lo.L, t: { L: (hi.L + lo.L) / 2, a: (hi.a + lo.a) / 2, b: (hi.b + lo.b) / 2 }, why: `Between ${byL[i].n} and ${byL[i + 1].n}` }); }
  for (const g of gaps.sort((x, y) => y.w - x.w)) take(coordinating, nearest(g.t, (x) => !isWhite(x)), g.why);
  take(coordinating, nearest({ L: Math.max(25, lab(byL[byL.length - 1]).L - 18), ...tint(1.3, 14) }, (x) => !isWhite(x)), "A deeper shade in your palette's tones");
  take(coordinating, nearest({ L: Math.min(88, lab(byL[0]).L + 10), ...tint(0.8, 10) }, (x) => !isWhite(x)), "A lighter shade in your palette's tones");
  // Complementary
  const opp = (palHue + 180) % 360;
  const inHue = (x) => { const l = lab(x); return !isWhite(x) && Math.hypot(l.a, l.b) >= 8 && hueGap(hue(l.a, l.b), opp) <= 35; };
  take(complementary, nearest(at(38, 22, opp), inHue), "Opposite your palette on the color wheel");
  take(complementary, nearest(at(66, 15, opp), inHue), "Opposite your palette, softer");
  return { coordinating, complementary, trim };
}
