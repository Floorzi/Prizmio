import { toLinear, toSrgb, hexToLinear, linearToHex, luminance, hexToOklab, SRGB_TO_P3, P3_TO_SRGB, hexToDisplayP3, computeLrv, oklch } from "./color.mjs";
let fail = 0;
const near = (name, got, want, tol) => { const ok = Math.abs(got - want) <= tol; if (!ok) fail++; console.log(`${ok ? "ok  " : "FAIL"} ${name}: got ${(+got).toFixed(5)} want ${want}`); };
for (const v of [0, 0.001, 0.04, 0.2, 0.5, 0.9, 1]) near(`transfer round trip ${v}`, toSrgb(toLinear(v)), v, 1e-12);
near("mid gray linear", toLinear(0.5), 0.21404, 1e-5);
for (const h of ["#d1cbc1", "#2f3d4c", "#ffffff", "#000000", "#b54d7f"]) if (linearToHex(hexToLinear(h)) !== h) { fail++; console.log("FAIL hex round trip", h); } else console.log("ok   hex round trip", h);
near("luminance matches LRV math", luminance(hexToLinear("#d1cbc1")) * 100, computeLrv("#d1cbc1"), 0.05);
// OKLab reference values from Björn Ottosson's definition: white is L=1, a=b=0
const w = hexToOklab("#ffffff"); near("oklab white L", w.L, 1, 1e-4); near("oklab white a", w.a, 0, 1e-4); near("oklab white b", w.b, 0, 1e-4);
const o = hexToOklab("#b54d7f"), p = oklch("#b54d7f"); near("oklab agrees with oklch", Math.hypot(o.a, o.b), p.C, 1e-9);
// sRGB -> Display P3, reference matrix from the CSS Color 4 specification
const REF = [[0.8224621, 0.177538, 0], [0.0331941, 0.9668058, 0], [0.0170827, 0.0723974, 0.9105199]];
REF.forEach((r, i) => r.forEach((v, j) => near(`sRGB->P3 [${i}][${j}]`, SRGB_TO_P3[i][j], v, 2e-4)));
const id = SRGB_TO_P3.map((r) => P3_TO_SRGB[0].map((_, j) => r.reduce((s, v, k) => s + v * P3_TO_SRGB[k][j], 0)));
near("P3 matrix inverse", id[0][0] + id[1][1] + id[2][2], 3, 1e-9);
const g = hexToDisplayP3("#808080"); near("a gray stays the same gray in P3", g[0], 128 / 255, 1e-4); near("gray stays neutral in P3", g[0] - g[2], 0, 1e-4);
const red = hexToDisplayP3("#ff0000"); near("sRGB red is inside P3 (r)", red[0], 0.9175, 1e-3); near("sRGB red is inside P3 (g)", red[1], 0.2003, 1e-3);
console.log(fail ? `\n${fail} FAILED` : "\nAll passed"); process.exit(fail ? 1 : 0);
