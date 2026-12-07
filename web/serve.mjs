// Prizmio photo painter, phone test build.
//   node web/serve.mjs            then open the printed address on a phone on the same Wi-Fi
// The page runs on the phone: photo, colors, the live repaint (WebGL) and the brush.
// The two heavy steps run here on this computer, as they will run on the phone itself in the app:
// studying the photo once (the model's image encoder) and turning a tap into a wall outline.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import * as ort from "onnxruntime-node";
import { createSegmenter } from "../engine/segment.mjs";
import { tapSelect } from "../engine/select.mjs";
import { estimateBase } from "../engine/recolor.mjs";
import { createEsam3, SIZE as S3, wordsFromBuffer } from "../engine/esam3.mjs";
import { analyseRoom } from "../engine/walls.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = +(process.env.PORT || 3005), MODEL = process.env.MODEL || "small", MAX = 1600;
const DIR = path.join(root, "models", `sam2.1-hiera-${MODEL}`);
// every photo and tap tried on a phone is kept on this computer (tmp/ is never committed), so a
// failure seen on the phone can be replayed exactly
const LOG = path.join(root, "tmp", "web-sessions"); fs.mkdirSync(LOG, { recursive: true });

// ---- files the page loads: the page itself and the shared color engine ----
const FILES = {
  "/": "web/index.html",
  "/app.js": "web/app.js",
  "/icon.jpg": "mockup/brand/prizmio-icon.jpg",
  "/engine/recolor-gl.mjs": "engine/recolor-gl.mjs",
  "/engine/recolor.mjs": "engine/recolor.mjs",
  "/engine/color.mjs": "engine/color.mjs",
  "/scripts/paint/color-math.mjs": "scripts/paint/color-math.mjs",
  "/scripts/paint/oklch.mjs": "scripts/paint/oklch.mjs",
};
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".jpg": "image/jpeg", ".json": "application/json" };

// every paint color, compact: [brand index, name, code, hex, lrv]
const BRANDS = ["sherwin-williams", "benjamin-moore", "behr", "farrow-ball"];
let colorsGz = null;
function colors() {
  if (colorsGz) return colorsGz;
  const brands = [], list = [];
  BRANDS.forEach((k, b) => {
    const d = JSON.parse(fs.readFileSync(path.join(root, "data", "paint", k + ".json"), "utf8"));
    brands.push({ key: k, name: d.brand });
    for (const c of d.colors) if (c.hex && c.interior !== false) list.push([b, c.name, c.code || "", c.hex, c.lrv ?? null]);
  });
  return (colorsGz = zlib.gzipSync(JSON.stringify({ brands, colors: list })));
}

// ---- the model ----
const seg = await createSegmenter(ort, await ort.InferenceSession.create(path.join(DIR, "vision_encoder.onnx")), await ort.InferenceSession.create(path.join(DIR, "prompt_encoder_mask_decoder.onnx")));
// EfficientSAM3, the phone-sized SAM 3: recognises the walls and what must never be painted
const E3 = path.join(root, "models", "esam3", "efficientsam3_ev_m_");
const s3 = await createEsam3(ort, { encoder: await ort.InferenceSession.create(E3 + "image_encoder.onnx"), decoder: await ort.InferenceSession.create(E3 + "decoder.onnx"), words: wordsFromBuffer(ort, fs.readFileSync(path.join(root, "models", "esam3", "words.bin"))) });
const photos = new Map(); // id -> { rgba, width, height, small, sq3, room }
let studied = null; // the photo the model currently holds
// The models do one thing at a time. Taps go ahead of the background room check, which is split
// into one job per look-up, so a tap never waits more than one look-up (about 3 s on this laptop).
const urgent = [], later = []; let busy = false;
function job(fn, now = true) { return new Promise((ok, fail) => { (now ? urgent : later).push({ fn, ok, fail }); pump(); }); }
async function pump() {
  if (busy) return; const j = urgent.shift() || later.shift(); if (!j) return;
  busy = true; try { j.ok(await j.fn()); } catch (e) { j.fail(e); } busy = false; pump();
}
const serial = (fn) => job(fn, true);
let s3photo = null; // the photo SAM 3 currently holds
async function study(p) { if (studied !== p.id) { await seg.setImage(p.small); studied = p.id; } }

const body = (req, limit) => new Promise((ok, fail) => {
  const parts = []; let n = 0;
  req.on("data", (c) => { n += c.length; if (n > limit) { fail(new Error("too large")); req.destroy(); } else parts.push(c); });
  req.on("end", () => ok(Buffer.concat(parts))); req.on("error", fail);
});
const json = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };

