// Prizmio photo painter, phone test build. See web/serve.mjs.
import { createRecolorRenderer } from "/engine/recolor-gl.mjs";
import { hexToLinear } from "/engine/color.mjs";
import { estimateBase } from "/engine/recolor.mjs";

const $ = (id) => document.getElementById(id);
const MAX = 1600;
const SIZES = [{ r: 9, name: "Small", dot: 8 }, { r: 20, name: "Medium", dot: 12 }, { r: 38, name: "Large", dot: 17 }];

// ---- state ----
let renderer, W = 0, H = 0, photoId = null, ready = null, pix = null;
let taps = [], cov = null, add = null, erase = null, base = null, target = null, maskRGBA = null;
let mode = "wall", size = 1, compare = false, split = 0.5;
let undoStack = [], inflight = null, seq = 0;

// ---- small helpers ----
let statusTimer = 0;
function status(text, busy = true) {
  clearTimeout(statusTimer);
  $("status").classList.toggle("on", !!text);
  $("status").querySelector(".spin").style.display = busy ? "" : "none";
  if (text) $("statusText").textContent = text;
  if (text && !busy) statusTimer = setTimeout(() => status(null), 1800);
}
function showError(msg) { const e = $("error"); e.textContent = msg; e.hidden = false; setTimeout(() => (e.hidden = true), 6000); }
let frameQueued = false;
function draw() {
  if (frameQueued) return; frameQueued = true;
  requestAnimationFrame(() => { frameQueued = false; renderer.setSplit(compare ? split : 0); renderer.render(); });
}

// ---- photo ----
async function openFile(file) {
  if (!file) return;
  try {
    const url = URL.createObjectURL(file), img = new Image();
    img.src = url; await img.decode();
    const s = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    const ctx = c.getContext("2d", { willReadFrequently: true }); ctx.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    pix = ctx.getImageData(0, 0, c.width, c.height).data;
    W = c.width; H = c.height;
    $("start").hidden = true; $("editor").hidden = false;
    renderer ??= createRecolorRenderer($("view"));
    renderer.setImage(c);
    taps = []; cov = null; add = new Uint8Array(W * H); erase = new Uint8Array(W * H); base = null; undoStack = []; photoId = null;
    maskRGBA = new Uint8Array(W * H * 4); renderer.setMasks(maskRGBA, W, H); renderer.setLayer(0, null);
    $("hint").style.opacity = 1; $("hint").textContent = "Tap a wall to paint it";
    setCompare(false); setMode("wall"); updateUndo(); layout(); draw();
    status("Getting your photo ready");
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.92));
    const t = performance.now();
    ready = fetch("/api/photo", { method: "POST", body: blob }).then((r) => r.json()).then((j) => {
      if (j.error) throw new Error(j.error);
      if (j.width !== W || j.height !== H) console.warn("size differs", j, W, H);
      photoId = j.id; status(`Ready in ${((performance.now() - t) / 1000).toFixed(1)} s`, false);
    });
    await ready;
  } catch (e) { status(null); showError("That photo could not be opened. " + (e.message || e)); }
}
$("file").onchange = (e) => openFile(e.target.files[0]);
$("file2").onchange = (e) => { openFile(e.target.files[0]); e.target.value = ""; };

function layout() {
  if (!W) return;
  const st = $("stage"), aw = st.clientWidth - 16, ah = st.clientHeight - 8, k = Math.min(aw / W, ah / H);
  $("view").style.width = Math.floor(W * k) + "px"; $("view").style.height = Math.floor(H * k) + "px";
}
addEventListener("resize", layout);

// ---- mask: what the model found, plus brush additions, minus brush erasing ----
function compose(x0 = 0, y0 = 0, x1 = W, y1 = H) {
  for (let y = y0; y < y1; y++) for (let x = x0, i = y * W + x0; x < x1; x++, i++) {
    let m = cov ? cov[i] : 0; const a = add[i], e = erase[i];
    if (a > m) m = a; if (e) m = (m * (255 - e) + 127) / 255;
    maskRGBA[i * 4] = m;
  }
}
function uploadAll() { compose(); renderer.setMasks(maskRGBA, W, H); applyLayer(); draw(); }
function uploadRect(x0, y0, x1, y1) {
  compose(x0, y0, x1, y1);
  const gl = renderer.gl, rw = x1 - x0, rh = y1 - y0, sub = new Uint8Array(rw * rh * 4);
  for (let y = 0; y < rh; y++) sub.set(maskRGBA.subarray(((y0 + y) * W + x0) * 4, ((y0 + y) * W + x1) * 4), y * rw * 4);
  gl.activeTexture(gl.TEXTURE1); gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, sub);
  applyLayer(); draw();
}
let baseAt = 0;
function applyLayer() {
  // paint brushed on before any wall was tapped: the wall's color is read from the brushed pixels
  if (!cov && performance.now() - baseAt > 150) { baseAt = performance.now(); base = estimateBase(pix, add); }
  renderer.setLayer(0, base && target ? base : null, target);
}

