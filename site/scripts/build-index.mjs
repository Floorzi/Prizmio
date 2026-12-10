// Writes public/colors.json: the whole database in a compact form for search, the color wall,
// the color map, the photo picker and the My Palette engine. Row: [name, code, hex, lrv, slug,
// brand index, family index, coordinating rows]. The last is the brand's own pairings as row numbers,
// only where the brand publishes them (Sherwin-Williams), and left off otherwise.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mergeAliases } from "../../scripts/paint/aliases.mjs";
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "..", "..", "data", "paint");
const BR = ["sherwin-williams", "benjamin-moore", "behr", "farrow-ball"];
// Only colors Samplize sells (see scripts/paint/sync-samplize.mjs), the same rule the pages use.
const soldFile = path.join(dir, "samplize.json");
const sold = process.env.PRIZMIO_ALL_COLORS === "1" || !fs.existsSync(soldFile) ? null : JSON.parse(fs.readFileSync(soldFile, "utf8")).brands;
const families = [], rows = [], brands = [], pending = [];
BR.forEach((key, bi) => {
  const j = JSON.parse(fs.readFileSync(path.join(dir, key + ".json"), "utf8"));
  const colors = mergeAliases(sold ? j.colors.filter((c) => sold[key]?.map?.[`${c.slug}|${c.code}`]) : j.colors);
  brands.push({ key, name: j.brand, count: colors.length });
  const byCode = new Map();
  for (const c of colors) {
    let fi = families.indexOf(c.family);
    if (fi < 0) fi = families.push(c.family) - 1;
    const r = rows.push([c.name, c.code, c.hex.slice(1), c.lrv ?? null, c.slug, bi, fi]) - 1;
    byCode.set(c.code, r);
    for (const x of c.alsoNumbered || []) byCode.set(x.code, r);
    if (c.coordinating?.length) pending.push([r, c.coordinating, byCode]);
  }
});
for (const [r, codes, byCode] of pending) { const co = [...new Set(codes.map((k) => byCode.get(k)).filter((i) => i != null && i !== r))]; if (co.length) rows[r].push(co); }
const out = path.join(here, "..", "public", "colors.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ brands, families, c: rows }));
console.log("colors.json", rows.length, "colors,", Math.round(fs.statSync(out).size / 1024), "KB");

// public/samples.json: what "Order all samples" needs. Each color's Samplize item number (the
// small sample) by color id, and the CJ tracking link. Loaded only when the drawer is opened.
if (sold) {
  const codeSlug = (code) => String(code).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const items = {};
  for (const key of BR) for (const [k, v] of Object.entries(sold[key]?.map || {})) { const [slug, code] = k.split("|"); items[`${slug}-${codeSlug(code)}`] = v[1]; }
  const affFile = path.join(dir, "affiliate.json"), aff = fs.existsSync(affFile) ? JSON.parse(fs.readFileSync(affFile, "utf8")) : {};
  // the tracking link goes out only in the live prizmio.com build (see trackingOn in page-data.mjs)
  const trackingOn = process.env.VERCEL_ENV === "production" || process.env.PRIZMIO_TRACK === "1";
  fs.writeFileSync(path.join(here, "..", "public", "samples.json"), JSON.stringify({ track: trackingOn ? aff.samplize || "" : "", items }));
  console.log("samples.json", Object.keys(items).length, "items");
}
