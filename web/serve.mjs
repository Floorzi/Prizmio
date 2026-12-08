// Prizmio photo painter, phone test build.
//   node web/serve.mjs            then open the printed address on a phone on the same Wi-Fi
// The page runs on the phone: photo, colors, the live repaint (WebGL) and the brush.
// The AI step runs here on this computer, as it will run on the phone itself in the app: SAM 3
// (EfficientSAM3) studies the photo once, finding every wall and everything that must never be
// painted. A tap then just picks the wall under the finger and snaps its edge to the photo.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import * as ort from "onnxruntime-node";
import { tapSelect3, warmPhoto } from "../engine/select.mjs";
import { estimateBase } from "../engine/recolor.mjs";
import { createEsam3, SIZE as S3, wordsFromBuffer } from "../engine/esam3.mjs";
import { analyseRoom } from "../engine/walls.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = +(process.env.PORT || 3005), MAX = 1600;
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
// EfficientSAM3, the phone-sized SAM 3: recognises the walls and what must never be painted
const MODELS = process.env.PRIZMIO_MODELS || path.join(root, "models");
const E3 = path.join(MODELS, "esam3", "efficientsam3_ev_m_");
const s3 = await createEsam3(ort, { encoder: await ort.InferenceSession.create(E3 + "image_encoder.onnx"), decoder: await ort.InferenceSession.create(E3 + "decoder.onnx"), words: wordsFromBuffer(ort, fs.readFileSync(path.join(MODELS, "esam3", "words.bin"))) });
const photos = new Map(); // id -> { rgba, width, height, room }
// One photo at a time through the model: a new photo waits for the previous one to finish.
let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn, fn));

const body = (req, limit) => new Promise((ok, fail) => {
  const parts = []; let n = 0;
  req.on("data", (c) => { n += c.length; if (n > limit) { fail(new Error("too large")); req.destroy(); } else parts.push(c); });
  req.on("end", () => ok(Buffer.concat(parts))); req.on("error", fail);
});
const json = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };

async function addPhoto(buf) {
  const t = Date.now();
  const { data, info } = await sharp(buf).rotate().resize({ width: MAX, height: MAX, fit: "inside", withoutEnlargement: true }).removeAlpha().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const sq3 = await sharp(data, { raw: info }).removeAlpha().resize(S3, S3, { fit: "fill" }).raw().toBuffer();
  const rgb = await sharp(data, { raw: info }).removeAlpha().resize(288, 288, { fit: "fill" }).raw().toBuffer(); // to tell paints apart
  const p = { id: crypto.randomBytes(6).toString("hex"), rgba: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height, room: null, walls: null };
  photos.set(p.id, p); fs.writeFileSync(path.join(LOG, p.id + ".jpg"), buf);
  while (photos.size > 6) photos.delete(photos.keys().next().value);
  // SAM 3 studies the room right away; the phone can show the photo meanwhile
  // the walls come first (a tap can show its wall from them), then what must never be painted
  let wallsReady; p.walls = new Promise((ok) => (wallsReady = ok));
  p.room = serial(async () => {
    const t1 = Date.now(); await s3.setImage(sq3);
    const room = await analyseRoom(s3, { rgb, onProgress: (name, found) => { if (name === "wall") { wallsReady({ walls: found, exclude: null, rgb, width: found[0]?.width || 288, height: found[0]?.height || 288 }); console.log(`walls found in ${Date.now() - t1} ms`); } } });
    console.log(`room understood in ${Date.now() - t1} ms: ${room.walls.length} wall(s)`);
    return room;
  }).catch((e) => { console.error(e); wallsReady(null); return null; });
  // the model runs on its own threads, so this computer's main thread prepares the photo meanwhile
  setTimeout(() => { const t2 = Date.now(); warmPhoto(p.rgba, p.width, p.height); console.log(`photo prepared in ${Date.now() - t2} ms`); }, 50);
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
  // a quick look from SAM 3's walls as soon as they are found, then the finished outline once
  // everything that must never be painted is known too
  const early = await p.walls;
  if (!early || res.destroyed) { res.end(); return; }
  const pv = tapSelect3({ room: early, rgba: p.rgba, width: p.width, height: p.height, taps: clean, preview: true });
  if (!pv.found) { send({ stage: "final", base: null, none: true, ms: Date.now() - t0 }, pv.coverage); res.end(); return; }
  send({ stage: "preview", base: estimateBase(p.rgba, pv.coverage), ms: Date.now() - t0 }, pv.coverage);
  const room = await p.room;
  if (!room) { res.end(); return; }
  await new Promise((r) => setImmediate(r));
  if (res.destroyed) return;
  const { coverage } = tapSelect3({ room, rgba: p.rgba, width: p.width, height: p.height, taps: clean });
  send({ stage: "final", base: estimateBase(p.rgba, coverage), ms: Date.now() - t0 }, coverage);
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
  console.log("Prizmio photo painter ready (SAM 3). On a phone on the same Wi-Fi open:");
  for (const ip of ips) console.log(`  http://${ip}:${PORT}`);
});
