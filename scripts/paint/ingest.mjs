#!/usr/bin/env node
// Paint database ingest. Pulls each brand's published color list into data/paint/<brand>.json
// in one common shape. Published values are kept as published; anything we calculate is marked.
//   node scripts/paint/ingest.mjs sw | behr | bm [--limit=N]
// Benjamin Moore publishes one page per color, so that pull is slow and resumable.
import fs from "node:fs";
import path from "node:path";
import { hexToLab, describe, computeLrv, deltaE2000, undertoneOf } from "./color-math.mjs";
import { saturation, oklch } from "./oklch.mjs";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "data", "paint");
const CACHE = path.join(OUT, "cache");
fs.mkdirSync(CACHE, { recursive: true });
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const slug = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const title = (s) => s.toLowerCase().replace(/(^|[\s\-/(])([a-z])/g, (m, a, b) => a + b.toUpperCase());
const get = async (url) => {
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "*/*" } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.text();
};

// Our own family, the same rule for every brand (owner, 2026-12-03: grays and beiges are both Neutral).
export function family(hex) {
  const d = describe(hex), L = d.lab.L, c = d.chroma, h = oklch(hex).h;
  const warm = h >= 35 && h < 115;
  if (L > 90 && c < 9) return "White";
  if (L < 22 && c < 8) return "Black";
  if (c < 5) return "Neutral";
  if (warm) {
    if (L < 42 && c >= 8 && c < 30) return "Brown";
    if (h < 50 && c >= 10) return L >= 62 ? "Pink" : L < 45 && c < 35 ? "Brown" : "Red";
    if (c < 20) return "Neutral";
    if (L < 55 && c < 45) return "Brown";
    return h < 78 ? "Orange" : "Yellow";
  }
  if (c < 7) return "Neutral";
  if (h < 35 || h >= 345) return L >= 72 ? "Pink" : L < 40 && c < 30 ? "Brown" : "Red";
  if (h < 195) return "Green";
  if (h < 285) return "Blue";
  if (h < 325) return "Purple";
  return L >= 60 ? "Pink" : "Red";
}
const satPct = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  return Math.round((d ? d / (1 - Math.abs(2 * l - 1)) : 0) * 100);
};
// Fields calculated from the published hex.
function derive(hex) {
  const d = describe(hex);
  return {
    lab: d.lab, chroma: d.chroma, hue: d.hue, saturation: saturation(hex).pct,
    undertone: undertoneOf(hex),
    family: family(hex),
  };
}
const finish = (brand, key, colors, source) => {
  const seen = new Map();
  for (const c of colors) {
    let s = c.slug, n = 2;
    while (seen.has(s)) s = `${c.slug}-${slug(c.code) || n++}`;
    c.slug = s; seen.set(s, 1);
  }
  const file = path.join(OUT, `${key}.json`);
  fs.writeFileSync(file, JSON.stringify({ brand, key, source, fetched: new Date().toISOString().slice(0, 10), count: colors.length, colors }));
  console.log(`${brand}: ${colors.length} colors -> ${path.relative(ROOT, file)}`);
};

async function sw() {
  const url = "https://api.sherwin-williams.com/prism/v1/colors/sherwin";
  const raw = JSON.parse(await get(url));
  const byId = new Map(raw.map((c) => [String(c.id), c]));
  const ref = (id) => { const c = byId.get(String(id)); return c && !c.archived ? `SW ${c.colorNumber}` : null; };
  const strips = new Map();
  for (const c of raw) if (c.storeStripLocator && !c.archived) {
    const k = c.storeStripLocator.replace(/\d+$/, "");
    (strips.get(k) || strips.set(k, []).get(k)).push(c);
  }
  const colors = raw.filter((c) => !c.archived).map((c) => {
    const hex = c.hex.toLowerCase();
    const k = c.storeStripLocator ? c.storeStripLocator.replace(/\d+$/, "") : null;
    const strip = k ? [...new Set(strips.get(k).slice().sort((a, b) => a.storeStripLocator.localeCompare(b.storeStripLocator)).map((x) => `SW ${x.colorNumber}`))] : [];
    const fam = (c.colorFamilyNames || [])[0] || null;
    return {
      name: c.name, code: `SW ${c.colorNumber}`, slug: slug(c.name), hex, rgb: [c.red, c.green, c.blue],
      // The feed sends 0 where it has no LRV (SW 1084 Bison). No paint reflects nothing, so that is
      // a missing value: use the luminance of the published color, which tracks SW's own LRV to 0.1.
      lrv: c.lrv > 0 ? +c.lrv.toFixed(1) : computeLrv(hex), lrvSource: c.lrv > 0 ? "published" : "calculated from the published color",
      brandFamily: fam, collections: (c.brandedCollectionNames || []).filter((x) => /Top 50|Color of the Year|Colormix/i.test(x)),
      interior: !!c.isInterior, exterior: !!c.isExterior,
      strip, stripId: c.storeStripLocator || null,
      coordinating: ["coord1ColorId", "coord2ColorId", "whiteColorId"].map((x) => ref((c.coordinatingColors || {})[x])).filter(Boolean),
      similar: (c.similarColors || []).map(ref).filter(Boolean),
      url: fam ? `https://www.sherwin-williams.com/en-us/color/color-family/${slug(fam)}-paint-colors/sw${c.colorNumber}-${slug(c.name)}` : null,
      ...derive(hex),
    };
  });
  finish("Sherwin-Williams", "sherwin-williams", colors, url);
}

