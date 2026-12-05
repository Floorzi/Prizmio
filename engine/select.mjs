// Turning a tap into an exact wall selection.
//
// Three sources of evidence, each good at something the others are bad at:
//   1. SAM 2.1's mask        knows what an object is (keeps pictures, lamps, TVs out) but is only
//                            256 pixels wide and treats a ceiling the same color as the wall as one thing.
//   2. Depth                 a wall and a ceiling are different flat planes even when they share a
//                            color, so the tapped plane is separated from its neighbours.
//   3. The photo's own color pixel-exact. A painted wall is one color under smoothly changing
//                            light, so a pixel belongs to it if its color matches the wall around it.
//                            This is what stops paint at the exact edge of a frame, and what keeps
//                            a cast shadow (same color, just darker) in the selection.
import { toLinear } from "./color.mjs";

const LUT = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255));
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    let acc = 0; const row = y * w;
    for (let x = -r; x <= r; x++) acc += src[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) { tmp[row + x] = acc * k; acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)]; }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) { out[y * w + x] = acc * k; acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; }
  }
  return out;
}
// bilinear sample of a small float map at full-resolution pixel (x, y)
function sampler(map, mw, mh, width, height) {
  const sx = mw / width, sy = mh / height;
  return (x, y) => {
    const fx = Math.max(0, Math.min(mw - 1, (x + 0.5) * sx - 0.5)), fy = Math.max(0, Math.min(mh - 1, (y + 0.5) * sy - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(mw - 1, x0 + 1), y1 = Math.min(mh - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
    return (map[y0 * mw + x0] * (1 - tx) + map[y0 * mw + x1] * tx) * (1 - ty) + (map[y1 * mw + x0] * (1 - tx) + map[y1 * mw + x1] * tx) * ty;
  };
}

// ---- 2. Planes ----
// Least-squares plane d = a*u + b*v + c through the given pixels of the depth map.
function fitPlane(d, w, idx) {
  let n = 0, su = 0, sv = 0, sd = 0, suu = 0, svv = 0, suv = 0, sud = 0, svd = 0;
  for (const i of idx) { const u = i % w, v = (i / w) | 0, z = d[i]; n++; su += u; sv += v; sd += z; suu += u * u; svv += v * v; suv += u * v; sud += u * z; svd += v * z; }
  if (n < 12) return null;
  const A = [[suu, suv, su], [suv, svv, sv], [su, sv, n]], B = [sud, svd, sd];
  for (let c = 0; c < 3; c++) {
    let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
    if (Math.abs(A[c][c]) < 1e-9) return null;
    for (let r = c + 1; r < 3; r++) { const f = A[r][c] / A[c][c]; for (let k = c; k < 3; k++) A[r][k] -= f * A[c][k]; B[r] -= f * B[c]; }
  }
  const x = [0, 0, 0];
  for (let c = 2; c >= 0; c--) { let s = B[c]; for (let k = c + 1; k < 3; k++) s -= A[c][k] * x[k]; x[c] = s / A[c][c]; }
  return { a: x[0], b: x[1], c: x[2] };
}
const resid = (p, d, w, i) => d[i] - (p.a * (i % w) + p.b * ((i / w) | 0) + p.c);

// Split the selected area into flat planes. Returns, per depth-map pixel, the index of the plane
// it sits on (0 = the tapped one, 1.. = other planes found inside the selection, -1 = none).
// sel: Uint8 at depth resolution, 1 where SAM selected. tap: {x, y} in 0..1.
export function splitPlanes(depth, sel, tap, { maxPlanes = 4 } = {}) {
  const { data: d, width: w, height: h } = depth, n = w * h;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; }
  const tol = 0.02 * (hi - lo), span = Math.max(w, h) / (hi - lo);
  // two planes count as different surfaces only if their slopes differ clearly (a wall against a
  // ceiling does; small waves in the depth of one flat wall do not)
  const different = (p, q) => Math.hypot(p.a - q.a, p.b - q.b) * span > 0.45;
  const grow = (seed, pool) => {
    let p = fitPlane(d, w, seed);
    for (let it = 0; p && it < 6; it++) { const inl = pool.filter((i) => Math.abs(resid(p, d, w, i)) < tol * (it < 3 ? 1.5 : 1)); const q = fitPlane(d, w, inl); if (!q) break; p = q; }
    return p;
  };
  const all = []; for (let i = 0; i < n; i++) if (sel[i]) all.push(i);
  const tu = tap.x * w, tv = tap.y * h, r0 = 0.1 * Math.max(w, h);
  const near = all.filter((i) => Math.hypot((i % w) - tu, ((i / w) | 0) - tv) < r0);
  const planes = [];
  const first = grow(near.length >= 12 ? near : all, all);
  if (!first) return { label: new Int8Array(n).fill(-1), planes };
  planes.push(first);
  // other planes: fit on what the planes so far explain badly, largest patch first
  let rest = all.filter((i) => Math.abs(resid(first, d, w, i)) >= tol);
  while (planes.length < maxPlanes && rest.length > 0.03 * all.length) {
    // seed from a compact patch: the pixels nearest the centroid of the remainder
    let cu = 0, cv = 0; for (const i of rest) { cu += i % w; cv += (i / w) | 0; } cu /= rest.length; cv /= rest.length;
    const seed = rest.slice().sort((p, q) => Math.hypot((p % w) - cu, ((p / w) | 0) - cv) - Math.hypot((q % w) - cu, ((q / w) | 0) - cv)).slice(0, Math.max(40, rest.length >> 3));
    const p = grow(seed, rest);
    if (!p) break;
    const before = rest.length;
    rest = rest.filter((i) => Math.abs(resid(p, d, w, i)) >= tol);
    if (before - rest.length < 0.02 * all.length) break;
    if (planes.every((q) => different(p, q))) planes.push(p);
  }
  // every pixel goes to the plane it fits best, so the boundary lands on the crease itself
  const label = new Int8Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    // with a single plane there is nothing to separate: keep the whole selection
    let best = planes.length === 1 ? 0 : -1, bd = Infinity;
    if (planes.length > 1) for (let k = 0; k < planes.length; k++) { const r = Math.abs(resid(planes[k], d, w, i)); if (r < bd) { bd = r; best = k; } }
    label[i] = best;
  }
  return { label, planes, width: w, height: h };
}

// ---- 3. Color ----
// How well each pixel's color matches the wall around it, 0..1, at full resolution.
// core: Uint8 (1 = certainly wall), used to learn the wall's color and how it drifts with the light.
export function wallLikeness(rgba, width, height, core, R = Math.max(8, Math.round(Math.max(width, height) / 14))) {
  const n = width * height, E = 0.012;
  const c1 = new Float32Array(n), c2 = new Float32Array(n), ly = new Float32Array(n);
  {
    // light denoise first: color noise in a dim photo would otherwise look like "not wall"
    const ch = [0, 1, 2].map((c) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = LUT[rgba[i * 4 + c]]; return boxBlur(a, width, height, 2); });
    for (let i = 0; i < n; i++) {
      const r = ch[0][i] + E, g = ch[1][i] + E, b = ch[2][i] + E;
      c1[i] = Math.log(r / g); c2[i] = Math.log(b / g); ly[i] = Math.log(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
    }
  }
  // the wall's color as a smooth field (it drifts warmer near a lamp, bluer near a window)
  const wgt = new Float32Array(n); let m1 = 0, m2 = 0, my = 0, cn = 0;
  for (let i = 0; i < n; i++) if (core[i]) { wgt[i] = 1; m1 += c1[i]; m2 += c2[i]; my += ly[i]; cn++; }
  if (!cn) return { like: new Float32Array(n), hue: new Float32Array(n), dy: new Float32Array(n) };
  m1 /= cn; m2 /= cn; my /= cn;
  const field = (src) => {
    const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = core[i] ? src[i] : 0;
    return boxBlur(boxBlur(a, width, height, R), width, height, R);
  };
  const W = boxBlur(boxBlur(wgt, width, height, R), width, height, R), F1 = field(c1), F2 = field(c2), FY = field(ly);
  const dc = new Float32Array(n), dy = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = W[i], t = Math.min(1, k / 0.05); // far from any known wall, fall back to the wall's average
    const f1 = t * (k > 1e-6 ? F1[i] / k : m1) + (1 - t) * m1, f2 = t * (k > 1e-6 ? F2[i] / k : m2) + (1 - t) * m2, fy = t * (k > 1e-6 ? FY[i] / k : my) + (1 - t) * my;
    dc[i] = Math.hypot(c1[i] - f1, c2[i] - f2); dy[i] = ly[i] - fy;
  }
  // how much the wall's own color wanders (noise, texture): everything is judged against that
  const sample = []; const stride = Math.max(1, Math.floor(cn / 20000)); let q = 0;
  for (let i = 0; i < n; i++) if (core[i] && q++ % stride === 0) sample.push(dc[i]);
  sample.sort((a, b) => a - b);
  const sigma = Math.max(0.05, 2 * sample[Math.floor(sample.length * 0.9)]);
  // hue: does the color match, ignoring brightness. like: hue, and brightness anywhere from deep
  // shadow (a fifth as bright) to a little brighter than the lit wall.
  const hue = new Float32Array(n), like = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    hue[i] = Math.exp(-((dc[i] / sigma) ** 2));
    like[i] = hue[i] * sstep(-2.1, -1.5, dy[i]) * (1 - sstep(0.3, 0.55, dy[i]));
  }
  return { like, hue, dy, sigma };
}

