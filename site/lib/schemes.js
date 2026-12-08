// Color-theory accents for furniture and decor. These are decor colors, not paints.
import { oklch, maxChroma, hexOf } from "../../engine/color.mjs";

export const SCHEMES = {
  complementary: { name: "Complementary", offs: [180], text: "Opposite the wall color on the wheel. Most contrast." },
  split: { name: "Split complementary", offs: [150, 210], text: "Either side of the opposite. Softer contrast." },
  analogous: { name: "Analogous", offs: [-34, 34], text: "Next to the wall color. Low contrast." },
  triadic: { name: "Triadic", offs: [120, 240], text: "Three colors, evenly spaced. Most variety." },
  tonal: { name: "Tonal", offs: [0], text: "One color family, light to dark." },
};
export const SCHEME_KEYS = Object.keys(SCHEMES);
const HN = [[20, ["Deep rose", "Dusty rose", "Blush"]], [48, ["Oxblood", "Terracotta", "Shell pink"]], [72, ["Rust", "Clay", "Peach"]], [100, ["Bronze", "Ochre", "Wheat"]], [125, ["Deep olive", "Olive", "Pale olive"]], [165, ["Forest green", "Sage", "Mist green"]], [215, ["Deep teal", "Muted teal", "Seafoam"]], [275, ["Navy", "Dusty blue", "Powder blue"]], [315, ["Aubergine", "Lavender gray", "Pale lilac"]], [345, ["Plum", "Mauve", "Pale mauve"]], [361, ["Deep rose", "Dusty rose", "Blush"]]];
const hname = (h, t) => HN.find((x) => h < x[0])[1][t];
export const ok = (L, C, h) => hexOf(L, Math.min(C, maxChroma(L, h)), h);
const contrast = (L, L0) => { const d = Math.abs(L - L0) * 100; return d > 40 ? "Strong contrast" : d > 18 ? "Medium contrast" : "Soft contrast"; };

export function buildScheme(hex, key) {
  const O = oklch(hex), S = SCHEMES[key];
  const hues = S.offs.map((o) => (O.h + o + 360) % 360);
  const ca = Math.min(0.085, Math.max(0.05, 0.045 + 1.3 * O.C)), cn = Math.min(0.03, Math.max(0.01, O.C * 1.15));
  const large = [[0.93, 0.012, 85, "Soft white", "Sofa, curtains"], [0.72, 0.02, 80, "Stone", "Rug, upholstery"], [0.4, 0.045, 60, "Walnut brown", "Wood, leather"]].map(([L, c, h, n, use]) => {
    if (Math.abs(L - O.L) < 0.1) { let d = L >= O.L ? 1 : -1; if (L + d * 0.14 > 0.96 || L + d * 0.14 < 0.2) d = -d; L = L + d * 0.14; }
    return { n, use, hex: ok(L, c, h) };
  });
  const acc = key === "tonal"
    ? [[0.33, cn * 2.6, "Deep bronze"], [0.55, cn * 2.4, "Warm taupe"], [0.8, cn * 1.4, "Sand"]].map(([L, c, n]) => ({ n, use: contrast(L, O.L), hex: ok(L, c, O.h) }))
    : [[0.36, ca, 0], [0.58, ca * 0.95, 1], [0.84, ca * 0.5, 2]].map(([L, c, t], i) => { const h = hues[i % hues.length]; return { n: hname(h, t), use: contrast(L, O.L), hex: ok(L, c, h) }; });
  return { key, name: S.name, text: S.text, hue: O.h, hues: key === "tonal" ? [] : hues, ca, large, acc };
}
export const defaultScheme = (family) => (["Neutral", "White", "Black"].includes(family) ? "complementary" : "analogous");