async function behr() {
  const url = "https://www.behr.com/mainService/services/colornx/all.js";
  const txt = await get(url);
  const arr = JSON.parse(txt.match(/var colorData = (\[[\s\S]*?\]);/)[1]);
  const H = arr[0], ix = (k) => H.indexOf(k);
  const seen = new Set();
  const colors = [];
  for (const r of arr.slice(1)) {
    const hex = String(r[ix("rgb")] || "").toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(hex) || r[ix("islegacycolor")] === "true") continue;
    const name = title(r[ix("name")]), code = r[ix("id")];
    if (seen.has(name + hex)) continue; seen.add(name + hex);
    // Behr publishes lightness (L*), not LRV. LRV follows from L* by the standard formula.
    const L = parseFloat(r[ix("luminosity")]);
    const lrv = Number.isFinite(L) ? +(100 * (L > 8 ? ((L + 16) / 116) ** 3 : L / 903.3)).toFixed(1) : null;
    colors.push({
      name, code, slug: slug(name), hex, rgb: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)),
      lrv, lrvSource: lrv == null ? null : "calculated from Behr's published lightness",
      brandFamily: null, collections: [], interior: true, exterior: true,
      strip: [r[ix("light")], code, r[ix("dark")]].filter((x, i, a) => x && a.indexOf(x) === i), stripId: null,
      coordinating: [], similar: [],
      url: `https://www.behr.com/consumer/ColorDetailView/${encodeURIComponent(code)}`,
      shop: `https://www.homedepot.com/s/${encodeURIComponent(`Behr ${name} paint`)}`,
      ...derive(hex),
    });
  }
  finish("Behr", "behr", colors, url);
}

async function bm() {
  const limit = +(process.argv.find((a) => a.startsWith("--limit="))?.split("=")[1] || 0);
  const smPath = path.join(CACHE, "bm-sitemap.xml");
  if (!fs.existsSync(smPath)) fs.writeFileSync(smPath, await get("https://www.benjaminmoore.com/sitemaps/colors.xml"));
  const urls = [...new Set([...fs.readFileSync(smPath, "utf8").matchAll(/<loc>(https:\/\/www\.benjaminmoore\.com\/en-us\/paint-colors\/color\/[^<]+)<\/loc>/g)].map((m) => m[1]))];
  const jl = path.join(CACHE, "bm.jsonl");
  const done = new Map();
  if (fs.existsSync(jl)) for (const l of fs.readFileSync(jl, "utf8").split("\n")) if (l) { try { const o = JSON.parse(l); done.set(o.src, o); } catch {} }
  const todo = urls.filter((u) => !done.has(u)).slice(0, limit || undefined);
  console.log(`Benjamin Moore: ${urls.length} color pages, ${done.size} cached, fetching ${todo.length}`);
  let i = 0, fail = 0;
  const worker = async () => {
    while (i < todo.length) {
      const u = todo[i++];
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const h = await get(u);
          const nd = h.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
          const s = nd ? nd[1] : h;
          const k = s.indexOf('"color_data":{"props":');
          let rec = null;
          if (k >= 0) {
            // walk the braces to cut out the color_data object
            let j = s.indexOf("{", k + 13), d = 0, e = j, inStr = false;
            for (; e < s.length; e++) { const ch = s[e]; if (inStr) { if (ch === "\\") e++; else if (ch === '"') inStr = false; } else if (ch === '"') inStr = true; else if (ch === "{") d++; else if (ch === "}") { d--; if (!d) break; } }
            const o = JSON.parse(s.slice(j, e + 1)).props;
            const c = o.color || {};
            rec = { src: u, name: c.name, number: c.number, hex: c.hex, r: c.r, g: c.g, b: c.b, lrv: c.lrv, family: c.family, description: c.plain_description || c.description || null, best: !!c.is_best_selling, exterior: c.exterior_availability, aliases: c.aliases || null, collections: o.collections || [], wet: c.wetsample_sku || null, dry: c.drysample_sku || null, estore: !!c.estore_available, url: c.url || u };
          }
          fs.appendFileSync(jl, JSON.stringify(rec || { src: u, missing: true }) + "\n");
          break;
        } catch (e) {
          if (attempt === 2) { fail++; console.log("fail", u, String(e.message).slice(0, 60)); }
          else await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
        }
      }
      if (i % 200 === 0) console.log(`  ${i}/${todo.length}`);
      await new Promise((r) => setTimeout(r, 250));
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  console.log(`fetched ${todo.length - fail}, failed ${fail}`);
  // normalize everything cached so far
  const recs = fs.readFileSync(jl, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => !r.missing && r.hex && r.name);
  const uniq = new Map(); for (const r of recs) uniq.set(r.number, r);
  const colors = [...uniq.values()].map((c) => {
    const hex = "#" + String(c.hex).toLowerCase().replace("#", "");
    return {
      name: c.name, code: c.number, slug: slug(c.name), hex, rgb: [c.r, c.g, c.b],
      lrv: !(+c.lrv > 0) ? null : +(+c.lrv).toFixed(1), lrvSource: !(+c.lrv > 0) ? null : "published",
      brandFamily: c.family || null, collections: c.collections, interior: true, exterior: c.exterior === "available",
      strip: [], stripId: null, coordinating: [], similar: [], aliases: c.aliases, bestSelling: c.best, description: c.description,
      url: `https://www.benjaminmoore.com/en-us/paint-colors/color/${slug(c.number)}/${slug(c.name)}`,
      ...derive(hex),
    };
  });
  finish("Benjamin Moore", "benjamin-moore", colors, "https://www.benjaminmoore.com/sitemaps/colors.xml");
}

