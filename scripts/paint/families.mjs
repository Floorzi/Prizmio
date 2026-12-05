#!/usr/bin/env node
// Applies each manufacturer's own color family to the brand files (run after ingest).
//   node scripts/paint/families.mjs
// brandFamilies = every family the manufacturer lists the color under (as published)
// brandFamily   = the one shown on the profile
// family        = our calculated family, kept for page logic and for cross-brand family pages
import fs from "node:fs";
import path from "node:path";
import { oklch } from "./oklch.mjs";
const DIR = path.join(process.cwd(), "data", "paint"), CACHE = path.join(DIR, "cache");
const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null);
const SAME = { Grey: "Neutral", Gray: "Neutral", "White & Pastel": "White" };
// when a manufacturer lists several families, show the one closest to what the color measures as
const primary = (list, calc) => list.find((f) => (SAME[f] || f) === calc) || list[0];
// The family shown on the profile.
// The manufacturer's family is used whenever the color can fairly be read that way. It is
// replaced by the measured family only when it plainly reads wrong: a navy filed under
// Neutral, a black filed under Neutral or Blue, a tan filed under Orange.
const CATCHALL = new Set(["Neutral", "White"]);
const inBand = (h, lo, hi) => (lo <= hi ? h >= lo && h < hi : h >= lo || h < hi);
function plausible(f, c, h) {
  const L = c.lab.L, ch = c.chroma;
  switch (f) {
    case "Black": return L < 36 && ch < 10 ? "Black" : null;
    case "White": case "Neutral": return CATCHALL.has(c.family) ? f : null;
    case "Green": return ch >= 3.5 && inBand(h, 100, 205) ? "Green" : null;
    case "Blue": return ch >= 3.5 && inBand(h, 185, 295) ? "Blue" : null;
    case "Purple": return ch >= 3.5 && inBand(h, 275, 345) ? "Purple" : null;
    case "Pink": case "Red": return ch >= 8 && inBand(h, 325, 58) ? (f === "Pink" || L >= 62 ? "Pink" : "Red") : null;
    case "Brown": return ch >= 6 && L < 72 && inBand(h, 15, 100) ? "Brown" : null;
    case "Orange": return ch >= 20 && inBand(h, 30, 88) ? "Orange" : null;
    case "Yellow": return ch >= 20 && inBand(h, 70, 123) ? "Yellow" : null;
    default: return null;
  }
}
function shown(c) {
  const calc = c.family, list = (c.brandFamilies || []).map((f) => SAME[f] || f);
  if (!list.length) return { family: calc, overridden: false };
  if (list.includes(calc)) return { family: calc, overridden: false };
  const h = oklch(c.hex).h;
  const order = [...list].sort((a, b) => (b === "Black") - (a === "Black"));
  for (const f of order) { const ok = plausible(f, c, h); if (ok) return { family: ok, overridden: false }; }
  return { family: calc, overridden: true };
}
const stamp = (j) => { let n = 0; for (const c of j.colors) { const s = shown(c); c.familyShown = s.family; c.familyOverridden = s.overridden; if (s.overridden) n++; } return n; };

function apply(key, lookup) {
  const file = path.join(DIR, `${key}.json`), j = read(file);
  if (!j) return;
  let n = 0;
  for (const c of j.colors) {
    const hit = lookup(c);
    const list = hit ? [].concat(hit.family).filter(Boolean) : [];
    if (list.length) { c.brandFamilies = list; c.brandFamily = primary(list, c.family); c.familySource = hit.source || null; n++; }
    else { c.brandFamilies = []; c.brandFamily = null; c.familySource = null; }
  }
  const o = stamp(j);
  fs.writeFileSync(file, JSON.stringify(j));
  console.log(`${j.brand}: manufacturer family on ${n} of ${j.colors.length}; shown by measurement instead on ${o}`);
}

const sw = read(path.join(CACHE, "sw-families.json"));
if (sw) apply("sherwin-williams", (c) => sw[c.code]);
let fb = read(path.join(CACHE, "fb-families.json"));
if (fb && !fb["Hague Blue"]) fb = Object.values(fb).find((v) => v && typeof v === "object" && v["Hague Blue"]) || fb;
if (fb) { const byNo = new Map(Object.values(fb).map((v) => [v.number, v])); apply("farrow-ball", (c) => fb[c.name] || byNo.get(c.code)); }
// Benjamin Moore publishes one family per color on the color page (already in brandFamily from ingest)
{ const file = path.join(DIR, "benjamin-moore.json"), j = read(file);
  if (j) { let n = 0; for (const c of j.colors) { c.brandFamilies = c.brandFamily ? [c.brandFamily] : []; c.familySource = c.brandFamily ? c.url : null; if (c.brandFamily) n++; } const o = stamp(j); console.log(`  (Benjamin Moore shown by measurement instead on ${o})`); fs.writeFileSync(file, JSON.stringify(j)); console.log(`Benjamin Moore: manufacturer family on ${n} of ${j.colors.length}`); } }
const behr = read(path.join(CACHE, "behr-families.json"));
apply("behr", (c) => (behr ? behr[c.code] : null));
