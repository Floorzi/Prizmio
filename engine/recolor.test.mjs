// Accuracy tests for the recolor core, on scenes where the right answer is known exactly.
import { recolorPixel, estimateBase, recolorImage } from "./recolor.mjs";
import { hexToLinear, linearToHex, toSrgb, hexToLab, deltaE2000, clamp01 } from "./color.mjs";
let fail = 0;
const check = (name, ok, detail = "") => { if (!ok) fail++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? "  " + detail : ""}`); };
const dE = (h1, h2) => deltaE2000(hexToLab(h1), hexToLab(h2));
const enc = (lin) => lin.map((v) => Math.round(255 * toSrgb(clamp01(v))));
const hexAt = (buf, i) => "#" + [0, 1, 2].map((c) => buf[i * 4 + c].toString(16).padStart(2, "0")).join("");

const AG = "#d1cbc1", NAVAL = "#2f3d4c", ALABASTER = "#edeae0", EVERGREEN = "#95978a", TRICORN = "#2f2f30", CORAL = "#ed7b6c";

// 1. A fully lit wall becomes exactly the new paint, for every pair.
for (const [from, to] of [[AG, NAVAL], [NAVAL, AG], [AG, ALABASTER], [TRICORN, ALABASTER], [ALABASTER, TRICORN], [EVERGREEN, CORAL], [CORAL, EVERGREEN]]) {
  const got = linearToHex(recolorPixel(hexToLinear(from), hexToLinear(from), hexToLinear(to)));
  check(`fully lit ${from} -> ${to}`, got === to, `got ${got}`);
}

// 2. Physics check: build the same wall twice, once in each paint, under the same uneven, colored
//    light. Recoloring photo A must reproduce photo B.
const W = 64, H = 48, N = W * H;
function scene(paintHex, light) {
  const p = hexToLinear(paintHex), rgba = new Uint8ClampedArray(N * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, s = light(x, y);
    for (let c = 0; c < 3; c++) rgba[i * 4 + c] = Math.round(255 * toSrgb(clamp01(p[c] * s[c])));
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}
// shadow gradient left to right, a soft texture, and warm light fading to cool across the wall
const light = (x, y) => {
  const shade = 0.25 + 0.75 * Math.min(1, (x / W) * 1.8), tex = 1 - (0.04 * ((x * 7 + y * 13) % 5)) / 4, warm = x / W;
  return [shade * tex * (0.92 + 0.08 * warm), shade * tex * 0.96, shade * tex * (1.0 - 0.1 * warm)];
};
const full = new Uint8Array(N).fill(255);
// The only error allowed is the rounding of an 8-bit photo: one step per channel (measured in
// steps, because near gray a single step already reads as 1 to 2 dE). A dark wall repainted light
// magnifies that rounding, so it gets a few steps; real photos are processed in floating point.
const worst = (a, b) => { let w = 0; for (let i = 0; i < N * 4; i++) w = Math.max(w, Math.abs(a[i] - b[i])); return w; };
for (const [from, to] of [[AG, EVERGREEN], [AG, NAVAL], [EVERGREEN, AG], [AG, CORAL], [ALABASTER, TRICORN], [NAVAL, EVERGREEN]]) {
  const got = recolorImage(scene(from, light), full, { target: to, base: from }), want = scene(to, light);
  const limit = hexToLab(from).L < 35 ? 6 : 1;
  // Lit wall (the right-hand side of the scene) must match exactly. In shadow, a lighter paint is
  // allowed to come out brighter than plain multiplication (a light wall fills its own shadows),
  // never darker; a darker or equal paint must still match exactly.
  let w = 0, dark = 0; const lighter = hexToLab(to).L > hexToLab(from).L;
  for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) {
    const d = got[i * 4 + c] - want[i * 4 + c];
    if (i % W >= W * 0.45 || !lighter) w = Math.max(w, Math.abs(d)); else dark = Math.max(dark, -d);
  }
  check(`same wall, same light: ${from} -> ${to}`, w <= limit, `worst difference ${w} of 255 steps (limit ${limit})`);
  check(`shadows never darker than plain shading: ${from} -> ${to}`, dark <= limit, `${dark} steps darker`);
}

// 3. Without knowing the current paint: the lit part of the wall is found and lands on the new color.
{
  const A = scene(AG, (x) => { const s = x < W * 0.35 ? 0.3 + 0.6 * (x / (W * 0.35)) : 1; return [s, s, s]; });
  const base = estimateBase(A, full);
  check("lit wall found from the photo", dE(linearToHex(base), AG) < 0.5, `estimated ${linearToHex(base)} vs ${AG}`);
  const got = recolorImage(A, full, { target: NAVAL });
  const i = (H >> 1) * W + (W - 4), j = (H >> 1) * W + 2;
  check("lit area is the published color", dE(hexAt(got, i), NAVAL) < 0.6, hexAt(got, i));
  check("shadow stays darker than lit", got[j * 4 + 2] < got[i * 4 + 2]);
}

// 4. Mask: untouched outside, exact blend on a soft edge.
{
  const A = scene(AG, () => [1, 1, 1]);
  const mask = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) mask[y * W + x] = x < 20 ? 0 : x < 28 ? Math.round(((x - 20) / 8) * 255) : 255;
  const got = recolorImage(A, mask, { target: NAVAL, base: AG });
  let same = true;
  for (let i = 0; i < N; i++) if (mask[i] === 0) for (let c = 0; c < 4; c++) if (got[i * 4 + c] !== A[i * 4 + c]) same = false;
  check("pixels outside the mask are untouched", same);
  const i = 10 * W + 24, a = mask[i] / 255, p = hexToLinear(AG), t = hexToLinear(NAVAL);
  const want = enc([0, 1, 2].map((c) => p[c] + (t[c] - p[c]) * a));
  check("soft edge blends in linear light", [0, 1, 2].every((c) => Math.abs(got[i * 4 + c] - want[c]) <= 1), `${[...got.slice(i * 4, i * 4 + 3)]} vs ${want}`);
}

// 5. Glare and bright light.
{
  const o = recolorPixel([1, 1, 1], hexToLinear(TRICORN), hexToLinear(NAVAL));
  check("glare on a dark wall stays bright", o.every((v) => v > 0.95), o.map((v) => v.toFixed(2)).join(","));
  const t = hexToLinear(CORAL), b = hexToLinear(AG);
  const a1 = recolorPixel(b.map((v) => v * 1.15), b, t), a2 = recolorPixel(b.map((v) => v * 1.3), b, t);
  check("brighter light gives a brighter result", a2[0] > a1[0] && a2[1] > a1[1]);
  check("never exceeds white", a2.every((v) => v <= 1.0001));
  check("keeps the paint's hue when very bright", Math.abs(a2[1] / a2[0] - t[1] / t[0]) < 1e-6);
}

// 6. Repainting a wall its own color changes nothing.
{
  const A = scene(EVERGREEN, light), got = recolorImage(A, full, { target: EVERGREEN, base: EVERGREEN });
  let d = 0;
  for (let i = 0; i < N * 4; i++) d = Math.max(d, Math.abs(got[i] - A[i]));
  check("same color in, same photo out", d <= 1, `max channel step ${d}`);
}
console.log(fail ? `\n${fail} FAILED` : "\nAll passed");
process.exit(fail ? 1 : 0);
