// Writes public/colors.json: the whole database in a compact form for search, the color wall,
// the color map and the photo picker. Row: [name, code, hex, lrv, slug, brand index, family index].
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "..", "..", "data", "paint");
const BR = ["sherwin-williams", "benjamin-moore", "behr", "farrow-ball"];
const families = [], rows = [], brands = [];
BR.forEach((key, bi) => {
  const j = JSON.parse(fs.readFileSync(path.join(dir, key + ".json"), "utf8"));
  brands.push({ key, name: j.brand, count: j.colors.length });
  for (const c of j.colors) {
    let fi = families.indexOf(c.family);
    if (fi < 0) fi = families.push(c.family) - 1;
    rows.push([c.name, c.code, c.hex.slice(1), c.lrv ?? null, c.slug, bi, fi]);
  }
});
const out = path.join(here, "..", "public", "colors.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ brands, families, c: rows }));
console.log("colors.json", rows.length, "colors,", Math.round(fs.statSync(out).size / 1024), "KB");
