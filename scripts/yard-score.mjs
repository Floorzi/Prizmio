// Score wall painting against full outlines: each tap either passes (no visible mistake) or fails.
//   node scripts/yard-score.mjs <set.json> [TAG]        env: PATCH=25 (px), BAND=2 (px)
// set.json: [{ id, photo, outline (png: 255 wall, 0 not wall, 128 don't care), taps: [{ tap: [x, y] }] }]
// A generation fails if a connected patch of wrongly painted or missed pixels is larger than PATCH,
// ignoring a band of BAND pixels along the true edge (docs/wall-training-plan.md, step 2).
// Writes tmp/yard/score/<TAG>.json and pictures of first taps and changed failures: red = painted by mistake, blue = missed.
import fs from "node:fs";
import sharp from "sharp";
import { warmPhoto, tapSelect3 } from "../engine/select.mjs";
import { roomReader } from "./room-reader.mjs";
const set = JSON.parse(fs.readFileSync(process.argv[2], "utf8")), TAG = process.argv[3] || "run";
const PATCH = +(process.env.PATCH || 25), BAND = +(process.env.BAND || 2);
fs.mkdirSync("tmp/yard/score", { recursive: true });
const readRoom = roomReader(process.env.MODEL);
// pixels within r of a change in the truth
function edgeBand(t, W, H, r) {
  const b = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = t[y * W + x];
    if ((x + 1 < W && t[y * W + x + 1] !== v) || (y + 1 < H && t[(y + 1) * W + x] !== v)) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) b[Y * W + X] = 1; }
    }
  }
  return b;
}
// the largest connected patch of each kind of mistake (1 = painted by mistake, 2 = missed)
function patches(err, W, H) {
  const seen = new Uint8Array(W * H), stack = new Int32Array(W * H), out = { 1: [], 2: [] };
  for (let i = 0; i < W * H; i++) {
    if (!err[i] || seen[i]) continue;
    const k = err[i]; let n = 0, top = 0, sx = 0, sy = 0; stack[top++] = i; seen[i] = 1;
    while (top) {
      const j = stack[--top], x = j % W, y = (j - x) / W; n++; sx += x; sy += y;
      if (x > 0 && err[j - 1] === k && !seen[j - 1]) { seen[j - 1] = 1; stack[top++] = j - 1; }
      if (x + 1 < W && err[j + 1] === k && !seen[j + 1]) { seen[j + 1] = 1; stack[top++] = j + 1; }
      if (y > 0 && err[j - W] === k && !seen[j - W]) { seen[j - W] = 1; stack[top++] = j - W; }
      if (y + 1 < H && err[j + W] === k && !seen[j + W]) { seen[j + W] = 1; stack[top++] = j + W; }
    }
    out[k].push({ n, x: Math.round(sx / n), y: Math.round(sy / n) });
  }
  for (const k of [1, 2]) out[k].sort((a, b) => b.n - a.n);
  return out;
}

