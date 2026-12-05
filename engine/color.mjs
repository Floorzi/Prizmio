// Prizmio color engine: the one place color math lives. The website and both apps import this
// file, so a number shown in one place is the same number everywhere.
// Paint values are published as sRGB. Everything physical (mixing, recoloring, light) is done in
// linear light; everything perceptual (distance, undertone) in CIELAB or OKLab.
export * from "../scripts/paint/color-math.mjs";
export { oklch, maxChroma, saturation, hexOf } from "../scripts/paint/oklch.mjs";
import { hexToRgb } from "../scripts/paint/color-math.mjs";

// sRGB transfer function, channel in 0..1
export const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const toSrgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// "#rrggbb" -> linear-light [r, g, b], each 0..1
export function hexToLinear(hex) {
  const { r, g, b } = hexToRgb(hex);
  return [toLinear(r / 255), toLinear(g / 255), toLinear(b / 255)];
}
export const linearToHex = (rgb) =>
  "#" + rgb.map((v) => Math.round(clamp01(toSrgb(clamp01(v))) * 255).toString(16).padStart(2, "0")).join("");

// Relative luminance of a linear sRGB color (CIE Y, 0..1). LRV = 100 * this.
export const luminance = ([r, g, b]) => 0.2126729 * r + 0.7151522 * g + 0.072175 * b;

export function hexToOklab(hex) {
  const [R, G, B] = hexToLinear(hex);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

// ---- Display P3 ----
// Derived from the published primaries instead of typed constants, so there is nothing to mistype.
const mul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
const inv3 = (m) => {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  return [[A, -(b * i - c * h), b * f - c * e], [B, a * i - c * g, -(a * f - c * d)], [C, -(a * h - b * g), a * e - b * d]].map((r) => r.map((v) => v / det));
};
function rgbToXyzMatrix(prim, white) {
  const xyz = ([x, y]) => [x / y, 1, (1 - x - y) / y];
  const P = prim.map(xyz), W = xyz(white);
  const M = [0, 1, 2].map((r) => P.map((p) => p[r]));
  const S = inv3(M).map((r) => r[0] * W[0] + r[1] * W[1] + r[2] * W[2]);
  return M.map((r) => r.map((v, j) => v * S[j]));
}
const D65_XY = [0.3127, 0.329];
const SRGB_TO_XYZ = rgbToXyzMatrix([[0.64, 0.33], [0.3, 0.6], [0.15, 0.06]], D65_XY);
const P3_TO_XYZ = rgbToXyzMatrix([[0.68, 0.32], [0.265, 0.69], [0.15, 0.06]], D65_XY);
export const SRGB_TO_P3 = mul(inv3(P3_TO_XYZ), SRGB_TO_XYZ);
export const P3_TO_SRGB = inv3(SRGB_TO_P3);
const apply = (M, v) => M.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);

// The same physical color expressed for a Display P3 screen. Display P3 uses the sRGB transfer curve.
// Returns encoded channels 0..1, ready for CSS color(display-p3 r g b) or a P3-tagged image.
export function hexToDisplayP3(hex) {
  return apply(SRGB_TO_P3, hexToLinear(hex)).map((v) => toSrgb(clamp01(v)));
}
export const cssDisplayP3 = (hex) => `color(display-p3 ${hexToDisplayP3(hex).map((v) => v.toFixed(4)).join(" ")})`;
