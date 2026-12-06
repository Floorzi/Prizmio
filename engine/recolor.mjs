// Prizmio recolor core: repaint a surface in a photo or a rendered room.
//
// A painted wall in a photo is (paint color) x (the light landing on each spot). Shadows, texture,
// the warm glow near a lamp and the blue cast near a window are all in the light, not the paint.
// So: divide each pixel by the wall's current color to recover the light, per color channel so
// colored light survives, then multiply by the new paint. Everything happens in linear light.
//
//   base    the wall as it is now, as a linear-light color. Two ways to get it:
//           1. the user names their current paint  -> hexToLinear(thatPaint)  ("calibrated")
//              The photo's own exposure and light color are kept, so the result is what a camera
//              would see with the new paint on that wall.
//           2. estimateBase(photo, mask)           -> the fully lit wall as photographed ("reference")
//              The fully lit part of the wall comes out as exactly the published color.
//   target  the new paint, linear light.
//
// The same math exists three times and must stay identical: recolorPixel() below (reference, used
// for tests and exports), RECOLOR_GLSL (website, WebGL) and RECOLOR_SKSL (apps, Skia).
// engine/recolor.gl-test.mjs proves the shader matches recolorPixel() to within one 8-bit step.
import { toLinear, toSrgb, clamp01, luminance, hexToLinear } from "./color.mjs";

const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// Tunables, mirrored as constants in the shader source below.
export const K = {
  REL_LO: 0.04, REL_HI: 0.2,    // below this a channel of the old wall color is too dark to divide by
  GLARE_S0: 1.3, GLARE_S1: 2.5, // a spot this many times brighter than the lit wall is glare, not paint
  GLARE_M0: 0.9, GLARE_M1: 1.0, // ...and it has to be at the top of the camera's range
  GLARE_KEEP: 1,                // how much of a glare spot stays as photographed (the rest takes the paint, very bright)
  LIFT: 0.2, LIFT_MIN: 0.6, LIFT_S0: 0.7,    // how much shadows open up when the new paint is lighter (see shadowGamma)
};

// A lighter wall bounces more light around the room, so the shadows on it are softer than the same
// shadows were on a dark wall. Going from navy to white with the navy wall's deep shadows kept as
// they are gives near-black patches no white room has. So when the new paint is lighter, shadows are
// opened up: shading in the shadows (below LIFT_S0 of fully lit) is raised to this power (1 = unchanged). Fully lit stays
// exactly the published color, and repainting darker changes nothing.
export function shadowGamma(base, target) {
  const ratio = Math.max(1, luminance(target) / Math.max(luminance(base), 1e-4));
  return Math.max(K.LIFT_MIN, 1 / (1 + K.LIFT * Math.log2(ratio)));
}

// One pixel. px, base, target: linear-light [r,g,b]. Returns linear-light [r,g,b].
export function recolorPixel(px, base, target, out = [0, 0, 0]) {
  const sLum = luminance(px) / Math.max(luminance(base), 1e-4);
  const lift = sLum < K.LIFT_S0 ? Math.pow(Math.max(sLum, 1e-4) / K.LIFT_S0, shadowGamma(base, target) - 1) : 1;
  let k = 0;
  for (let c = 0; c < 3; c++) {
    // light on this spot in this channel; falls back to overall brightness where the old color is
    // too dark in that channel to trust (a navy wall says almost nothing about red light)
    const s = mix(sLum, px[c] / Math.max(base[c], 1e-4), smooth(K.REL_LO, K.REL_HI, base[c]));
    out[c] = target[c] * s * lift;
    if (out[c] > k) k = out[c];
  }
  // Light brighter than "fully lit" rolls off smoothly toward the top of the range instead of
  // clipping, so texture survives. At exactly fully lit (s = 1) nothing is changed: the color is
  // the published one.
  const t = Math.max(target[0], target[1], target[2]);
  if (k > t && t < 0.999) {
    const room = 1 - t, k2 = t + room * (1 - Math.exp(-(k - t) / room));
    for (let c = 0; c < 3; c++) out[c] *= k2 / k;
  }
  // Glare and light sources stay as photographed.
  const w = smooth(K.GLARE_S0, K.GLARE_S1, sLum) * smooth(K.GLARE_M0, K.GLARE_M1, Math.max(px[0], px[1], px[2]));
  for (let c = 0; c < 3; c++) out[c] = mix(out[c], px[c], w * K.GLARE_KEEP);
  return out;
}