// ---- undo ----
function pushUndo() { undoStack.push({ taps, cov, add, erase, base }); if (undoStack.length > 15) undoStack.shift(); updateUndo(); }
function undo() {
  const s = undoStack.pop(); if (!s) return;
  if (inflight) { inflight.abort(); inflight = null; seq++; status(null); }
  ({ taps, cov, add, erase, base } = s); uploadAll(); updateUndo();
}
function updateUndo() { $("undo").disabled = !undoStack.length; }
$("undo").onclick = undo;

// ---- tapping a wall ----
async function select(newTaps) {
  pushUndo(); taps = newTaps;
  if (inflight) inflight.abort();
  const my = ++seq, ctl = (inflight = new AbortController());
  status("Finding the wall");
  try {
    if (!photoId) await ready;
    const res = await fetch("/api/tap", { method: "POST", body: JSON.stringify({ id: photoId, taps }), signal: ctl.signal });
    if (res.status === 410) throw new Error("This photo timed out. Choose it again.");
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Something went wrong");
    await readFrames(res, (head, mask) => {
      if (my !== seq) return;
      cov = mask; base = head.base; uploadAll();
      if (head.stage === "preview") status("Perfecting the edges");
      else status(`Done in ${(head.ms / 1000).toFixed(1)} s`, false);
    });
  } catch (e) {
    if (e.name === "AbortError") return;
    status(null); showError(e.message || String(e));
  } finally { if (inflight === ctl) inflight = null; }
}
async function readFrames(res, onFrame) {
  const reader = res.body.getReader(), n = W * H, dec = new TextDecoder();
  let buf = new Uint8Array(0);
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    const b = new Uint8Array(buf.length + value.length); b.set(buf); b.set(value, buf.length); buf = b;
    for (;;) {
      if (buf.length < 4) break;
      const hl = new DataView(buf.buffer, buf.byteOffset).getUint32(0), total = 4 + hl + n;
      if (buf.length < total) break;
      onFrame(JSON.parse(dec.decode(buf.subarray(4, 4 + hl))), buf.slice(4 + hl, total));
      buf = buf.slice(total);
    }
  }
}

// ---- brush ----
let stroke = null;
function dab(cx, cy, r, adding, box) {
  const soft = Math.max(1.2, r * 0.3), R = r + 1;
  const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(W, Math.ceil(cx + R) + 1), y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(H, Math.ceil(cy + R) + 1);
  for (let y = y0; y < y1; y++) for (let x = x0, i = y * W + x0; x < x1; x++, i++) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); let a = (r - d) / soft; if (a <= 0) continue; if (a > 1) a = 1; a = a * a * (3 - 2 * a);
    const v = Math.round(a * 255);
    if (adding) { if (v > add[i]) add[i] = v; if (erase[i] > 255 - v) erase[i] = 255 - v; }
    else { if (v > erase[i]) erase[i] = v; if (add[i] > 255 - v) add[i] = 255 - v; }
  }
  box[0] = Math.min(box[0], x0); box[1] = Math.min(box[1], y0); box[2] = Math.max(box[2], x1); box[3] = Math.max(box[3], y1);
}
function brushTo(px, py) {
  const s = stroke, r = s.r, step = Math.max(1, r * 0.35), box = [W, H, 0, 0];
  const dx = px - s.x, dy = py - s.y, dist = Math.hypot(dx, dy), k = Math.max(1, Math.ceil(dist / step));
  for (let j = s.first ? 0 : 1; j <= k; j++) dab(s.x + (dx * j) / k, s.y + (dy * j) / k, r, s.adding, box);
  s.first = false; s.x = px; s.y = py;
  if (box[2] > box[0]) uploadRect(box[0], box[1], box[2], box[3]);
}

