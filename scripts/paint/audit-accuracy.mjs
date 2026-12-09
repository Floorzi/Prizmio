// Accuracy audit, the parts that need no network: the colour maths, how well each published
// screen value agrees with the brand's own measured numbers, the labels we derive, and whether
// every "closest match" on the site really is the closest.
//   node scripts/paint/audit-accuracy.mjs [out.json]
import fs from "node:fs";
import { load, pageData } from "./page-data.mjs";
import { deltaE2000, hexToLab, computeLrv, matchLabel } from "./color-math.mjs";

const out = {}, pct = (a, b) => +((100 * a) / b).toFixed(1);
const q = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2); };
const dist = (arr) => ({ n: arr.length, mean: +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2), median: q(arr, 0.5), p90: q(arr, 0.9), p99: q(arr, 0.99), max: +Math.max(...arr).toFixed(2) });

// 1. CIEDE2000 against the published reference pairs (Sharma, Wu, Dalal 2005)
const REF = [[50, 2.6772, -79.7751, 50, 0, -82.7485, 2.0425], [50, 3.1571, -77.2803, 50, 0, -82.7485, 2.8615], [50, 2.8361, -74.02, 50, 0, -82.7485, 3.4412], [50, -1.3802, -84.2814, 50, 0, -82.7485, 1], [50, -1.1848, -84.8006, 50, 0, -82.7485, 1], [50, -0.9009, -85.5211, 50, 0, -82.7485, 1], [50, 0, 0, 50, -1, 2, 2.3669], [50, -1, 2, 50, 0, 0, 2.3669], [50, 2.49, -0.001, 50, -2.49, 0.0009, 7.1792], [50, 2.49, -0.001, 50, -2.49, 0.001, 7.1792], [50, 2.49, -0.001, 50, -2.49, 0.0011, 7.2195], [50, 2.49, -0.001, 50, -2.49, 0.0012, 7.2195], [50, -0.001, 2.49, 50, 0.0009, -2.49, 4.8045], [50, 2.5, 0, 50, 0, -2.5, 4.3065], [50, 2.5, 0, 73, 25, -18, 27.1492], [50, 2.5, 0, 61, -5, 29, 22.8977], [50, 2.5, 0, 56, -27, -3, 31.903], [50, 2.5, 0, 58, 24, 15, 19.4535], [60.2574, -34.0099, 36.2677, 60.4626, -34.1751, 39.4387, 1.2644], [63.0109, -31.0961, -5.8663, 62.8187, -29.7946, -4.0864, 1.263], [22.7233, 20.0904, -46.694, 23.0331, 14.973, -42.5619, 2.0373], [90.8027, -2.0831, 1.441, 91.1528, -1.6435, 0.0447, 1.4441], [2.0776, 0.0795, -1.135, 0.9033, -0.0636, -0.5514, 0.9082]];
const errs = REF.map(([L1, a1, b1, L2, a2, b2, want]) => Math.abs(deltaE2000({ L: L1, a: a1, b: b1 }, { L: L2, a: a2, b: b2 }) - want));
out.ciede2000 = { pairs: REF.length, pass: errs.filter((e) => e < 0.0001).length, worstError: +Math.max(...errs).toFixed(6) };
// sRGB -> Lab against known values
const labRef = [["#ffffff", 100, 0, 0], ["#000000", 0, 0, 0], ["#ff0000", 53.2408, 80.0925, 67.2032], ["#00ff00", 87.7347, -86.1827, 83.1793], ["#0000ff", 32.297, 79.1875, -107.8602], ["#777777", 50.0344, 0, 0]];
out.srgbToLab = { cases: labRef.length, worstError: +Math.max(...labRef.map(([h, L, a, b]) => { const l = hexToLab(h); return Math.max(Math.abs(l.L - L), Math.abs(l.a - a), Math.abs(l.b - b)); })).toFixed(3) };

const db = load(), all = Object.entries(db).flatMap(([k, B]) => B.colors.map((c) => ({ ...c, key: k })));
out.colours = Object.fromEntries(Object.entries(db).map(([k, B]) => [k, B.colors.length]));

// 2. Stored derived values are what the maths gives today
let stale = 0; for (const c of all) { const l = hexToLab(c.hex); if (Math.abs(l.L - c.lab.L) > 0.011 || Math.abs(l.a - c.lab.a) > 0.011 || Math.abs(l.b - c.lab.b) > 0.011) stale++; if (c.rgb && "#" + c.rgb.map((v) => v.toString(16).padStart(2, "0")).join("") !== c.hex) stale++; }
out.storedValuesStale = stale;