// ---- Putting it together ----
// rgba/width/height: the photo. sam: { logits, width, height } from the segmenter.
// depth: { data, width, height } from estimateDepth (or null to skip the plane step). tap: {x,y} 0..1.
// Returns Uint8 coverage 0..255 at full resolution.
export function selectWall({ rgba, width, height, sam, depth, tap, debug }) {
  const n = width * height;
  const S = sampler(sam.logits, sam.width, sam.height, width, height);
  // SAM selection, restricted to the tapped plane
  let onPlane = null;
  if (depth) {
    const dw = depth.width, dh = depth.height, sel = new Uint8Array(dw * dh);
    const Sd = sampler(sam.logits, sam.width, sam.height, dw, dh);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) sel[y * dw + x] = Sd(x, y) > 0 ? 1 : 0;
    const sp = splitPlanes(depth, sel, tap);
    if (sp.planes.length) {
      const lab = new Float32Array(dw * dh); for (let i = 0; i < lab.length; i++) lab[i] = sp.label[i] === 0 ? 1 : 0;
      onPlane = sampler(boxBlur(lab, dw, dh, 1), dw, dh, width, height);
      if (debug) { debug.planes = sp.planes.length; debug.label = sp.label; debug.dw = dw; debug.dh = dh; }
    }
  }
  const prior = new Float32Array(n);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) prior[y * width + x] = S(x, y) > 0 && (!onPlane || onPlane(x, y) > 0.5) ? 1 : 0;
  keepMain(prior, width, height, tap);
  // certain interior, and the band around its edge where the photo's color decides
  const r = Math.max(4, Math.round(Math.max(width, height) / 130));
  const soft = boxBlur(prior, width, height, r);
  const core = new Uint8Array(n);
  for (let i = 0; i < n; i++) core[i] = soft[i] > 0.985 ? 1 : 0;
  // two views of "the wall's color": across the whole wall (for finding shadows), and right next to
  // each edge pixel (for the exact edge: a sun patch or a dim corner is judged against the wall
  // beside it, not against the wall's average)
  const { like, dy } = wallLikeness(rgba, width, height, core);
  const near = wallLikeness(rgba, width, height, core, 3 * r);
  // shadows the model left out: same color, darker, on the same plane, touching the selection
  const GROW_LOGIT = 1e9; // color-only growth is off: it leaked onto TVs and ceilings. missedSpots + the model handle it.
  const q = 4, gw = Math.ceil(width / q), gh = Math.ceil(height / q), ok = new Uint8Array(gw * gh), seen = new Uint8Array(gw * gh), stack = [];
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const x = Math.min(width - 1, gx * q + (q >> 1)), y = Math.min(height - 1, gy * q + (q >> 1)), i = y * width + x, j = gy * gw + gx;
    const plane = !onPlane || onPlane(x, y) > 0.5;
    if (core[i]) { seen[j] = 1; stack.push(j); } else if (plane && S(x, y) > GROW_LOGIT && ((like[i] > 0.6 && dy[i] < -0.12) || near.like[i] > 0.85)) ok[j] = 1;
  }
  while (stack.length) {
    const j = stack.pop(), gx = j % gw, gy = (j / gw) | 0;
    for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = gx + ax, y = gy + ay; if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
      const k = y * gw + x; if (!seen[k] && ok[k]) { seen[k] = 1; stack.push(k); }
    }
  }
  const out = new Float32Array(n);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, grown = seen[((y / q) | 0) * gw + ((x / q) | 0)];
    if (core[i]) out[i] = 1;                                       // inside: the model and the plane agree
    else if (soft[i] > 0.015) { const thr = 0.75 - 0.65 * sstep(0.2, 0.8, soft[i]); out[i] = Math.max(sstep(thr - 0.1, thr + 0.1, near.like[i]), grown ? sstep(0.3, 0.7, like[i]) : 0); }   // edge band: the photo's color decides, pixel by pixel
    else if (grown) out[i] = sstep(0.3, 0.7, like[i]);                // shadows the model left out
  }
  const sm = boxBlur(out, width, height, 1), cov = new Uint8Array(n);
  for (let i = 0; i < n; i++) cov[i] = Math.round(255 * sstep(0.2, 0.8, sm[i]));
  if (debug) { debug.like = like; debug.prior = prior; debug.cov = cov; }
  return cov;
}

