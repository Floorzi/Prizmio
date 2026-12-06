// Selection lab: runs the full tap -> wall pipeline on a photo and writes a sheet of
// original (tap marked) | color match | final selection | painted, for judging quality by eye.
//   node scripts/lab.mjs <photo> <outPrefix> <paint hex> <x,y> [--add=x,y ...] [--model=tiny|small]
import sharp from "sharp";
import * as ort from "onnxruntime-node";
import { createSegmenter } from "../engine/segment.mjs";
import { tapSelect } from "../engine/select.mjs";
import { recolorImage, estimateBase } from "../engine/recolor.mjs";
import { linearToHex } from "../engine/color.mjs";

const [photo, prefix, paint, tapArg, ...rest] = process.argv.slice(2);
const flag = (n, d) => rest.find((a) => a.startsWith(`--${n}=`))?.split("=")[1] ?? d;
const pt = (s) => { const [x, y] = s.split(",").map(Number); return { x, y }; };
const model = flag("model", "small"), tap = pt(tapArg), extra = [...rest.filter((a) => a.startsWith("--add=")).map((a) => pt(a.slice(6))), ...rest.filter((a) => a.startsWith("--remove=")).map((a) => ({ ...pt(a.slice(9)), add: false }))];
const DIR = `models/sam2.1-hiera-${model}/`;

const { data, info } = await sharp(photo).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).removeAlpha().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info, rgba = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);

const T = {}; let t = Date.now(); const lap = (k) => { T[k] = Date.now() - t; t = Date.now(); };
const seg = await createSegmenter(ort, await ort.InferenceSession.create(DIR + "vision_encoder.onnx"), await ort.InferenceSession.create(DIR + "prompt_encoder_mask_decoder.onnx"));
lap("load");
await seg.setImage(await sharp(data, { raw: info }).resize(1024, 1024, { fit: "fill" }).raw().toBuffer()); lap("analyse");
const debug = {};
const { coverage: cov, sam } = await tapSelect({ seg, rgba, width, height, taps: [tap, ...extra], debug, onPreview: () => lap("preview") }); lap("select"); console.log(JSON.stringify({ ...debug.times, active: +debug.active.toFixed(3) }));
const base = estimateBase(rgba, cov, process.env.BLO ? { lo: +process.env.BLO, hi: +process.env.BHI } : undefined);
const out = recolorImage(rgba, cov, { target: paint, base }); lap("paint");
console.log(`${photo}: ${model}, ${Object.entries(T).map(([k, v]) => `${k} ${v}ms`).join(", ")}; model confidence ${sam.score.toFixed(2)}; wall ${base ? linearToHex(base) : "none"}`);

const gray = (arr, f) => { const b = Buffer.alloc(width * height); for (let i = 0; i < b.length; i++) b[i] = f(arr[i]); return sharp(b, { raw: { width, height, channels: 1 } }).toColourspace("srgb"); };
const dots = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${[tap, ...extra].map((p) => `<circle cx="${p.x * width}" cy="${p.y * height}" r="12" fill="#ff0" stroke="#000" stroke-width="3"/>`).join("")}</svg>`);
const painted = sharp(Buffer.from(out.buffer), { raw: info });
const panels = [sharp(data, { raw: info }).composite([{ input: dots }]), gray(debug.like, (v) => Math.round(v * 255)), gray(cov, (v) => v), painted.clone()];
const H = 700, parts = []; let x = 0;
for (const p of panels) { const b = await sharp(await p.png().toBuffer()).resize({ height: H }).png().toBuffer(), m = await sharp(b).metadata(); parts.push({ input: b, left: x, top: 0 }); x += m.width + 4; }
await sharp({ create: { width: x, height: H, channels: 3, background: "#fff" } }).composite(parts).jpeg({ quality: 84 }).toFile(prefix + "-lab.jpg");
await painted.jpeg({ quality: 92 }).toFile(prefix + "-painted.jpg");
await sharp(data, { raw: info }).jpeg({ quality: 92 }).toFile(prefix + "-original.jpg");
await sharp(Buffer.from(cov.buffer), { raw: { width, height, channels: 1 } }).png().toFile(prefix + "-mask.png");
if (!process.env.NOKILL) process.stdout.write("", () => process.kill(process.pid, "SIGKILL")); // onnxruntime can hang on a normal exit on Windows
