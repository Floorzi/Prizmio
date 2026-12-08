// Score wall selection on the marked photo set.
//   node scripts/wall-suite.mjs [only=c013,c020]      env: EX="window. door. picture frame. shelf" (| separates look-ups)
//                                                 WALLRUN=1 (also look up "wall" for the wall-wins rule)  TAG=name
// labels: test-photos/suite/labels.json  { photo: { file, taps: [{ tap:[x,y], paint:[[x,y]..], keep:[[x,y,"what"]..], other:[[x,y]..] }] } }
//   paint = must be painted, keep = must never be painted (windows, art, furniture, ceiling, trim)
//   other = a different wall (reported apart: whether it should join is the corner question)
// Writes tmp/suite/<TAG>.json (per point results + timings) and tmp/suite/<TAG>-<photo>-<k>.jpg (painted + marks).
import fs from "node:fs";
import sharp from "sharp"; import * as ort from "onnxruntime-node";
import { createSegmenter } from "../engine/segment.mjs";
import { tapSelect, tapSelect3 } from "../engine/select.mjs";
import { createEsam3, SIZE, wordsFromBuffer } from "../engine/esam3.mjs";
import { analyseRoom, EXCLUDE } from "../engine/walls.mjs";
import { recolorImage, estimateBase } from "../engine/recolor.mjs";
import zlib from "node:zlib"; import { createClipTokenizer } from "../engine/clip-tokenize.mjs";

const TAG = process.env.TAG || "run", EX = (process.env.EX ?? EXCLUDE.join("|")).split("|").filter(Boolean), WALLRUN = process.env.WALLRUN === "1", NOROOM = process.env.NOROOM === "1", S3ONLY = process.env.S3ONLY === "1";
const only = process.argv[2]?.split(","), labels = JSON.parse(fs.readFileSync("test-photos/suite/labels.json", "utf8"));
fs.mkdirSync("tmp/suite", { recursive: true });
const D2 = "models/sam2.1-hiera-small/", D3 = "models/esam3/efficientsam3_ev_m_";
const seg = S3ONLY ? null : await createSegmenter(ort, await ort.InferenceSession.create(D2 + "vision_encoder.onnx"), await ort.InferenceSession.create(D2 + "prompt_encoder_mask_decoder.onnx"));
const words = wordsFromBuffer(ort, fs.readFileSync("models/esam3/words.bin"));
const needText = [...EX, "wall"].some((n) => !words.has(n)) && fs.existsSync(D3 + "text_encoder.onnx");
const s3 = await createEsam3(ort, { encoder: await ort.InferenceSession.create(D3 + "image_encoder.onnx"), decoder: await ort.InferenceSession.create(D3 + "decoder.onnx"), words,
  ...(needText ? { textEncoder: await ort.InferenceSession.create(D3 + "text_encoder.onnx"), merges: zlib.gunzipSync(fs.readFileSync("models/clip/bpe_simple_vocab_16e6.txt.gz")).toString() } : {}) });

