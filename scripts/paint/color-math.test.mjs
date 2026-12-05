// node scripts/paint/color-math.test.mjs
import { deltaE2000, hexToLab, computeLrv, describe, matchLabel } from "./color-math.mjs";
let fail = 0;
const near = (name, got, want, tol) => {
  const ok = Math.abs(got - want) <= tol;
  if (!ok) fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: got ${got.toFixed(4)} want ${want}`);
};
// Reference pairs from Sharma, Wu, Dalal (2005) CIEDE2000 test data.
const L = (L, a, b) => ({ L, a, b });
near("sharma 1", deltaE2000(L(50, 2.6772, -79.7751), L(50, 0, -82.7485)), 2.0425, 1e-4);
near("sharma 7", deltaE2000(L(50, 0, 0), L(50, -1, 2)), 2.3669, 1e-4);
near("sharma 17", deltaE2000(L(50, 2.5, 0), L(73, 25, -18)), 27.1492, 1e-4);
near("sharma 25", deltaE2000(L(60.2574, -34.0099, 36.2677), L(60.4626, -34.1751, 39.4387)), 1.2644, 1e-4);
near("sharma 34", deltaE2000(L(2.0776, 0.0795, -1.135), L(0.9033, -0.0636, -0.5514)), 0.9082, 1e-4);
const w = hexToLab("#ffffff");
near("white L", w.L, 100, 0.01); near("white a", w.a, 0, 0.01); near("white b", w.b, 0, 0.01);
near("black L", hexToLab("#000000").L, 0, 0.01);
near("mid gray L", hexToLab("#777777").L, 50.03, 0.05);
near("white LRV", computeLrv("#ffffff"), 100, 0.01);
near("same color dE", deltaE2000(hexToLab("#8a9a5b"), hexToLab("#8a9a5b")), 0, 1e-9);
const d = describe("#f0e6d2");
console.log("warm cream ->", JSON.stringify(d));
if (!(d.warmth > 0)) { fail++; console.log("FAIL cream should read warm"); }
const c = describe("#d5dde2");
console.log("cool gray  ->", JSON.stringify(c));
if (!(c.warmth < 0)) { fail++; console.log("FAIL blue-gray should read cool"); }
console.log(matchLabel(0.5), "|", matchLabel(2.5), "|", matchLabel(8));
console.log(fail ? `\n${fail} FAILED` : "\nAll passed");
process.exit(fail ? 1 : 0);
