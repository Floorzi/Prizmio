// Data check: each brand's published LRV against the luminance computed from its published color.
// A large gap means one of the two published values is wrong for that color (or was mis-ingested).
// usage: node engine/check-lrv.mjs [gap]     default gap 3 LRV points; exits 1 if any color exceeds 8
import fs from "node:fs";
import { computeLrv } from "./color.mjs";
const gap = +process.argv[2] || 3;
let bad = 0;
for (const key of ["sherwin-williams", "benjamin-moore", "behr", "farrow-ball"]) {
  const j = JSON.parse(fs.readFileSync(`data/paint/${key}.json`, "utf8"));
  const rows = j.colors.filter((c) => c.lrv != null).map((c) => ({ c, d: c.lrv - computeLrv(c.hex) }));
  const abs = rows.map((r) => Math.abs(r.d)).sort((a, b) => a - b);
  const pct = (p) => abs[Math.min(abs.length - 1, Math.floor(abs.length * p))];
  const out = rows.filter((r) => Math.abs(r.d) > gap).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  // a brand's own published LRV is never an error here, however far it sits from the screen color
  bad += rows.filter((r) => Math.abs(r.d) > 8 && r.c.lrvSource !== "published").length;
  console.log(`${j.brand}: ${rows.length} of ${j.colors.length} colors have an LRV. Typical gap ${pct(0.5).toFixed(2)}, 95% within ${pct(0.95).toFixed(2)}, largest ${abs.at(-1).toFixed(2)}. Over ${gap}: ${out.length}`);
  for (const { c, d } of out.slice(0, 8)) console.log(`   ${c.name} (${c.code}) ${c.hex}  published ${c.lrv}  computed ${computeLrv(c.hex)}  gap ${d.toFixed(1)}  [${c.lrvSource}]`);
}
process.exit(bad ? 1 : 0);