// Drop stray pieces of the model's mask: keep the piece under the tap and any other piece at least
// a fifth its size (a wall cut in two by a tall cabinet), not blobs on a TV or the ceiling.
function keepMain(prior, width, height, tap) {
  const q = 4, gw = Math.ceil(width / q), gh = Math.ceil(height / q), g = new Int32Array(gw * gh), sizes = [0];
  const on = (j) => prior[Math.min(height - 1, ((j / gw) | 0) * q + 2) * width + Math.min(width - 1, (j % gw) * q + 2)] > 0;
  for (let j = 0; j < gw * gh; j++) {
    if (g[j] || !on(j)) continue;
    const id = sizes.length, st = [j]; g[j] = id; let c = 0;
    while (st.length) { const k = st.pop(), x = k % gw, y = (k / gw) | 0; c++;
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + ax, v = y + ay; if (u < 0 || v < 0 || u >= gw || v >= gh) continue; const m = v * gw + u; if (!g[m] && on(m)) { g[m] = id; st.push(m); } } }
    sizes.push(c);
  }
  let main = g[Math.min(gh - 1, Math.floor(tap.y * gh)) * gw + Math.min(gw - 1, Math.floor(tap.x * gw))];
  if (!main) main = sizes.indexOf(Math.max(...sizes));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const id = g[((y / q) | 0) * gw + ((x / q) | 0)]; if (id && id !== main && sizes[id] < 0.2 * sizes[main]) prior[y * width + x] = 0; }
}

