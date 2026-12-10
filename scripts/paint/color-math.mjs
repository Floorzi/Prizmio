// Color math for the paint database. No dependencies.
// Everything here is OUR calculation from a manufacturer-published hex value.
// Published LRV always wins over computeLrv(); see docs/paint-vertical-plan.md.

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) throw new Error(`Bad hex: ${hex}`);
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

const lin = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

// sRGB (D65) -> CIE XYZ, Y in 0..1
export function rgbToXyz({ r, g, b }) {
  const R = lin(r), G = lin(g), B = lin(b);
  return {
    x: 0.4124564 * R + 0.3575761 * G + 0.1804375 * B,
    y: 0.2126729 * R + 0.7151522 * G + 0.072175 * B,
    z: 0.0193339 * R + 0.119192 * G + 0.9503041 * B,
  };
}

const D65 = { x: 0.95047, y: 1.0, z: 1.08883 };
const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);

export function xyzToLab({ x, y, z }) {
  const fx = f(x / D65.x), fy = f(y / D65.y), fz = f(z / D65.z);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

export const hexToLab = (hex) => xyzToLab(rgbToXyz(hexToRgb(hex)));

// Light reflectance estimated from the swatch. Used only when the brand
// publishes no LRV, and stored as lrvSource: "computed".
export const computeLrv = (hex) => Math.round(rgbToXyz(hexToRgb(hex)).y * 1000) / 10;

const deg = (r) => (r * 180) / Math.PI;
const rad = (d) => (d * Math.PI) / 180;

// CIEDE2000 (Sharma, Wu, Dalal 2005)
export function deltaE2000(l1, l2) {
  const { L: L1, a: a1, b: b1 } = l1;
  const { L: L2, a: a2, b: b2 } = l2;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
  const Cb = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const hp = (a, b) => (a === 0 && b === 0 ? 0 : (deg(Math.atan2(b, a)) + 360) % 360);
  const h1p = hp(a1p, b1), h2p = hp(a2p, b2);
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));
  const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hbp = (h1p + h2p) / 2;
    else hbp = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
  }
  const T = 1 - 0.17 * Math.cos(rad(hbp - 30)) + 0.24 * Math.cos(rad(2 * hbp)) +
    0.32 * Math.cos(rad(3 * hbp + 6)) - 0.2 * Math.cos(rad(4 * hbp - 63));
  const dTheta = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbp;
  const Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(rad(2 * dTheta)) * Rc;
  return Math.sqrt(
    (dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh)
  );
}

// Plain-English label for a cross-brand match. Never "identical".
// Match Score: how alike two colors look, 0 to 100, from CIEDE2000 (the international measure of
// visible color difference) and nothing else. Three fixed points set the scale:
//   100: identical.
//   95: a difference of 1, about the smallest step an eye notices side by side. Below it the two
//       read as the same color.
//   0: the two paints furthest apart in the whole catalog, Benjamin Moore Lizard Green 2030-10
//      against Hot Lips 2077-30, a difference of 77.77 (worked out across every paint with the
//      LRV-based lightness below, 2026-12-10).
//   100 means the numbers are identical (same LRV and same color values); anything measurably
//   different tops out at 99, however close.
// Between them a power curve, which spreads the near matches out so 99 and 95 mean different
// things. Labels by score, set by the owner (2026-12-10): 95-100 almost exact, 90-94 very
// close, 83-89 close, 75-82 similar, 74 and under clearly different. Scores are whole numbers;
// the label is read from the shown number, so the two can never disagree.
// A paint's color for measuring differences. Its lightness comes from its LRV, the brand's
// measurement of the real paint (LRV is luminance, Y x 100, so CIELAB L* follows directly); its hue
// and strength come from its published color values. Screen color values are an approximation and
// can disagree with the paint: Behr Shadow Mountain and Benjamin Moore Gray are both #585858 on
// screen, yet their LRVs are 9.8 and 11.5. Without an LRV the color values give all three.
export const lstarFromLrv = (lrv) => { const Y = lrv / 100; return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y; };
export function paintLab(c) {
  const lab = c.lab && Number.isFinite(c.lab.L) ? c.lab : hexToLab(c.hex);
  return c.lrv == null ? lab : { L: lstarFromLrv(c.lrv), a: lab.a, b: lab.b };
}
export const MAX_DE = 77.77;
const SCORE_P = Math.log(0.05) / Math.log(1 / MAX_DE);
export const matchScore = (dE) => (dE <= 0 ? 100 : Math.max(0, Math.min(99, Math.round(100 * (1 - Math.pow(Math.min(dE, MAX_DE) / MAX_DE, SCORE_P))))));
export const scoreLabel = (s) => (s >= 95 ? "almost exact" : s >= 90 ? "very close" : s >= 83 ? "close" : s >= 75 ? "similar" : "clearly different");
export const matchLabel = (dE) => scoreLabel(matchScore(dE));

