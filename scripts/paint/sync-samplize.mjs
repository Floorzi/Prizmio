// Recalibrates which of our colors Samplize sells a sample of.
//   node scripts/paint/sync-samplize.mjs            download their catalog, rewrite data/paint/samplize.json
//   node scripts/paint/sync-samplize.mjs --force    write even if the result looks wrong (see the guard below)
//
// Samplize is the store behind every "Sample" button, so the site and the app show only the
// colors listed in data/paint/samplize.json. The full paint database is never touched: a color
// Samplize drops disappears from view and comes back by itself when they stock it again.
// Each entry keeps the product address and the store's item numbers, which is what a
// one-tap "order all my samples" link is made from.
//
// Guard: if their catalog comes back much smaller than last time, or a brand loses more than
// 15% of its colors in one run, something went wrong with the download, not with their stock.
// The file is then left as it was and the script exits with an error.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = process.env.PRIZMIO_DATA_DIR || path.join(here, "..", "..", "data", "paint");
const OUT = path.join(dir, "samplize.json");
const force = process.argv.includes("--force");
const VENDOR = { "sherwin-williams": ["sherwin-williams", "sherwin williams"], "benjamin-moore": ["benjamin moore"], behr: ["behr"], "farrow-ball": ["farrow & ball", "farrow and ball"] };
const norm = (s) => String(s || "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "");
const codeKey = (brand, code) => norm(brand === "sherwin-williams" ? String(code).replace(/^SW\s*/i, "") : brand === "farrow-ball" ? String(code).replace(/^No\.\s*/i, "") : code);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function catalog() {
  const all = [];
  for (let page = 1; ; page++) {
    let list = null;
    for (let tries = 0; tries < 4 && !list; tries++) {
      try {
        const r = await fetch(`https://samplize.com/products.json?limit=250&page=${page}`, { headers: { "user-agent": "Mozilla/5.0 (compatible; catalog-sync)" } });
        if (!r.ok) throw new Error("HTTP " + r.status);
        list = (await r.json()).products;
      } catch (e) { console.error(`page ${page}: ${e.message}, retrying`); await sleep(5000 * (tries + 1)); }
    }
    if (!list) throw new Error(`could not read page ${page} of the Samplize catalog`);
    if (!list.length) return all;
    all.push(...list);
    await sleep(600);
  }
}

const products = await catalog();
const before = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : null;
const out = { updated: new Date().toISOString().slice(0, 10), products: products.length, brands: {} };
const problems = [], fbHex = {};
for (const [key, names] of Object.entries(VENDOR)) {
  // one color per product, titled "Name (CODE)"; kits and bundles are not single colors
  const singles = products.filter((p) => names.includes(p.vendor.toLowerCase()) && p.product_type === "Sample");
  const byCode = new Map(), byName = new Map();
  const push = (m, k, p) => { if (k) (m.get(k) || m.set(k, []).get(k)).push(p); };
  for (const p of singles) {
    const m = p.title.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
    p._name = norm(m ? m[1] : p.title);
    push(byName, p._name, p); if (m) push(byCode, norm(m[2]), p);
  }
  const ours = JSON.parse(fs.readFileSync(path.join(dir, key + ".json"), "utf8")).colors, map = {};
  for (const c of ours) {
    const sameCode = byCode.get(codeKey(key, c.code)) || [], nk = norm(c.name);
    const p = sameCode.find((x) => x._name === nk) || sameCode[0] || ((byName.get(nk) || []).length === 1 ? byName.get(nk)[0] : null);
    if (!p) continue;
    // smallest sample first; a second size where there is one
    const vs = [...p.variants].sort((a, b) => +a.price - +b.price);
    map[`${c.slug}|${c.code}`] = [p.handle, vs[0].id, vs[1]?.id || 0];
    // Farrow & Ball publishes no screen colors; Samplize's own is our first source for them
    if (key === "farrow-ball") { const t = (Array.isArray(p.tags) ? p.tags : String(p.tags || "").split(", ")).find((x) => /^hex:#[0-9a-f]{6}$/i.test(x)); if (t) fbHex[c.code] = t.slice(4).toLowerCase(); }
  }
  const sold = Object.keys(map).length, was = before?.brands?.[key]?.sold;
  out.brands[key] = { ours: ours.length, sold, map };
  if (was && sold < was * 0.85) problems.push(`${key} fell from ${was} to ${sold} colors`);
  const gone = before ? Object.keys(before.brands?.[key]?.map || {}).filter((k) => !map[k]) : [], added = before ? Object.keys(map).filter((k) => !before.brands?.[key]?.map?.[k]) : [];
  console.log(`${key}: ${sold} of ${ours.length} sold by Samplize (${(sold / ours.length * 100).toFixed(1)}%)` + (before ? `, ${added.length} added, ${gone.length} dropped` : ""));
  for (const k of gone.slice(0, 20)) console.log(`  dropped: ${k.replace("|", " ")}`);
  for (const k of added.slice(0, 20)) console.log(`  added:   ${k.replace("|", " ")}`);
}
if (before && products.length < before.products * 0.8) problems.push(`their catalog fell from ${before.products} to ${products.length} products`);
if (problems.length && !force) {
  console.error("Not saved, this looks like a bad download: " + problems.join("; ") + ". Run again, or pass --force if it is real.");
  process.exit(1);
}
const same = before && JSON.stringify(before.brands) === JSON.stringify(out.brands);
if (same) console.log("No change since " + before.updated + ".");
else {
  fs.writeFileSync(OUT, JSON.stringify(out)); console.log("Saved " + path.relative(process.cwd(), OUT));
  if (Object.keys(fbHex).length) fs.writeFileSync(path.join(dir, "cache", "farrow-ball-samplize.json"), JSON.stringify({ source: "https://samplize.com/products.json (the hex: tag on each product)", fetched: out.updated, hex: fbHex }, null, 0));
}
