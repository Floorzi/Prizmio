// Prizmio photo painter: the server's AI step (web/serve.mjs), run in a Web Worker on the phone.
// Loaded from the page's own address, so its imports use the same layout the server gives:
// ./engine/, ./ort/ and ./models/ beside the page. web/build-phone.mjs copies everything there.
import * as ort from "./ort/ort.js";
import { createEsam3, SIZE as S3, wordsFromBuffer } from "./engine/esam3.mjs";
import { analyseRoom } from "./engine/walls.mjs";
import { tapSelect3, warmPhoto } from "./engine/select.mjs";
import { estimateBase } from "./engine/recolor.mjs";

let s3 = null, loading = null, manifest = null;
const photos = new Map(); // id -> { rgba, width, height, room, walls }
let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn, fn));
const say = (m, t) => postMessage(m, t || []);

// ---- the model files: split into parts (pages may hold files of 32 MB at most), joined here ----
// Parts are kept in IndexedDB once fetched, so a second visit starts at once. Storage may be
// missing in the viewer's frame; then they are simply fetched again.
const DB = "prizmio-models";
function idb() {
  return new Promise((ok) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("parts");
      r.onsuccess = () => ok(r.result); r.onerror = () => ok(null);
    } catch { ok(null); }
  });
}
const idbGet = (db, k) => new Promise((ok) => { try { const r = db.transaction("parts").objectStore("parts").get(k); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); } catch { ok(null); } });
const idbPut = (db, k, v) => new Promise((ok) => { try { const t = db.transaction("parts", "readwrite"); t.objectStore("parts").put(v, k); t.oncomplete = () => ok(); t.onerror = () => ok(); } catch { ok(); } });

async function fetchAll() {
  manifest = await (await fetch("./models/manifest.json")).json();
  const db = await idb();
  if (db) { // drop parts of older model versions
    try { const keep = new Set(manifest.files.flatMap((f) => f.parts.map((p) => manifest.version + "/" + p))); const st = db.transaction("parts", "readwrite").objectStore("parts"); const r = st.getAllKeys(); r.onsuccess = () => { for (const k of r.result) if (!keep.has(k)) st.delete(k); }; } catch {}
  }
  const total = manifest.textBytes + manifest.runtimeBytes;
  let got = 0;
  const tick = () => say({ type: "progress", got, total });
  // the runtime first: it is needed whatever happens
  const wasm = await part(db, "ort-wasm.wasm", "./ort/ort-wasm.wasm", (n) => { got += n; tick(); });
  const out = {};
  for (const f of manifest.files) {
    const buf = new Uint8Array(f.bytes); let o = 0;
    for (const p of f.parts) { const b = await part(db, manifest.version + "/" + p, "./models/" + p, (n) => { got += n; tick(); }); buf.set(b, o); o += b.length; }
    if (o !== f.bytes) throw new Error("the " + f.name + " download is incomplete");
    out[f.name] = buf;
  }
  return { wasm, out };
}
async function part(db, key, url, onBytes) {
  if (db) { const v = await idbGet(db, key); if (v) { const u = new Uint8Array(v); onBytes(u.length); return u; } }
  const res = await fetch(url);
  if (!res.ok) throw new Error("Could not download " + url + " (" + res.status + ")");
  const reader = res.body.getReader(), chunks = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); n += value.length; onBytes(value.length); }
  let u = new Uint8Array(n); let o = 0; for (const c of chunks) { u.set(c, o); o += c.length; }
  if (url.endsWith(".txt")) u = fromBase64(new TextDecoder().decode(u).trim());
  if (db) await idbPut(db, key, u.buffer);
  return u;
}

// The graphics chip (WebGPU) when the phone has one that works: several times faster than the
// processor. Otherwise, or if it fails, the processor (wasm). The processor is the default for now; #gpu on the page tries the graphics chip.
let bufs = null, gpu = false;
async function sessions(useGpu) {
  const opt = { executionProviders: [useGpu ? "webgpu" : "wasm"], graphOptimizationLevel: "all" };
  const encoder = await ort.InferenceSession.create(bufs.encoder, opt);
  const decoder = await ort.InferenceSession.create(bufs.decoder, opt);
  s3 = await createEsam3(ort, { encoder, decoder, words: wordsFromBuffer(ort, bufs.words) });
  gpu = useGpu;
  if (!useGpu) bufs = null; // the processor is the last resort: the downloaded copy is no longer needed
}
function fromBase64(t) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(t);
  const s = atob(t), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}