// 3. Does the screen colour agree with the brand's own measured lightness?
//    Published LRV is measured on real paint. The hex is the brand's screen stand-in for it.
out.screenVsMeasuredLightness = {};
for (const [k, B] of Object.entries(db)) {
  const d = B.colors.filter((c) => c.lrv != null).map((c) => Math.abs(computeLrv(c.hex) - c.lrv));
  out.screenVsMeasuredLightness[k] = { ...dist(d), within1: pct(d.filter((x) => x <= 1).length, d.length), within2: pct(d.filter((x) => x <= 2).length, d.length), over5: d.filter((x) => x > 5).length, lrvSource: B.colors[0].lrvSource };
  const worst = B.colors.filter((c) => c.lrv != null).map((c) => ({ n: c.name, code: c.code, hex: c.hex, lrv: c.lrv, fromHex: computeLrv(c.hex) })).sort((a, b) => Math.abs(b.fromHex - b.lrv) - Math.abs(a.fromHex - a.lrv)).slice(0, 5);
  out.screenVsMeasuredLightness[k].worst = worst;
}

// 4. Labels we derive
const fam = {};
for (const [k, B] of Object.entries(db)) {
  const withBrand = B.colors.filter((c) => (c.brandFamilies || []).length);
  fam[k] = { brandPublishesFamily: withBrand.length, shownMatchesBrand: withBrand.filter((c) => !c.familyOverridden).length, shownByMeasurementInstead: withBrand.filter((c) => c.familyOverridden).length, noBrandFamily: B.colors.length - withBrand.length };
}
out.family = fam;
const warmHue = (c) => c.lab.b + c.lab.a;
out.undertone = {
  counts: all.reduce((m, c) => ((m[c.undertone] = (m[c.undertone] || 0) + 1), m), {}),
  // sanity: a colour labelled Warm should not lean blue, one labelled Cool should not lean yellow-red
  warmButLeansCool: all.filter((c) => c.undertone === "Warm" && warmHue(c) < 0).length,
  coolButLeansWarm: all.filter((c) => c.undertone === "Cool" && warmHue(c) > 0).length,
  examples: all.filter((c) => (c.undertone === "Warm" && warmHue(c) < 0) || (c.undertone === "Cool" && warmHue(c) > 0)).slice(0, 12).map((c) => `${c.name} ${c.hex} ${c.undertone} a=${c.lab.a} b=${c.lab.b} fam=${c.familyShown}`),
};

// 5. Every "closest match" really is the closest (checked by brute force on a sample)
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const sample = []; const pool = [...all]; while (sample.length < 400) sample.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
let checked = 0, right = 0, labelRight = 0; const wrong = [], best = [];
for (const c of sample) {
  const d = pageData(c.key, c.slug); if (!d) continue;
  for (const key of Object.keys(db)) {
    if (key === c.key) continue;
    const shown = d.matches.find((m) => m.brandKey === key); if (!shown) continue;
    let bd = Infinity, bx = null; for (const x of db[key].colors) { const e = deltaE2000(c.lab, x.lab); if (e < bd) { bd = e; bx = x; } }
    checked++;
    if (Math.abs(bd - shown.dE) < 0.011) right++; else wrong.push(`${c.name} -> ${key}: shown ${shown.n} ${shown.dE}, true ${bx.name} ${bd.toFixed(2)}`);
    if (shown.label === matchLabel(shown.dE)) labelRight++;
    if (key !== "farrow-ball") best.push(bd);
  }
}
out.closestMatch = { coloursSampled: sample.length, matchesChecked: checked, trulyClosest: right, labelConsistent: labelRight, wrong: wrong.slice(0, 10) };
// how close the best cross-brand match usually is (the three big brands)
out.crossBrandGap = { ...dist(best), under1: pct(best.filter((x) => x < 1).length, best.length), under2: pct(best.filter((x) => x < 2).length, best.length), over3_5: pct(best.filter((x) => x >= 3.5).length, best.length) };

// 6. Farrow & Ball: no brand-published screen values
const fb = db["farrow-ball"]?.colors || [];
out.farrowBall = { colours: fb.length, markedApproximate: fb.filter((c) => c.approximate).length, sourcesDisagree: fb.filter((c) => c.sourcesDisagree).length };

const file = process.argv[2]; if (file) fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