// ---- touch ----
const view = $("view"), pointers = new Map();
let down = null;
const toPhoto = (e) => { const b = view.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * W, y: ((e.clientY - b.top) / b.height) * H, scale: W / b.width }; };
view.addEventListener("pointerdown", (e) => {
  if (!W) return;
  pointers.set(e.pointerId, e);
  if (pointers.size > 1) { if (stroke) { stroke = null; undo(); } down = null; return; } // two fingers: zooming, not drawing
  view.setPointerCapture(e.pointerId);
  const p = toPhoto(e);
  down = { x: e.clientX, y: e.clientY, t: performance.now(), p };
  if (compare) { split = Math.min(1, Math.max(0, p.x / W)); placeSplit(); return; }
  if (mode === "add" || mode === "erase") {
    pushUndo(); add = add.slice(); erase = erase.slice();
    stroke = { x: p.x, y: p.y, r: SIZES[size].r * p.scale, adding: mode === "add", first: true, moved: false };
    brushTo(p.x, p.y); hideHint();
  }
});
view.addEventListener("pointermove", (e) => {
  if (!pointers.has(e.pointerId) || pointers.size > 1) return;
  const p = toPhoto(e);
  if (compare && down) { split = Math.min(1, Math.max(0, p.x / W)); placeSplit(); return; }
  if (stroke) { if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) stroke.moved = true; brushTo(p.x, p.y); }
});
const lift = (e) => {
  const was = pointers.has(e.pointerId); pointers.delete(e.pointerId);
  if (!was || !down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), quick = performance.now() - down.t < 700;
  if (stroke) {
    // a quick tap in Add mode also asks the model for the wall under the finger (a strip it missed)
    if (mode === "add" && !stroke.moved && quick && taps.length) { const s = undoStack.pop(); ({ add, erase } = s); uploadAll(); tapAt(down.p); }
    stroke = null; baseAt = 0; applyLayer(); draw();
  } else if (!compare && mode === "wall" && moved < 12 && quick) tapAt(down.p);
  down = null;
};
view.addEventListener("pointerup", lift);
view.addEventListener("pointercancel", (e) => { pointers.delete(e.pointerId); stroke = null; down = null; });

function tapAt(p) {
  ripple(p); hideHint();
  const t = { x: p.x / W, y: p.y / H };
  if (mode === "wall" || !taps.length) {
    // a new wall: start clean
    add = new Uint8Array(W * H); erase = new Uint8Array(W * H);
    select([t]);
  } else select([...taps, { ...t, add: true }]);
}
function ripple(p) {
  const r = document.createElement("div"); r.className = "ripple";
  r.style.left = (p.x / W) * view.clientWidth + "px"; r.style.top = (p.y / H) * view.clientHeight + "px";
  $("frame").appendChild(r); setTimeout(() => r.remove(), 700);
}
function hideHint() { $("hint").style.opacity = 0; }

// ---- tools ----
function setMode(m) {
  mode = m; setCompare(false);
  document.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("on", b.dataset.mode === m));
  $("size").disabled = m === "wall";
  if (m !== "wall" && W) { $("hint").textContent = m === "add" ? "Brush to add paint, or tap a missed spot" : "Brush over anything that should not be painted"; $("hint").style.opacity = 1; setTimeout(hideHint, 2200); }
}
document.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
function showSize() { $("sizeLabel").textContent = SIZES[size].name; const d = SIZES[size].dot; Object.assign($("sizeDot").style, { width: d + "px", height: d + "px", margin: (22 - d) / 2 + "px" }); }
$("size").onclick = () => { size = (size + 1) % SIZES.length; showSize(); };
showSize(); $("size").disabled = true;
function setCompare(on) { compare = on; $("compare").classList.toggle("on", on); $("split").hidden = !on; if (on) { split = 0.5; placeSplit(); hideHint(); } if (renderer) draw(); }
function placeSplit() { $("split").style.left = split * 100 + "%"; draw(); }
$("compare").onclick = () => setCompare(!compare);

$("save").onclick = () => {
  if (!renderer) return;
  renderer.setSplit(0); renderer.render();
  $("savedImg").src = view.toDataURL("image/jpeg", 0.92);
  $("saved").hidden = false; draw();
};
$("savedClose").onclick = () => ($("saved").hidden = true);