async function addPhoto(buf) {
  const { data, info } = await sharp(buf).rotate().resize({ width: MAX, height: MAX, fit: "inside", withoutEnlargement: true }).removeAlpha().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const small = await sharp(data, { raw: info }).resize(1024, 1024, { fit: "fill" }).raw().toBuffer();
  const sq3 = await sharp(data, { raw: info }).removeAlpha().resize(S3, S3, { fit: "fill" }).raw().toBuffer();
  const p = { id: crypto.randomBytes(6).toString("hex"), rgba: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height, small, sq3, room: null };
  photos.set(p.id, p); fs.writeFileSync(path.join(LOG, p.id + ".jpg"), buf);
  while (photos.size > 6) photos.delete(photos.keys().next().value);
  const t = Date.now(); await serial(() => study(p));
  // recognising the room runs right after, in the background; taps wait for it only for the final edges
  const t1 = Date.now();
  const find = (name, opts) => job(async () => { if (s3photo !== p.id) { await s3.setImage(p.sq3); s3photo = p.id; } return s3.find(name, opts); }, false);
  p.room = analyseRoom({ find }).then((room) => { console.log(`room understood in ${Date.now() - t1} ms: ${room.walls.length} wall(s)`); return room; }).catch((e) => { console.error(e); return null; });
  return { id: p.id, width: p.width, height: p.height, ms: Date.now() - t };
}

// A tap answers twice: a first look the moment the model replies, then the finished outline.
// Each answer is [4-byte header length][JSON header][one byte per pixel of coverage].
async function tap(req, res) {
  const { id, taps } = JSON.parse(await body(req, 1e5));
  const p = photos.get(id);
  if (!p) return json(res, 410, { error: "photo expired" });
  const clean = (taps || []).slice(0, 24).map((t) => ({ x: Math.min(1, Math.max(0, +t.x)), y: Math.min(1, Math.max(0, +t.y)), add: t.add !== false }));
  if (!clean.length) return json(res, 400, { error: "no taps" });
  // sent as is: compression held the first look back until the second was ready; on home Wi-Fi a
  // mask (one byte a pixel) takes a fraction of a second anyway
  res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-store" });
  const gz = res;
  const send = (head, mask) => {
    const h = Buffer.from(JSON.stringify(head)), len = Buffer.alloc(4); len.writeUInt32BE(h.length);
    gz.write(Buffer.concat([len, h, Buffer.from(mask.buffer, mask.byteOffset, mask.length)]));
  };
  fs.appendFileSync(path.join(LOG, id + ".jsonl"), JSON.stringify({ at: new Date().toISOString(), taps: clean }) + "\n");
  const t0 = Date.now();
  // first look straight from the tap model, then the finished outline once the room is understood
  await serial(async () => {
    if (res.destroyed) return; // the phone moved on (a newer tap)
    await study(p);
    const pv = await seg.select([clean[0]]);
    const { previewWall } = await import("../engine/select.mjs");
    const cov = previewWall({ rgba: p.rgba, width: p.width, height: p.height, sam: pv[0] });
    if (!res.destroyed) send({ stage: "preview", base: estimateBase(p.rgba, cov), ms: Date.now() - t0 }, cov);
  });
  const room = await p.room;
  await serial(async () => {
    if (res.destroyed) return;
    await study(p);
    const { coverage } = await tapSelect({ seg, rgba: p.rgba, width: p.width, height: p.height, taps: clean, room });
    if (!res.destroyed) send({ stage: "final", base: estimateBase(p.rgba, coverage), ms: Date.now() - t0 }, coverage);
  });
  gz.end();
  console.log(`tap ${clean.length} point(s): ${Date.now() - t0} ms`);
}

http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  try {
    if (req.method === "POST" && u.pathname === "/api/photo") {
      const r = await addPhoto(await body(req, 25e6));
      console.log(`photo ${r.width}x${r.height} studied in ${r.ms} ms`);
      return json(res, 200, r);
    }
    if (req.method === "POST" && u.pathname === "/api/tap") return await tap(req, res);
    if (u.pathname === "/api/colors") {
      res.writeHead(200, { "content-type": "application/json", "content-encoding": "gzip", "cache-control": "max-age=3600" });
      return res.end(colors());
    }
    const f = FILES[u.pathname];
    if (!f) { res.writeHead(404); return res.end("not found"); }
    const buf = fs.readFileSync(path.join(root, f)), gzip = /gzip/.test(req.headers["accept-encoding"] || "") && !f.endsWith(".jpg");
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-store", ...(gzip ? { "content-encoding": "gzip" } : {}) });
    res.end(gzip ? zlib.gzipSync(buf) : buf);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: String(e.message || e) }); else res.destroy();
  }
}).listen(PORT, "0.0.0.0", () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter((a) => a && a.family === "IPv4" && !a.internal).map((a) => a.address);
  console.log(`Prizmio photo painter ready (${MODEL} model). On a phone on the same Wi-Fi open:`);
  for (const ip of ips) console.log(`  http://${ip}:${PORT}`);
});