// SAM 3's room look-ups depend only on the photo and the names: kept on disk so tap changes rerun fast
const CACHE = "tmp/suite/cache/" + EX.join("|").replace(/[^a-z]+/g, "_") + (process.env.CACHEV || ""); fs.mkdirSync(CACHE, { recursive: true });
const q8 = (a) => Int8Array.from(a, (v) => Math.max(-127, Math.min(127, Math.round(v * 8))));
function saveRoom(name, r) { fs.writeFileSync(`${CACHE}/${name}.json`, JSON.stringify({ width: r.width, height: r.height, walls: r.walls.map((w) => ({ score: w.score, box: w.box, l: Buffer.from(q8(w.logits).buffer).toString("base64") })), exclude: r.exclude ? Buffer.from(q8(r.exclude).buffer).toString("base64") : null, surfaces: r.surfaces ? Buffer.from(q8(r.surfaces).buffer).toString("base64") : null })); }
function loadRoom(name) {
  const f = `${CACHE}/${name}.json`; if (process.env.FRESH || !fs.existsSync(f)) return null;
  const j = JSON.parse(fs.readFileSync(f, "utf8")), dq = (b) => { const B = Buffer.from(b, "base64"); return Float32Array.from(new Int8Array(B.buffer, B.byteOffset, B.length), (v) => v / 8); };
  return { width: j.width, height: j.height, walls: j.walls.map((w) => ({ score: w.score, box: w.box, logits: dq(w.l), width: j.width, height: j.height })), exclude: j.exclude ? dq(j.exclude) : null, surfaces: j.surfaces ? dq(j.surfaces) : null };
}
const at = (cov, W, H, [x, y]) => { // painted share in a 5 x 5 patch
  const cx = Math.round(x * (W - 1)), cy = Math.round(y * (H - 1)); let s = 0, n = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; s += cov[Y * W + X]; n++; }
  return s / n / 255;
};
const out = { tag: TAG, ex: EX, wallrun: WALLRUN, photos: {} }, tot = { paint: 0, paintOk: 0, keep: 0, keepOk: 0, other: 0, otherPainted: 0 }, times = [];
for (const [name, L] of Object.entries(labels)) {
  if (only && !only.includes(name)) continue;
  const { data, info } = await sharp(L.file).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).removeAlpha().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info, rgba = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
  const T = {}; let t = Date.now(); const lap = (k) => { T[k] = Date.now() - t; t = Date.now(); };
  if (seg) { await seg.setImage(await sharp(data, { raw: info }).resize(1024, 1024, { fit: "fill" }).raw().toBuffer()); lap("sam2"); }
  let room = null;
  if (!NOROOM) {
    if (S3ONLY && (room = loadRoom(name))) { T.room = 0; } else {
    await s3.setImage(await sharp(data, { raw: info }).removeAlpha().resize(SIZE, SIZE, { fit: "fill" }).raw().toBuffer()); lap("sam3");
    room = await analyseRoom({ find: (n, o) => (n === "wall" && !WALLRUN && !S3ONLY ? [] : s3.find(n, o)) }, { exclude: EX }); lap("room");
    if (S3ONLY) saveRoom(name, room);
  } }
  if (room) room.rgb = await sharp(data, { raw: info }).removeAlpha().resize(room.width, room.height, { fit: "fill" }).raw().toBuffer();
  const res = [];
  for (const [k, tp] of L.taps.entries()) {
    const t0 = Date.now();
    const { coverage } = S3ONLY ? tapSelect3({ room, rgba, width: W, height: H, taps: [{ x: tp.tap[0], y: tp.tap[1] }, ...(tp.extra || []).map(([x, y]) => ({ x, y, add: true }))] }) : await tapSelect({ seg, rgba, width: W, height: H, taps: [{ x: tp.tap[0], y: tp.tap[1] }], room });
    const ms = Date.now() - t0;
    const raw = S3ONLY ? tapSelect3({ room, rgba, width: W, height: H, taps: [{ x: tp.tap[0], y: tp.tap[1] }], preview: true }).coverage : null;
    const r = { ms, raw: raw && { paint: tp.paint.map((p) => +at(raw, W, H, p).toFixed(2)), keep: (tp.keep || []).map((p) => +at(raw, W, H, p).toFixed(2)) }, paint: tp.paint.map((p) => +at(coverage, W, H, p).toFixed(2)), keep: (tp.keep || []).map((p) => +at(coverage, W, H, p).toFixed(2)), other: (tp.other || []).map((p) => +at(coverage, W, H, p).toFixed(2)) };
    tot.paint += r.paint.length; tot.paintOk += r.paint.filter((v) => v >= 0.5).length;
    tot.keep += r.keep.length; tot.keepOk += r.keep.filter((v) => v < 0.5).length;
    tot.other += r.other.length; tot.otherPainted += r.other.filter((v) => v >= 0.5).length;
    res.push(r);
    // picture: painted, with marks (green = should paint, red = never paint, blue = other wall; filled = wrong)
    const img = recolorImage(rgba, coverage, { target: "#3f6f8f", base: estimateBase(rgba, coverage) });
    const mk = (pts, col, bad) => pts.map((p, j) => `<circle cx="${p[0] * W}" cy="${p[1] * H}" r="${W / 90}" fill="${bad(j) ? col : "none"}" stroke="${col}" stroke-width="${W / 300}"/>`).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${mk(tp.paint, "#0f0", (j) => r.paint[j] < 0.5)}${mk(tp.keep || [], "#f00", (j) => r.keep[j] >= 0.5)}${mk(tp.other || [], "#08f", (j) => r.other[j] >= 0.5)}<path d="M${tp.tap[0] * W - W / 60} ${tp.tap[1] * H}h${W / 30}M${tp.tap[0] * W} ${tp.tap[1] * H - W / 60}v${W / 30}" stroke="#ff0" stroke-width="${W / 200}"/></svg>`;
    await sharp(Buffer.from(img.buffer), { raw: { width: W, height: H, channels: 4 } }).composite([{ input: Buffer.from(svg) }]).png().toBuffer().then((b) => sharp(b).resize({ width: 700 }).jpeg({ quality: 72 }).toFile(`tmp/suite/${TAG}-${name}-${k}.jpg`)); if (0) sharp().jpeg({ quality: 72 }).toFile(`tmp/suite/${TAG}-${name}-${k}.jpg`);
  }
  out.photos[name] = { T, res }; times.push(T.room || 0);
  const miss = res.reduce((s, r) => s + r.paint.filter((v) => v < 0.5).length, 0), leak = res.reduce((s, r) => s + r.keep.filter((v) => v >= 0.5).length, 0);
  console.log(`${name.padEnd(6)} missed ${miss}  painted-over ${leak}  room ${T.room ?? "-"} ms  tap ${res.map((r) => r.ms).join("/")} ms`);
}
out.tot = tot;
fs.writeFileSync(`tmp/suite/${TAG}.json`, JSON.stringify(out, null, 1));
console.log(`\n${TAG}: wall painted ${tot.paintOk}/${tot.paint}  never-paint kept ${tot.keepOk}/${tot.keep}  other walls joined ${tot.otherPainted}/${tot.other}  room avg ${Math.round(times.reduce((a, b) => a + b, 0) / Math.max(1, times.length))} ms`);
process.stdout.write("", () => process.kill(process.pid, "SIGKILL"));