const strict = { pass: 0, patch: 25, band: 2 };
const results = []; let pass = 0, total = 0, lastPhoto = null, room, rgba, W, H; const tRoom = [], tTap = [];
for (const wall of set) {
  if (wall.photo !== lastPhoto) {
    const { data, info } = await sharp(wall.photo).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).removeAlpha().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    W = info.width; H = info.height; rgba = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
    const t0 = Date.now();
    const read = await readRoom(data, info);
    room = read.room;
    if (read.inferred) tRoom.push(Date.now() - t0);
    warmPhoto(rgba, W, H);
    lastPhoto = wall.photo;
  }
  const tm = await sharp(wall.outline).raw().toBuffer({ resolveWithObject: true });
  if (tm.info.width !== W || tm.info.height !== H) throw new Error(`${wall.id}: outline is ${tm.info.width}x${tm.info.height}, photo is ${W}x${H}`);
  const ch = tm.info.channels, truth = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) truth[i] = tm.data[i * ch];
  const band = edgeBand(truth, W, H, BAND);
  const tight = BAND === strict.band ? band : edgeBand(truth, W, H, strict.band);
  let first;
  for (const [k, tp] of wall.taps.entries()) {
    if (process.env.FIRST && k) continue;
    const t0 = performance.now();
    const { coverage } = tapSelect3({ room, rgba, width: W, height: H, taps: [{ x: tp.tap[0], y: tp.tap[1] }] });
    tTap.push(performance.now() - t0);
    first ??= coverage;
    let changed = 0, intersection = 0, union = 0, boundaryErrors = 0, boundaryPixels = 0;
    const strictErr = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const paint = coverage[i] >= 128;
      if (paint !== (first[i] >= 128)) changed++;
      if (truth[i] === 128) continue;
      const wallPixel = truth[i] === 255;
      if (paint && wallPixel) intersection++;
      if (paint || wallPixel) union++;
      if (tight[i]) {
        boundaryPixels++;
        if (paint !== wallPixel) boundaryErrors++;
      } else if (paint !== wallPixel) strictErr[i] = paint ? 1 : 2;
    }
    const tightPatches = patches(strictErr, W, H);
    const strictOk = ![1, 2].some(type => tightPatches[type][0]?.n > strict.patch);
    if (strictOk) strict.pass++;
    const err = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) { if (band[i] || truth[i] === 128) continue; const p = coverage[i] >= 128; if (p && truth[i] === 0) err[i] = 1; else if (!p && truth[i] === 255) err[i] = 2; }
    const P = tight === band ? tightPatches : patches(err, W, H), spill = P[1].filter((p) => p.n > PATCH), miss = P[2].filter((p) => p.n > PATCH), ok = !spill.length && !miss.length;
    total++; if (ok) pass++;
    results.push({ id: wall.id, k, tap: tp.tap, where: tp.where, ok, strictOk, changed, intersection, union, boundaryErrors, boundaryPixels, spill: spill.slice(0, 5), miss: miss.slice(0, 5), spillPx: spill.reduce((s, p) => s + p.n, 0), missPx: miss.reduce((s, p) => s + p.n, 0) });
    if (!process.env.QUIET && (k === 0 || (!ok && changed))) {
      const o = Buffer.alloc(W * H * 3);
      for (let i = 0; i < W * H; i++) { let r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2]; if (coverage[i] >= 128) { r = r * 0.6 + 40; g = g * 0.6 + 90; b = b * 0.6 + 40; } if (err[i] === 1) { r = 255; g = 0; b = 0; } else if (err[i] === 2) { r = 0; g = 80; b = 255; } o[i * 3] = r; o[i * 3 + 1] = g; o[i * 3 + 2] = b; }
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><path d="M${tp.tap[0] * W - 20} ${tp.tap[1] * H}h40M${tp.tap[0] * W} ${tp.tap[1] * H - 20}v40" stroke="#ff0" stroke-width="4"/></svg>`;
      await sharp(o, { raw: { width: W, height: H, channels: 3 } }).composite([{ input: Buffer.from(svg) }]).png().toBuffer().then((b) => sharp(b).resize({ width: 1000 }).jpeg({ quality: 78 }).toFile(`tmp/yard/score/${TAG}-${wall.id}-${k}.jpg`));
    }
    console.log(`${ok ? "clean" : "FAIL "} ${wall.id} tap ${k} (${tp.where || ""})  painted by mistake ${spill.length} patches ${results.at(-1).spillPx} px, missed ${miss.length} patches ${results.at(-1).missPx} px`);
  }
}
const avg = (a) => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
const cleanWalls = set.filter(w => results.some(r => r.id === w.id) && results.every(r => r.id !== w.id || r.ok)).length;
const percentile = (values, p) => values.toSorted((a,b) => a-b)[Math.ceil(p * values.length)-1] ?? null;
const timings = (values) => ({ n: values.length, median: percentile(values, .5), p95: percentile(values, .95) });
const sum = key => results.reduce((s, r) => s + r[key], 0);
const affectedWalls = (predicate) => new Set(results.filter(predicate).map(r => r.id)).size;
const summary = { cleanWalls, inconsistentWalls: affectedWalls(r => r.changed > 0),
  majorErrorWalls: affectedWalls(r => r.spillPx + r.missPx > 20000), walls: set.length, strict, spill: sum("spillPx"), miss: sum("missPx"),
  iou: sum("intersection") / sum("union"), boundaryError: sum("boundaryErrors") / sum("boundaryPixels"),
  room: timings(tRoom), tap: timings(tTap) };
console.log(JSON.stringify(summary));
fs.writeFileSync(`tmp/yard/score/${TAG}.json`, JSON.stringify({ tag: TAG, summary, patch: PATCH, band: BAND, pass, total, roomMs: avg(tRoom), tapMs: avg(tTap), results }, null, 1));
console.log(`\n${TAG}: ${pass} of ${total} generations clean   (room ${tRoom.length ? avg(tRoom) + " ms" : "not measured"}, tap ${avg(tTap)} ms)`);
process.stdout.write("", () => process.exit(0));