// How candidate differs from the target, in the words a homeowner would use.
export function differenceNote(target, cand) {
  const notes = [];
  const dL = cand.L - target.L, da = cand.a - target.a, db = cand.b - target.b;
  if (Math.abs(dL) >= 1.5) notes.push(dL > 0 ? "lighter" : "darker");
  if (Math.abs(db) >= 1.5) notes.push(db > 0 ? "warmer (more yellow)" : "cooler (more blue)");
  if (Math.abs(da) >= 1.5) notes.push(da > 0 ? "pinker" : "greener");
  return notes;
}

// Scores and undertone computed from the color itself.
export function describe(hex) {
  const lab = hexToLab(hex);
  const chroma = Math.hypot(lab.a, lab.b);
  const hue = (deg(Math.atan2(lab.b, lab.a)) + 360) % 360;
  const names = [
    [45, "red"], [75, "orange"], [105, "yellow"], [125, "yellow-green"], [180, "green"],
    [220, "teal"], [285, "blue"], [325, "violet"], [350, "pink"], [360, "red"],
  ];
  const undertone = chroma < 1.5 ? "neutral" : names.find(([max]) => hue < max)[1];
  // Warm hues sit around yellow/orange/red; cool around green/blue. Scaled by chroma
  // so a near-neutral reads near zero.
  const warmDir = Math.cos(rad(hue - 60));
  const warmth = Math.round(Math.max(-100, Math.min(100, warmDir * Math.min(chroma, 40) * 2.5)));
  return {
    lab: { L: +lab.L.toFixed(2), a: +lab.a.toFixed(2), b: +lab.b.toFixed(2) },
    chroma: +chroma.toFixed(2),
    hue: +hue.toFixed(1),
    undertone,
    warmth, // -100 cool .. +100 warm
    saturation: Math.round(Math.min(100, chroma)),
    value: Math.round(lab.L),
  };
}

// Undertone as a homeowner hears it: Warm, Cool or None.
// A clear color is warm from red through yellow-green and cool from green through violet.
// A white, gray or black is judged the way painters judge it, against other neutrals rather
// than against a pure gray: almost every neutral paint carries a little yellow, so one with only
// a trace of it, or with a green or blue cast, reads as cool beside the rest. Dark colors hold
// less color for the same undertone, so the measure is scaled up as they get darker.
export function undertoneOf(hex) {
  const { L, a, b } = hexToLab(hex), chroma = Math.hypot(a, b);
  if (chroma < 1.5) return "None";
  const hue = (deg(Math.atan2(b, a)) + 360) % 360;
  if (chroma >= 14) return hue < 115 || hue >= 330 ? "Warm" : "Cool";
  // whites: so little color that the yellow alone decides it
  if (L > 90) return b >= 2.7 ? "Warm" : b < 1.2 ? "Cool" : "None";
  const w = (b + 0.5 * a) * (90 / Math.max(L, 25)) ** 0.7;
  return w >= 3.7 ? "Warm" : w < 3.1 ? "Cool" : "None";
}