function load(wantGpu = true) {
  return (loading ??= (async () => {
    const t = Date.now();
    const { wasm, out } = await fetchAll();
    bufs = out;
    ort.env.wasm.wasmBinary = wasm.buffer;
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    say({ type: "status", text: "Starting the wall finder" });
    let ok = false;
    if (wantGpu && self.navigator?.gpu) {
      try { if (await navigator.gpu.requestAdapter()) { await sessions(true); ok = true; } }
      catch (e) { say({ type: "log", text: "graphics chip not used: " + (e.message || e) }); }
    }
    if (!ok) await sessions(false);
    say({ type: "ready", ms: Date.now() - t, gpu });
  })().catch((e) => { loading = null; say({ type: "failed", error: String(e.message || e) }); throw e; }));
}
// a photo studied on the graphics chip that fails, or comes back with nonsense, is studied again on the processor
async function study(sq3, rgb, onProgress) {
  try {
    await s3.setImage(sq3);
    const room = await analyseRoom(s3, { rgb, onProgress });
    if (gpu && room.walls.some((w) => !Number.isFinite(w.score))) throw new Error("graphics chip gave no numbers");
    bufs = null; // the graphics chip works: free the downloaded copy kept in case it did not
    return room;
  } catch (e) {
    if (!gpu || !bufs) throw e;
    say({ type: "log", text: "graphics chip failed, using the processor: " + (e.message || e) });
    await sessions(false); say({ type: "ready", gpu });
    await s3.setImage(sq3);
    return analyseRoom(s3, { rgb, onProgress });
  }
}

// ---- a photo: what the server's addPhoto did, with the browser's own image tools ----
function pixels(bmp, w, h) {
  const c = new OffscreenCanvas(w, h), ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high"; ctx.drawImage(bmp, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}
const rgbOf = (rgba) => { const n = rgba.length / 4, o = new Uint8Array(n * 3); for (let i = 0; i < n; i++) { o[i * 3] = rgba[i * 4]; o[i * 3 + 1] = rgba[i * 4 + 1]; o[i * 3 + 2] = rgba[i * 4 + 2]; } return o; };

async function addPhoto(id, blob) {
  const bmp = await createImageBitmap(blob);
  const width = bmp.width, height = bmp.height;
  const rgba = new Uint8ClampedArray(pixels(bmp, width, height));
  const sq3 = rgbOf(pixels(bmp, S3, S3)), rgb = rgbOf(pixels(bmp, 288, 288));
  bmp.close?.();
  const p = { id, rgba, width, height, room: null, walls: null };
  photos.set(id, p);
  while (photos.size > 3) photos.delete(photos.keys().next().value);
  let wallsReady; p.walls = new Promise((ok) => (wallsReady = ok));
  p.room = serial(async () => {
    await load();
    const t1 = Date.now();
    const room = await study(sq3, rgb, (name, found) => { if (name === "wall") wallsReady({ walls: found, exclude: null, rgb, width: found[0]?.width || 288, height: found[0]?.height || 288 }); });
    say({ type: "log", text: `room understood in ${Date.now() - t1} ms on the ${gpu ? "graphics chip" : "processor"}: ${room.walls.length} wall(s)` });
    return room;
  }).catch((e) => { say({ type: "log", text: "room failed: " + (e.message || e) }); wallsReady(null); return null; });
  warmPhoto(rgba, width, height);
  return { id, width, height };
}

async function tap(reqId, id, taps) {
  const p = photos.get(id);
  const send = (head, mask) => { const m = new Uint8Array(mask); say({ type: "frame", reqId, head, mask: m }, [m.buffer]); };
  if (!p) return say({ type: "end", reqId, error: "This photo timed out. Choose it again." });
  const t0 = Date.now();
  const early = await p.walls;
  if (!early) return say({ type: "end", reqId, error: "The wall finder could not study this photo." });
  const pv = tapSelect3({ room: early, rgba: p.rgba, width: p.width, height: p.height, taps, preview: true });
  if (!pv.found) { send({ stage: "final", base: null, none: true, ms: Date.now() - t0 }, pv.coverage); return say({ type: "end", reqId }); }
  send({ stage: "preview", base: estimateBase(p.rgba, pv.coverage), ms: Date.now() - t0 }, pv.coverage);
  const room = await p.room;
  if (room) {
    const { coverage } = tapSelect3({ room, rgba: p.rgba, width: p.width, height: p.height, taps });
    send({ stage: "final", base: estimateBase(p.rgba, coverage), ms: Date.now() - t0 }, coverage);
  }
  say({ type: "end", reqId });
}

onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === "load") await load(!m.cpu);
    else if (m.type === "photo") say({ type: "photo", reqId: m.reqId, ...(await addPhoto(m.id, m.blob)) });
    else if (m.type === "tap") await tap(m.reqId, m.id, m.taps);
  } catch (err) {
    if (m.reqId) say({ type: m.type === "photo" ? "photo" : "end", reqId: m.reqId, error: String(err.message || err) });
  }
};