const LUT = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255));
const maskAt = (mask, i) => (mask instanceof Float32Array ? mask[i] : mask[i] / 255);

// The wall as photographed where it is fully lit: the average of the masked pixels between the
// 35th and 75th brightness percentile: the typical, evenly lit part of the wall. Shadows fall below
// that band, and sun patches and glare above it, so neither drags the result dark or light.
// rgba: 8-bit sRGB RGBA. mask: Uint8 (0..255) or Float32 (0..1), one value per pixel.
export function estimateBase(rgba, mask, { lo = 0.55, hi = 0.92 } = {}) {
  const n = mask.length, hist = new Uint32Array(1024);
  const lumOf = (i) => luminance([LUT[rgba[i * 4]], LUT[rgba[i * 4 + 1]], LUT[rgba[i * 4 + 2]]]);
  const usable = (i) => maskAt(mask, i) > 0.5 && Math.max(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) < 250;
  const bin = (y) => Math.min(1023, Math.floor(Math.sqrt(y) * 1023));
  let count = 0;
  for (let i = 0; i < n; i++) if (usable(i)) { hist[bin(lumOf(i))]++; count++; }
  if (!count) return null;
  let acc = 0, bLo = 0, bHi = 1023, seenLo = false;
  for (let b = 0; b < 1024; b++) {
    acc += hist[b];
    if (!seenLo && acc >= count * lo) { bLo = b; seenLo = true; }
    if (acc >= count * hi) { bHi = b; break; }
  }
  const sum = [0, 0, 0]; let m = 0;
  for (let i = 0; i < n; i++) {
    if (!usable(i)) continue;
    const b = bin(lumOf(i));
    if (b < bLo || b > bHi) continue;
    sum[0] += LUT[rgba[i * 4]]; sum[1] += LUT[rgba[i * 4 + 1]]; sum[2] += LUT[rgba[i * 4 + 2]]; m++;
  }
  return sum.map((v) => v / m);
}

// Whole image. Returns a new 8-bit sRGB RGBA buffer. Soft mask edges blend in linear light.
// opts.target: "#rrggbb" of the new paint. opts.base: "#rrggbb" of the current paint, a linear
// [r,g,b], or omitted to estimate it from the photo.
export function recolorImage(rgba, mask, opts) {
  const target = hexToLinear(opts.target);
  const base = typeof opts.base === "string" ? hexToLinear(opts.base) : opts.base || estimateBase(rgba, mask);
  const out = new Uint8ClampedArray(rgba);
  if (!base) return out;
  const px = [0, 0, 0], o = [0, 0, 0];
  for (let i = 0; i < mask.length; i++) {
    const a = maskAt(mask, i);
    if (a <= 0) continue;
    const j = i * 4;
    px[0] = LUT[rgba[j]]; px[1] = LUT[rgba[j + 1]]; px[2] = LUT[rgba[j + 2]];
    recolorPixel(px, base, target, o);
    for (let c = 0; c < 3; c++) out[j + c] = Math.round(255 * toSrgb(clamp01(mix(px[c], o[c], a))));
  }
  return out;
}

