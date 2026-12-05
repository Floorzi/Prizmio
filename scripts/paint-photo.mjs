// Command-line photo painting, for testing the whole pipeline without a browser.
//   node scripts/paint-photo.mjs <photo> <out.png> <paint hex> <x,y> [<x,y> ...] [--base=#hex] [--remove=x,y] [--pick=0|1|2]
// x,y are 0..1 across the photo (0.5,0.3 = middle, a third of the way down).
// Writes: the painted photo, and <out>-mask.png showing what was selected.
import fs from "node:fs";
import sharp from "sharp";
import * as ort from "onnxruntime-node";
import { createSegmenter, maskToCoverage, refineCoverage } from "../engine/segment.mjs";
import { recolorImage, estimateBase } from "../engine/recolor.mjs";
import { linearToHex } from "../engine/color.mjs";

const [photo, outFile, paint, ...rest] = process.argv.slice(2);
const flag = (n) => rest.find((a) => a.startsWith(`--${n}=`))?.split("=")[1];
const pt = (s, add) => { const [x, y] = s.split(",").map(Number); return { x, y, add }; };
const points = [...rest.filter((a) => !a.startsWith("--")).map((s) => pt(s, true)), ...rest.filter((a) => a.startsWith("--remove=")).map((a) => pt(a.slice(9), false))];
const DIR = "models/sam2.1-hiera-tiny/";

const img = sharp(photo).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).removeAlpha().ensureAlpha();
const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
const small = await sharp(data, { raw: info }).resize(1024, 1024, { fit: "fill" }).raw().toBuffer();

let t = Date.now();
const seg = await createSegmenter(ort, await ort.InferenceSession.create(DIR + "vision_encoder.onnx"), await ort.InferenceSession.create(DIR + "prompt_encoder_mask_decoder.onnx"));
const tLoad = Date.now() - t; t = Date.now();
await seg.setImage(small);
const tEnc = Date.now() - t; t = Date.now();
const masks = await seg.select(points);
const tDec = Date.now() - t;
const share = (m) => m.logits.reduce((s, v) => s + (v > 0), 0) / m.logits.length;
console.log(`load ${tLoad} ms, analyse ${tEnc} ms, tap ${tDec} ms`);
masks.forEach((m, i) => console.log(`  candidate ${i}: confidence ${m.score.toFixed(3)}, covers ${(share(m) * 100).toFixed(1)}% of the photo`));
const chosen = masks[+(flag("pick") ?? 0)];
const rgba = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
const tR = Date.now();
const cov = refineCoverage(maskToCoverage(chosen, info.width, info.height), rgba, info.width, info.height);
console.log(`edge refinement ${Date.now() - tR} ms`);
const base = flag("base") || estimateBase(rgba, cov);
console.log("wall as photographed:", typeof base === "string" ? base + " (given)" : linearToHex(base));
const out = recolorImage(rgba, cov, { target: paint, base });
await sharp(Buffer.from(out.buffer), { raw: info }).png().toFile(outFile);
await sharp(Buffer.from(cov.buffer), { raw: { width: info.width, height: info.height, channels: 1 } }).png().toFile(outFile.replace(/\.png$/, "-mask.png"));
console.log("wrote", outFile, `${info.width}x${info.height}`);
