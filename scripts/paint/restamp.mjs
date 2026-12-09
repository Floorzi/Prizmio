#!/usr/bin/env node
// Recalculates the labels we derive from each color (undertone) in every brand file, without
// downloading anything. Run after changing how a label is worked out.
//   node scripts/paint/restamp.mjs
import fs from "node:fs";
import path from "node:path";
import { undertoneOf } from "./color-math.mjs";
const DIR = path.join(process.cwd(), "data", "paint");
for (const key of ["sherwin-williams", "benjamin-moore", "behr", "farrow-ball"]) {
  const file = path.join(DIR, key + ".json"); if (!fs.existsSync(file)) continue;
  const j = JSON.parse(fs.readFileSync(file, "utf8")); let n = 0;
  for (const c of j.colors) { const u = undertoneOf(c.hex); if (u !== c.undertone) { c.undertone = u; n++; } }
  fs.writeFileSync(file, JSON.stringify(j));
  console.log(`${j.brand}: undertone changed on ${n} of ${j.colors.length}`);
}