// ---- Shader source. Functions only; valid in both GLSL ES and SkSL. ----
const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
export const RECOLOR_CORE = `
vec3 pzToLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 pzToSrgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
float pzLum(vec3 c) { return dot(c, vec3(0.2126729, 0.7151522, 0.072175)); }
vec3 pzRecolor(vec3 px, vec3 base, vec3 target) {
  float sLum = pzLum(px) / max(pzLum(base), 1e-4);
  float gam = max(${f(K.LIFT_MIN)}, 1.0 / (1.0 + ${f(K.LIFT)} * log2(max(1.0, pzLum(target) / max(pzLum(base), 1e-4)))));
  float lift = sLum < ${f(K.LIFT_S0)} ? pow(max(sLum, 1e-4) / ${f(K.LIFT_S0)}, gam - 1.0) : 1.0;
  vec3 s = mix(vec3(sLum), px / max(base, vec3(1e-4)), smoothstep(vec3(${f(K.REL_LO)}), vec3(${f(K.REL_HI)}), base));
  vec3 o = target * s * lift;
  float k = max(o.r, max(o.g, o.b));
  float t = max(target.r, max(target.g, target.b));
  if (k > t && t < 0.999) { float room = 1.0 - t; o *= (t + room * (1.0 - exp(-(k - t) / room))) / k; }
  float w = smoothstep(${f(K.GLARE_S0)}, ${f(K.GLARE_S1)}, sLum) * smoothstep(${f(K.GLARE_M0)}, ${f(K.GLARE_M1)}, max(px.r, max(px.g, px.b)));
  return mix(o, px, w * ${f(K.GLARE_KEEP)});
}`;

// Up to four surfaces at once (walls, accent wall, ceiling, trim), one per channel of the mask
// image, each with its own current color and new paint. uOn switches a surface on or off. uSplit is
// the before/after slider: everything left of it (0..1 across the picture) shows the original.
const LAYERS = [0, 1, 2, 3];
const UNIFORMS = "uniform vec3 " + LAYERS.map((n) => `uBase${n}, uTarget${n}`).join(", ") + "; uniform vec4 uOn; uniform float uSplit;";
const COMPOSE = LAYERS.map((n) => `  px = mix(px, pzRecolor(src, uBase${n}, uTarget${n}), m.${"rgba"[n]});`).join("\n");

// Website: WebGL fragment shader. uImage = the photo (sRGB), uMask = one surface per channel.
export const RECOLOR_GLSL = `precision highp float;
uniform sampler2D uImage; uniform sampler2D uMask; ${UNIFORMS} varying vec2 vUv;
${RECOLOR_CORE}
void main() {
  vec3 src = pzToLinear(texture2D(uImage, vUv).rgb);
  vec4 m = texture2D(uMask, vUv) * uOn;
  vec3 px = src;
${COMPOSE}
  if (vUv.x < uSplit) px = src;
  gl_FragColor = vec4(pzToSrgb(px), 1.0);
}`;

// Apps: Skia runtime effect (React Native Skia). Same inputs; uSize is the picture size in pixels.
export const RECOLOR_SKSL = `uniform shader uImage; uniform shader uMask; ${UNIFORMS} uniform vec2 uSize;
${RECOLOR_CORE}
half4 main(vec2 xy) {
  vec3 src = pzToLinear(uImage.eval(xy).rgb);
  vec4 m = uMask.eval(xy) * uOn;
  vec3 px = src;
${COMPOSE}
  if (xy.x < uSplit * uSize.x) px = src;
  return half4(half3(pzToSrgb(px)), 1.0);
}`;

// Reference for the layered shaders. masks: RGBA bytes, one surface per channel.
// layers: up to four of { base: [r,g,b] linear, target: [r,g,b] linear } or null for "off".
export function recolorLayers(rgba, masks, layers) {
  const out = new Uint8ClampedArray(rgba), src = [0, 0, 0], px = [0, 0, 0], o = [0, 0, 0];
  for (let j = 0; j < rgba.length; j += 4) {
    for (let c = 0; c < 3; c++) px[c] = src[c] = LUT[rgba[j + c]];
    for (let n = 0; n < 4; n++) {
      const L = layers[n], a = L ? masks[j + n] / 255 : 0;
      if (a <= 0) continue;
      recolorPixel(src, L.base, L.target, o);
      for (let c = 0; c < 3; c++) px[c] = mix(px[c], o[c], a);
    }
    for (let c = 0; c < 3; c++) out[j + c] = Math.round(255 * toSrgb(clamp01(px[c])));
  }
  return out;
}