// ---- colors ----
let COLORS = [], BRANDS = [], brandFilter = -1;
const POPULAR = [
  [0, "Naval"], [0, "Agreeable Gray"], [0, "Alabaster"], [0, "Evergreen Fog"], [0, "Tricorn Black"], [0, "Sea Salt"], [0, "Urbane Bronze"], [0, "Repose Gray"], [0, "Iron Ore"], [0, "Pure White"],
  [1, "Hale Navy"], [1, "White Dove"], [1, "Revere Pewter"], [1, "October Mist"], [1, "Chantilly Lace"], [1, "Pale Oak"], [1, "Simply White"], [1, "Kendall Charcoal"],
  [2, "Swiss Coffee"], [2, "Cracked Pepper"], [2, "Back to Nature"], [2, "Blank Canvas"],
  [3, "Hague Blue"], [3, "Setting Plaster"], [3, "Railings"], [3, "Elephant's Breath"], [3, "Skimming Stone"],
];
const recent = () => { try { return JSON.parse(localStorage.getItem("pz-recent") || "[]"); } catch { return []; } };
const keyOf = (c) => c[0] + "|" + c[2] + "|" + c[1];
function setColor(c) {
  target = hexToLinear(c[3]);
  $("chip").style.background = c[3]; $("cName").textContent = c[1]; $("cMeta").textContent = `${BRANDS[c[0]].name}${c[2] ? " · " + c[2] : ""}`;
  localStorage.setItem("pz-last", keyOf(c));
  localStorage.setItem("pz-recent", JSON.stringify([keyOf(c), ...recent().filter((k) => k !== keyOf(c))].slice(0, 8)));
  if (renderer) { applyLayer(); draw(); }
}
fetch("/api/colors").then((r) => r.json()).then((d) => {
  BRANDS = d.brands; COLORS = d.colors;
  $("search").placeholder = `Search ${COLORS.length.toLocaleString()} paint colors`;
  const by = new Map(COLORS.map((c) => [keyOf(c), c]));
  setColor(by.get(localStorage.getItem("pz-last")) || COLORS.find((c) => c[0] === 0 && c[1] === "Naval") || COLORS[0]);
  $("brands").innerHTML = [`<button data-b="-1" class="on">All</button>`, ...BRANDS.map((b, i) => `<button data-b="${i}">${b.name}</button>`)].join("");
  $("brands").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; brandFilter = +b.dataset.b; $("brands").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); list(); };
}).catch(() => showError("Paint colors did not load. Check that this phone is on the same Wi-Fi."));

const esc = (s) => String(s).replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
const row = (c) => `<button class="row${target && keyOf(c) === localStorage.getItem("pz-last") ? " on" : ""}" data-k="${esc(keyOf(c))}"><span class="chip" style="background:${c[3]}"></span><span class="txt"><b>${esc(c[1])}</b><small>${esc(BRANDS[c[0]].name)}${c[2] ? " · " + esc(c[2]) : ""}${c[4] != null ? " · LRV " + Math.round(c[4]) : ""}</small></span></button>`;
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
function list() {
  const q = norm($("search").value), ok = (c) => brandFilter < 0 || c[0] === brandFilter;
  let html = "";
  if (!q) {
    const by = new Map(COLORS.map((c) => [keyOf(c), c]));
    const rec = recent().map((k) => by.get(k)).filter((c) => c && ok(c));
    if (rec.length) html += `<div class="label">Recent</div>` + rec.map(row).join("");
    const pop = POPULAR.map(([b, n]) => COLORS.find((c) => c[0] === b && c[1] === n)).filter((c) => c && ok(c));
    html += `<div class="label">Popular</div>` + pop.map(row).join("");
  } else {
    const words = q.split(" "), hits = [];
    for (const c of COLORS) {
      if (!ok(c)) continue;
      const hay = norm(c[1] + " " + c[2] + " " + c[2].replace(/\s+/g, ""));
      if (words.every((w) => hay.includes(w))) hits.push([norm(c[1]).startsWith(q) ? 0 : 1, c]);
      if (hits.length > 600) break;
    }
    hits.sort((a, b) => a[0] - b[0] || a[1][1].length - b[1][1].length);
    html = hits.length ? hits.slice(0, 150).map((h) => row(h[1])).join("") : `<div class="empty">No colors match “${esc($("search").value)}”.</div>`;
  }
  $("list").innerHTML = html;
}
$("search").oninput = list;
$("list").onclick = (e) => {
  const b = e.target.closest(".row"); if (!b) return;
  const c = COLORS.find((x) => keyOf(x) === b.dataset.k); if (c) setColor(c);
  $("list").querySelectorAll(".row").forEach((x) => x.classList.toggle("on", x === b));
};
$("colorBtn").onclick = () => { $("sheet").hidden = false; list(); $("list").scrollTop = 0; };
$("done").onclick = () => { $("sheet").hidden = true; $("search").blur(); };