// Spots the model probably missed: areas beside the selection whose color matches the wall
// (a cast shadow, the strip of wall between two frames). Returns up to `max` points {x, y} (0..1),
// biggest area first, each in the middle of its area. The caller re-asks the model with each point
// and keeps the answer only if accepts() agrees.
export function missedSpots({ like, cov, width, height }, max = 4) {
  const q = 4, gw = Math.ceil(width / q), gh = Math.ceil(height / q), n = gw * gh, sel = new Float32Array(n), cand = new Float32Array(n);
  for (let j = 0; j < n; j++) { const i = Math.min(height - 1, ((j / gw) | 0) * q + 2) * width + Math.min(width - 1, (j % gw) * q + 2); sel[j] = cov[i] > 127 ? 1 : 0; cand[j] = !sel[j] && like[i] > 0.7 ? 1 : 0; }
  const R = Math.max(3, Math.round(Math.max(gw, gh) / 16)), nearSel = boxBlur(sel, gw, gh, R), inner = boxBlur(cand, gw, gh, 3);
  const seen = new Uint8Array(n), spots = [];
  for (let j = 0; j < n; j++) {
    if (seen[j] || !cand[j] || nearSel[j] < 0.03) continue;
    const st = [j]; seen[j] = 1; let c = 0, best = j;
    while (st.length) { const k = st.pop(), x = k % gw, y = (k / gw) | 0; c++; if (inner[k] > inner[best]) best = k;
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + ax, v = y + ay; if (u < 0 || v < 0 || u >= gw || v >= gh) continue; const m = v * gw + u; if (!seen[m] && cand[m] && nearSel[m] >= 0.03) { seen[m] = 1; st.push(m); } } }
    if (c >= 0.0012 * n && inner[best] > 0.6) spots.push({ x: ((best % gw) + 0.5) / gw, y: (((best / gw) | 0) + 0.5) / gh, area: c });
  }
  return spots.sort((a, b) => b.area - a.area).slice(0, max);
}
// Is what the model added for a spot really more of the same wall? before/after: model masks.
export function accepts(before, after, like, width, height) {
  const A = sampler(before.logits, before.width, before.height, width, height), B = sampler(after.logits, after.width, after.height, width, height);
  let add = 0, good = 0, base = 0, lost = 0;
  for (let y = 2; y < height; y += 4) for (let x = 2; x < width; x += 4) { const a = A(x, y) > 0, b = B(x, y) > 0; if (a) base++; if (a && !b) lost++; if (b && !a) { add++; if (like[y * width + x] > 0.5) good++; } }
  return add > 0 && good / add > 0.8 && add < 0.35 * base && lost < 0.03 * base;
}