// Farrow & Ball does not publish hex, RGB or LRV. Samplize, which makes its samples from the real
// paint, publishes a color for each one it sells: that is used first (owner, 2026-12-08). Colors
// Samplize does not carry fall back to third-party references (data/paint/cache/farrow-ball-raw.json).
// Samplize gives no LRV, so the LRV is calculated from its color. All of it is marked approximate.
async function fb() {
  const raw = JSON.parse(fs.readFileSync(path.join(CACHE, "farrow-ball-raw.json"), "utf8"));
  const bad = new Set((raw.conflicts || []).filter((x) => x.type === "hex").map((x) => x.number));
  // Which reference to trust when they disagree: with three, the one nearest the other two; with
  // two, the one whose brightness agrees with the recorded LRV. The LRV then comes from that same
  // reference where it gives one, so the color and its LRV never contradict each other.
  const dE = (a, b) => deltaE2000(hexToLab(a), hexToLab(b));
  const choose = (c) => {
    const e = Object.entries(c.allHex || { [c.hexSource]: c.hex }).filter(([, h]) => /^#[0-9a-f]{6}$/i.test(h || ""));
    if (!e.length) return null;
    const [src, hex] = e.length >= 3 ? e.map(([s, h]) => [s, h, e.reduce((t, [, o]) => t + dE(h, o), 0)]).sort((p, q) => p[2] - q[2])[0]
      : e.length === 2 && c.lrv != null ? e.map(([s, h]) => [s, h, Math.abs(computeLrv(h) - c.lrv)]).sort((p, q) => p[2] - q[2])[0] : e[0];
    const own = (c.allLrv || {})[src];
    const lrv = own != null ? +own : c.lrv != null && Math.abs(c.lrv - computeLrv(hex)) <= 3 ? +c.lrv : computeLrv(hex);
    const lrvSource = own != null ? "third-party reference (" + src + ")" : lrv === +c.lrv ? "third-party reference (" + c.lrvSource + ")" : "calculated from the reference color";
    return { src, hex: hex.toLowerCase(), lrv: +lrv.toFixed(1), lrvSource };
  };
  const szFile = path.join(CACHE, "farrow-ball-samplize.json");
  const sz = fs.existsSync(szFile) ? JSON.parse(fs.readFileSync(szFile, "utf8")).hex : {};
  const fromSamplize = (c, p) => { const h = sz[c.number]; return /^#[0-9a-f]{6}$/.test(h || "") ? { src: "samplize.com", hex: h, lrv: computeLrv(h), lrvSource: "calculated from Samplize's color", primary: true } : p; };
  const colors = raw.colors.map((c) => ({ c, p: fromSamplize(c, choose(c)) })).filter((x) => x.p).map(({ c, p }) => {
    const hex = p.hex;
    return {
      name: c.name, code: c.number, slug: slug(c.name), hex, rgb: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)),
      lrv: p.lrv, lrvSource: p.lrvSource,
      hexSource: p.src, approximate: true, sourcesDisagree: !p.primary && bad.has(c.number),
      brandFamily: null, collections: [], interior: true, exterior: true, strip: [], stripId: null, coordinating: [], similar: [],
      url: "https://www.farrow-ball.com/paint-colours/" + slug(c.name),
      ...derive(hex),
    };
  });
  finish("Farrow & Ball", "farrow-ball", colors, "samplize.com first, then third-party references; see data/paint/cache/");
}

const job = { sw, behr, bm, fb }[process.argv[2]];
if (!job) { console.log("usage: node scripts/paint/ingest.mjs sw|behr|bm [--limit=N]"); process.exit(1); }
job().catch((e) => { console.error(e); process.exit(1); });
