// Selection lab: runs the full tap -> wall pipeline on a photo and writes a sheet of
// original | planes | color match | final selection | painted, for judging quality by eye.
//   node scripts/lab.mjs <photo> <outPrefix> <paint hex> <x,y> [--model=tiny|small] [--nodepth]
import sharp from "sharp";
import * as ort from "onnxruntime-node";
import { createSegmenter } from "../engine/segment.mjs";
import { depthSize, estimateDepth } from "../engine/depth.mjs";
import { selectWall, missedSpots, accepts } from "../engine/select.mjs";
import { recolorImage, estimateBase } from "../engine/recolor.mjs";
import { linearToHex } from "../engine/color.mjs";

const [photo, prefix, paint, tapArg, ...rest] = process.argv.slice(2);
const flag = (n, d) => rest.find((a) => a.startsWith(`--${n}`))?.split("=")[1] ?? d;
const model = flag("model", "small"), [tx, ty] = tapArg.split(",").map(Number), tap = { x: tx, y: ty };
const DIR = `models/sam2.1-hiera-${model}/`;

const { data, info } = await sharp(photo).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).removeAlpha().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info, rgba = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
const resized = (w, h) => sharp(data, { raw: info }).resize(w, h, { fit: "fill" }).raw().toBuffer();

const T = {}; let t = Date.now(); const lap = (k) => { T[k] = Date.now() - t; t = Date.now(); };
const seg = await createSegmenter(ort, await ort.InferenceSession.create(DIR + "vision_encoder.onnx"), await ort.InferenceSession.create(DIR + "prompt_encoder_mask_decoder.onnx"));
const depthSession = rest.includes("--nodepth") ? null : await ort.InferenceSession.create("models/depth-anything-v2-small/model.onnx");
lap("load");
await seg.setImage(await resized(1024, 1024)); lap("analyse");
let depth = null;
if (depthSession) { const ds = depthSize(width, height); depth = await estimateDepth(ort, depthSession, await resized(ds.width, ds.height), ds.width, ds.height); lap("depth"); }
const masks = await seg.select([tap]); lap("tap");
const debug = {};
let cov = selectWall({ rgba, width, height, sam: masks[0], depth, tap, debug }); lap("select");
const pts = [tap]; let cur = masks[0];
for (const sp of missedSpots({ like: debug.like, cov, width, height })) {
  const m = (await seg.select([...pts, { x: sp.x, y: sp.y }]))[0];
  const ok = accepts(cur, m, debug.like, width, height);
  console.log("  spot", sp.x.toFixed(2), sp.y.toFixed(2), "area", sp.area, ok ? "added" : "rejected");
  if (ok) { pts.push({ x: sp.x, y: sp.y }); cur = m; }
}
if (pts.length > 1) cov = selectWall({ rgba, width, height, sam: cur, depth, tap, debug });
lap("extend");
const base = estimateBase(rgba, cov);
const out = recolorImage(rgba, cov, { target: paint, base }); lap("paint");
console.log(`${photo}: ${model}, ${Object.entries(T).map(([k, v]) => `${k} ${v}ms`).join(", ")}; planes ${debug.planes ?? "-"}; SAM conf ${masks[0].score.toFixed(2)}; wall ${base ? linearToHex(base) : "none"}`);

const gray = (arr, w, h, f) => { const b = Buffer.alloc(w * h); for (let i = 0; i < w * h; i++) b[i] = f(arr[i]); return sharp(b, { raw: { width: w, height: h, channels: 1 } }); };
const H = 700, panels = [sharp(data, { raw: info })];
if (debug.label) {
  const pal = [[255, 255, 255], [230, 80, 60], [60, 140, 230], [70, 190, 90], [220, 180, 40]], b = Buffer.alloc(debug.dw * debug.dh * 3);
  for (let i = 0; i < debug.dw * debug.dh; i++) { const c = debug.label[i] < 0 ? [0, 0, 0] : pal[debug.label[i]]; b[i * 3] = c[0]; b[i * 3 + 1] = c[1]; b[i * 3 + 2] = c[2]; }
  panels.push(sharp(b, { raw: { width: debug.dw, height: debug.dh, channels: 3 } }));
}
panels.push(gray(debug.like, width, height, (v) => Math.round(v * 255)), gray(cov, width, height, (v) => v), sharp(Buffer.from(out.buffer), { raw: info }));
const parts = []; let x = 0;
for (const p of panels) { const b = await p.resize({ height: H }).png().toBuffer(), m = await sharp(b).metadata(); parts.push({ input: b, left: x, top: 0 }); x += m.width + 4; }
await sharp({ create: { width: x, height: H, channels: 3, background: "#fff" } }).composite(parts).jpeg({ quality: 84 }).toFile(prefix + "-lab.jpg");
await sharp(Buffer.from(out.buffer), { raw: info }).jpeg({ quality: 92 }).toFile(prefix + "-painted.jpg");
await sharp(Buffer.from(cov.buffer), { raw: { width, height, channels: 1 } }).png().toFile(prefix + "-mask.png");
