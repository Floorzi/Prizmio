// Turning a tap into an exact wall selection.
//
// Two sources of evidence, each good at what the other is bad at:
//   1. SAM 2.1's mask         knows what an object is (keeps pictures, lamps, TVs and the ceiling
//                             out, keeps a cast shadow in) but is only 256 cells wide.
//   2. The photo's own color  pixel-exact. A painted wall is one color under smoothly changing light,
//                             so near the model's outline a pixel belongs to the wall if its color
//                             matches the wall beside it. This is what stops paint at the exact edge
//                             of a frame and fills the strips of wall between frames.
// (Depth was tried as a third source, to split wall from ceiling. The model already does that, and
// the extra 100 MB model and half second were not earning their keep, so it was removed.)
import { toLinear } from "./color.mjs";
import { resample, wallAt } from "./walls.mjs";
import { straighten, warmEdges, dropTrim } from "./straighten.mjs";
const ENV = globalThis.process?.env ?? {}; // tuning knobs for the lab scripts; absent in a browser or app

const LUT = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255));
const HES = +(ENV.HES ?? 0.35), LEAN = +(ENV.LEAN ?? -1), TEDGE = +(ENV.TEDGE ?? 0.12), TSURE = +(ENV.TSURE ?? 1);
const POCKET = +(ENV.POCKET ?? 0.006);
const LAMBDA = +(ENV.LAMBDA ?? 0.12), EDGE = +(ENV.EDGE ?? 0.06), ITER = +(ENV.ITER ?? 80), ITER2 = +(ENV.ITER2 ?? 40), WEAK = +(ENV.WEAK ?? 0.2);
const AMB0 = +(ENV.AMB0 ?? 0.35), BAND = +(ENV.PZ_BAND ?? 8), COARSE = +(ENV.COARSE ?? 200), LEVELS = +(ENV.LEVELS ?? 3), ITERC = +(ENV.ITERC ?? 80);
const UNSURE = +(ENV.UNSURE ?? -2); // model score below which a pixel is "not this wall"
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w, first = src[row], last = src[row + w - 1]; let acc = first * (r + 1);
    for (let x = 1; x <= r; x++) acc += src[row + (x < w ? x : w - 1)];
    const a = Math.min(r, w - 1), b = Math.max(a, w - r - 2);
    let x = 0;
    for (; x <= a; x++) { tmp[row + x] = acc * k; acc += (x + r + 1 < w ? src[row + x + r + 1] : last) - first; }
    for (; x <= b; x++) { tmp[row + x] = acc * k; acc += src[row + x + r + 1] - src[row + x - r]; }
    for (; x < w; x++) { tmp[row + x] = acc * k; acc += last - src[row + x - r]; }
  }
  // down the columns, a whole row at a time (keeps memory access in order)
  const acc = new Float64Array(w);
  for (let x = 0; x < w; x++) acc[x] = tmp[x] * (r + 1);
  for (let y = 1; y <= r; y++) { const row = (y < h ? y : h - 1) * w; for (let x = 0; x < w; x++) acc[x] += tmp[row + x]; }
  for (let y = 0; y < h; y++) {
    const o = y * w, add = Math.min(h - 1, y + r + 1) * w, sub = Math.max(0, y - r) * w;
    for (let x = 0; x < w; x++) { out[o + x] = acc[x] * k; acc[x] += tmp[add + x] - tmp[sub + x]; }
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

// ---- 3. Color ----
// How well each pixel's color matches the wall around it, 0..1, at full resolution.
// core: Uint8 (1 = certainly wall), used to learn the wall's color and how it drifts with the light.
// Done once per photo, before any tap: each pixel's color (two log ratios, brightness-free) and
// brightness, lightly denoised (color noise in a dim photo would otherwise look like "not wall").
export function prepare(rgba, width, height) {
  const n = width * height, E = 0.012, c1 = new Float32Array(n), c2 = new Float32Array(n), ly = new Float32Array(n);
  const ch = [0, 1, 2].map((c) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = LUT[rgba[i * 4 + c]]; return boxBlur(a, width, height, 2); });
  for (let i = 0; i < n; i++) {
    const r = ch[0][i] + E, g = ch[1][i] + E, b = ch[2][i] + E;
    c1[i] = Math.log(r / g); c2[i] = Math.log(b / g); ly[i] = Math.log(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  }
  return { c1, c2, ly };
}
function upsample(map, mw, mh, width, height) {
  const out = new Float32Array(width * height), sx = mw / width, sy = mh / height;
  const X0 = new Int32Array(width), X1 = new Int32Array(width), TX = new Float32Array(width);
  for (let x = 0; x < width; x++) { const fx = Math.max(0, Math.min(mw - 1, (x + 0.5) * sx - 0.5)); X0[x] = Math.floor(fx); X1[x] = Math.min(mw - 1, X0[x] + 1); TX[x] = fx - X0[x]; }
  for (let y = 0; y < height; y++) {
    const fy = Math.max(0, Math.min(mh - 1, (y + 0.5) * sy - 0.5)), y0 = Math.floor(fy), y1 = Math.min(mh - 1, y0 + 1), ty = fy - y0, r0 = y0 * mw, r1 = y1 * mw, o = y * width;
    for (let x = 0; x < width; x++) { const t = TX[x], p = map[r0 + X0[x]] * (1 - t) + map[r0 + X1[x]] * t, q = map[r1 + X0[x]] * (1 - t) + map[r1 + X1[x]] * t; out[o + x] = p + (q - p) * ty; }
  }
  return out;
}

// ---- 3. Color ----
// How well each pixel's color matches the wall around it, 0..1, at full resolution.
// core: Uint8 (1 = certainly wall), used to learn the wall's color and how it drifts with the light.
export function wallLikeness(prep, width, height, core, R = Math.max(8, Math.round(Math.max(width, height) / 14)), wantPal = false) {
  const n = width * height, { c1, c2, ly } = prep;
  // the wall's color as a smooth field (it drifts warmer near a lamp, bluer near a window). The
  // field is smooth by construction, so it is built on a coarse grid and stretched back.
  let m1 = 0, m2 = 0, my = 0, cn = 0;
  for (let i = 0; i < n; i++) if (core[i]) { m1 += c1[i]; m2 += c2[i]; my += ly[i]; cn++; }
  if (!cn) { const z = () => new Float32Array(n); return { like: z(), hue: z(), dy: z(), warm: z(), off: z(), litLike: z(), strict: z(), sigma: 1 }; }
  m1 /= cn; m2 /= cn; my /= cn;
  const GQ = 4, gw = Math.ceil(width / GQ), gh = Math.ceil(height / GQ), gm = gw * gh, rq = Math.max(1, Math.round(R / GQ));
  const gW = new Float32Array(gm), g1 = new Float32Array(gm), g2 = new Float32Array(gm), gY = new Float32Array(gm), k = 1 / (GQ * GQ);
  for (let y = 0; y < height; y++) for (let x = 0, i = y * width; x < width; x++, i++) if (core[i]) { const j = ((y / GQ) | 0) * gw + ((x / GQ) | 0); gW[j] += k; g1[j] += c1[i] * k; g2[j] += c2[i] * k; gY[j] += ly[i] * k; }
  const fld = (g) => upsample(boxBlur(boxBlur(g, gw, gh, rq), gw, gh, rq), gw, gh, width, height);
  const W = fld(gW), F1 = fld(g1), F2 = fld(g2), FY = fld(gY);
  const dc = new Float32Array(n), dy = new Float32Array(n), warm = new Float32Array(n), off = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = W[i], t = Math.min(1, k / 0.05); // far from any known wall, fall back to the wall's average
    const f1 = t * (k > 1e-6 ? F1[i] / k : m1) + (1 - t) * m1, f2 = t * (k > 1e-6 ? F2[i] / k : m2) + (1 - t) * m2, fy = t * (k > 1e-6 ? FY[i] / k : my) + (1 - t) * my;
    const e1 = c1[i] - f1, e2 = c2[i] - f2; dc[i] = Math.sqrt(e1 * e1 + e2 * e2); dy[i] = ly[i] - fy;
    // the same paint under warmer or cooler light moves along one line (red up, blue down, or the
    // reverse). warm: how far along that line; off: how far away from it (a different paint).
    warm[i] = (e1 - e2) * Math.SQRT1_2; off[i] = (e1 + e2) * Math.SQRT1_2;
  }
  // how much the wall's own color wanders (noise, texture): everything is judged against that
  const sample = []; const stride = Math.max(1, Math.floor(cn / 20000)); let q = 0;
  for (let i = 0; i < n; i++) if (core[i] && q++ % stride === 0) sample.push(dc[i]);
  sample.sort((a, b) => a - b);
  const sigma = Math.max(0.05, 2 * sample[Math.floor(sample.length * 0.9)]);
  // "too bright to be this wall" is judged against the lit wall, not against the shadow a pixel
  // happens to sit beside (the strip of lit wall between a lamp and its own shadow)
  const lys = []; q = 0; for (let i = 0; i < n; i++) if (core[i] && q++ % stride === 0) lys.push(ly[i]);
  lys.sort((a, b) => a - b); const lit = lys[Math.floor(lys.length * 0.9)];
  const over = (i) => Math.min(dy[i], ly[i] - lit);
  // pal: is this a color the wall has anywhere in the photo (lit, shaded, near the window), at a
  // brightness the wall has somewhere. Used for small patches of wall seen through other things,
  // where the wall right beside them may be in different light.
  const NB = 100, BW = 0.03, hist = new Float32Array(NB * NB), bin = (v) => Math.max(0, Math.min(NB - 1, Math.floor(v / BW) + NB / 2));
  let hn = 0; q = 0; for (let i = 0; i < n; i++) if (core[i] && q++ % stride === 0) { hist[bin(c2[i]) * NB + bin(c1[i])]++; hn++; }
  const pal = new Uint8Array(n), lo = lys[Math.floor(lys.length * 0.02)] - 0.1, hi = lys[Math.floor(lys.length * 0.98)] + 0.1;
  if (wantPal) for (let i = 0; i < n; i++) {
    if (ly[i] < lo || ly[i] > hi) continue;
    const a = bin(c1[i]), b = bin(c2[i]); let c = 0;
    for (let v = Math.max(0, b - 1); v <= Math.min(NB - 1, b + 1); v++) for (let h = Math.max(0, a - 1); h <= Math.min(NB - 1, a + 1); h++) c += hist[v * NB + h];
    if (c > 0.004 * hn) pal[i] = 1;
  }
  // hue: does the color match, ignoring brightness. like: hue, and brightness anywhere from deep
  // shadow (a fifth as bright) to a little brighter than the lit wall.
  const hue = new Float32Array(n), like = new Float32Array(n), strict = new Float32Array(n), litLike = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (core[i]) { hue[i] = like[i] = litLike[i] = strict[i] = 1; continue; } // not read there
    if (dc[i] > 7.5 * sigma) continue; // nowhere near the wall's color: all zero
    // a shadow is lit by different light (sky, bounce) than the lit wall, so its color drifts:
    // the darker the pixel, the more drift is allowed
    hue[i] = Math.exp(-((dc[i] / (sigma * (1 + 1.5 * clamp01(-dy[i])))) ** 2));
    like[i] = hue[i] * sstep(-2.1, -1.5, dy[i]) * (1 - sstep(0.3, 0.55, dy[i]));
    litLike[i] = hue[i] * sstep(-2.1, -1.5, dy[i]) * (1 - sstep(0.3, 0.55, over(i))); // only trusted where the model says wall
    // strict: the same color in about the same light, no allowance for shadow. Used where the model
    // does not vouch for the pixel, so a dark TV cannot pass as "wall in shadow".
    strict[i] = Math.exp(-((dc[i] / sigma) ** 2)) * sstep(-0.7, -0.35, dy[i]) * (1 - sstep(0.3, 0.55, dy[i]));
  }
  return { like, strict, hue, dy, sigma, ly, warm, off, pal, litLike };
}

// Weighted total variation: find u in 0..1 that follows the evidence f (positive = wall) with the
// cheapest boundary, where g prices the boundary per pixel (low on photo edges). Primal-dual
// iteration of Chambolle and Pock (2011). u, px, py are updated in place and can be warm-started.
function tvSolve(u, px, py, f, g, W, H, lambda, iters, act) {
  const m = W * H, U = new Float64Array(u), ub = new Float64Array(u), tau = 0.35, sig = 0.35; // doubles: tiny float32 values are very slow
  // act: the cells still in play (near the outline or with unsure evidence). The rest keep their
  // starting value, which is what makes this fast: most of a photo is plainly wall or plainly not.
  if (!act) { act = new Int32Array(m); for (let j = 0; j < m; j++) act[j] = j; }
  // one guard column and row past the end, so the loop needs no edge tests
  const na = act.length, ig = new Float32Array(na), lf = new Float32Array(na), jr = new Int32Array(na), jd = new Int32Array(na), jl = new Int32Array(na), jt = new Int32Array(na);
  const P = new Float64Array(m + 1), Q = new Float64Array(m + 1); P.set(px); Q.set(py); // slot m stays 0
  for (let k = 0; k < na; k++) { const j = act[k], x = j % W; ig[k] = 1 / g[j]; lf[k] = tau * lambda * f[j]; jr[k] = x < W - 1 ? j + 1 : j; jd[k] = j + W < m ? j + W : j; jl[k] = x > 0 ? j - 1 : m; jt[k] = j >= W ? j - W : m; }
  for (let it = 0; it < iters; it++) {
    for (let k = 0; k < na; k++) {
      const j = act[k], b = ub[j];
      let a1 = P[j] + sig * (ub[jr[k]] - b), a2 = Q[j] + sig * (ub[jd[k]] - b);
      const q = (a1 * a1 + a2 * a2) * ig[k] * ig[k]; if (q > 1) { const r = 1 / Math.sqrt(q); a1 *= r; a2 *= r; }
      P[j] = a1; Q[j] = a2;
    }
    for (let k = 0; k < na; k++) {
      const j = act[k];
      const uo = U[j]; let un = uo + tau * (P[j] - P[jl[k]] + Q[j] - Q[jt[k]]) + lf[k]; un = un < 0 ? 0 : un > 1 ? 1 : un;
      ub[j] = 2 * un - uo; U[j] = un;
    }
  }
  px.set(P.subarray(0, m)); py.set(Q.subarray(0, m)); u.set(U);
}
// Solve the same problem on a grid half as fine (and, while depth lasts, start that one from a
// grid coarser still). f, R, G, B: evidence and color on the W x H grid above.
function coarseSolve(f, R, G, B, W, H, lambda, depth) {
  const W2 = Math.ceil(W / 2), H2 = Math.ceil(H / 2), m = W2 * H2, f2 = new Float32Array(m), c = new Float32Array(m), R2 = new Float32Array(m), G2 = new Float32Array(m), B2 = new Float32Array(m);
  for (let y = 0; y < H; y++) for (let x = 0, j = y * W; x < W; x++, j++) { const k = (y >> 1) * W2 + (x >> 1); f2[k] += f[j]; c[k]++; R2[k] += R[j]; G2[k] += G[j]; B2[k] += B[j]; }
  for (let k = 0; k < m; k++) { const q = 1 / c[k]; f2[k] *= q; R2[k] *= q; G2[k] *= q; B2[k] *= q; }
  const g = new Float32Array(m);
  for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
    const k = y * W2 + x, kx = x < W2 - 1 ? k + 1 : k, ky = y < H2 - 1 ? k + W2 : k;
    const dx = Math.max(Math.abs(R2[kx] - R2[k]), Math.abs(G2[kx] - G2[k]), Math.abs(B2[kx] - B2[k])), dy = Math.max(Math.abs(R2[ky] - R2[k]), Math.abs(G2[ky] - G2[k]), Math.abs(B2[ky] - B2[k]));
    g[k] = Math.max(0.03, Math.exp(-(dx * dx + dy * dy) / (EDGE * EDGE)));
  }
  const u = new Float32Array(m), px = new Float32Array(m), py = new Float32Array(m);
  if (depth > 1 && Math.min(W2, H2) > 60) {
    const d = coarseSolve(f2, R2, G2, B2, W2, H2, lambda * 2, depth - 1);
    for (let y = 0; y < H2; y++) for (let x = 0, j = y * W2; x < W2; x++, j++) { const k = (y >> 1) * d.W + (x >> 1); u[j] = d.u[k] > 0.5 ? 1 : 0; px[j] = d.px[k]; py[j] = d.py[k]; }
    tvSolve(u, px, py, f2, g, W2, H2, lambda, ITERC, activeCells(u, f2, W2, H2, BAND));
  } else { for (let k = 0; k < m; k++) u[k] = f2[k] > 0 ? 1 : 0; tvSolve(u, px, py, f2, g, W2, H2, lambda, COARSE, null); }
  return { u, px, py, W: W2 };
}
// The cells worth solving: within `rad` of where the starting answer changes or the evidence is unsure.
function activeCells(u, f, W, H, rad) {
  const m = W * H, flag = new Float32Array(m);
  for (let j = 0; j < m; j++) flag[j] = (u[j] > 0.02 && u[j] < 0.98) || (f && (u[j] > 0.5) !== (f[j] > 0)) ? 1 : 0;
  for (let y = 0; y < H; y++) for (let x = 0, j = y * W; x < W; x++, j++) { const on = u[j] > 0.5; if ((x < W - 1 && (u[j + 1] > 0.5) !== on) || (y < H - 1 && (u[j + W] > 0.5) !== on)) flag[j] = 1; }
  const near = boxBlur(flag, W, H, rad);
  // Reuse the expired flag buffer instead of growing and copying a JS array.
  const list = new Int32Array(flag.buffer);
  let count = 0;
  for (let j = 0; j < m; j++) if (near[j] > 1e-6) list[count++] = j;
  return list.subarray(0, count);
}

// Pieces of a selection (u > 0.5 on a W x H grid, p photo pixels per cell) that are not joined to
// the largest piece. Returns a mask of the ones to drop: those the model itself is not sure of.
function islands(u, W, H, p, S, keep, width) {
  const m = W * H, lab = new Int32Array(m), sizes = [0], sure = [0], keepAny = [0], dead = new Uint8Array(m);
  for (let k0 = 0; k0 < m; k0++) {
    if (lab[k0] || u[k0] <= 0.5) continue;
    const id = sizes.length, st = [k0]; lab[k0] = id; let cnt = 0, c1 = 0, kk = 0;
    while (st.length) { const k = st.pop(), x = k % W, y = (k / W) | 0; cnt++; if (S(x * p, y * p) > 0.5 || keep[y * p * width + x * p]) c1++; if (keep[y * p * width + x * p]) kk = 1;
      if (x > 0 && !lab[k - 1] && u[k - 1] > 0.5) { lab[k - 1] = id; st.push(k - 1); } if (x < W - 1 && !lab[k + 1] && u[k + 1] > 0.5) { lab[k + 1] = id; st.push(k + 1); }
      if (y > 0 && !lab[k - W] && u[k - W] > 0.5) { lab[k - W] = id; st.push(k - W); } if (y < H - 1 && !lab[k + W] && u[k + W] > 0.5) { lab[k + W] = id; st.push(k + W); } }
    sizes.push(cnt); sure.push(c1); keepAny.push(c1 > 0 && cnt < 30 ? kk : 0);
  }
  const main = sizes.indexOf(Math.max(...sizes));
  for (let j = 0; j < m; j++) { const id = lab[j]; if (id && id !== main && (sure[id] < 0.5 * sizes[id] || sizes[id] < (keepAny[id] ? 3 : 30))) dead[j] = 1; }
  return dead;
}

// The last pixel. Along the outline a photo pixel is a blend of wall and whatever is next to it
// (camera blur, antialiasing). Paint it fully and a light object leaves a bright fringe; leave it
// out and the old wall color leaves a halo. So each pixel within two pixels of the outline gets the
// share of wall it actually contains: where it sits between the wall color just inside and the
// other color just outside. Where the two sides are the same color (wall meeting ceiling in one
// paint) there is nothing to measure and the outline itself is used, softened by a pixel.
function matte(u, rgba, width, height, ev) {
  const n = width * height, bin = new Float32Array(n);
  for (let i = 0; i < n; i++) bin[i] = u[i] > 0.5 ? 1 : 0;
  const near = boxBlur(bin, width, height, 2), soft = boxBlur(bin, width, height, 1), cov = new Uint8Array(n), RAD = 4;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, v = near[i];
    if (v > 0.999) { cov[i] = 255; continue; }
    if (v < 0.001) continue;
    let wr = 0, wg = 0, wb = 0, wn = 0, or = 0, og = 0, ob = 0, on = 0, wR = 0, wG = 0, wB = 0, oR = 0, oG = 0, oB = 0;
    for (let yy = Math.max(0, y - RAD); yy <= Math.min(height - 1, y + RAD); yy++) for (let xx = Math.max(0, x - RAD); xx <= Math.min(width - 1, x + RAD); xx++) {
      const k = yy * width + xx, t = near[k];
      if (t > 0.999) { wr += LUT[rgba[k * 4]]; wg += LUT[rgba[k * 4 + 1]]; wb += LUT[rgba[k * 4 + 2]]; wR += rgba[k * 4]; wG += rgba[k * 4 + 1]; wB += rgba[k * 4 + 2]; wn++; }
      else if (t < 0.001) { or += LUT[rgba[k * 4]]; og += LUT[rgba[k * 4 + 1]]; ob += LUT[rgba[k * 4 + 2]]; oR += rgba[k * 4]; oG += rgba[k * 4 + 1]; oB += rgba[k * 4 + 2]; on++; }
    }
    const fallback = sstep(0.2, 0.7, soft[i]);
    if (wn < 3 || on < 3) { cov[i] = Math.round(255 * fallback); continue; }
    const dr = wr / wn - or / on, dg = wg / wn - og / on, db = wb / wn - ob / on, d2 = dr * dr + dg * dg + db * db;
    const seen = Math.hypot(wR / wn - oR / on, wG / wn - oG / on, wB / wn - oB / on) / 255; // how different the two sides look
    let al = d2 > 1e-9 ? ((LUT[rgba[i * 4]] - or / on) * dr + (LUT[rgba[i * 4 + 1]] - og / on) * dg + (LUT[rgba[i * 4 + 2]] - ob / on) * db) / d2 : fallback;
    al = clamp01((al - 0.1) / 0.8);
    // a pixel that passes as wall on its own color is wall, even if the wall right beside it is
    // in different light (lit wall next to a shadow reads as "halfway to the object" otherwise)
    if (ev && bin[i] && ev[i] > 0) al = Math.max(al, sstep(0.2, 0.7, ev[i]));
    const conf = sstep(0.06, 0.16, seen);
    cov[i] = Math.round(255 * (fallback + (al - fallback) * conf));
  }
  return cov;
}

// The first look, shown the moment the model answers (well under a tenth of the full work): the
// model's own outline with clean edges. selectWall then replaces it with the careful answer.
export function previewWall({ rgba, width, height, sam }) {
  return matte(upsample(sam.logits, sam.width, sam.height, width, height).map((v) => (v > 0 ? 1 : 0)), rgba, width, height, null);
}

// ---- Putting it together ----
// rgba/width/height: the photo. sam: { logits, width, height } from the segmenter.
// tap: {x, y} 0..1.
// Returns Uint8 coverage 0..255 at full resolution.
export function selectWall({ rgba, width, height, sam, tap, debug, added, first, addTaps, prep, objects, fullLogits, fullObjects }) {
  const n = width * height;
  const S = sampler(sam.logits, sam.width, sam.height, width, height);
  const prior = new Float32Array(n);
  // the wall's color is learned from the first tap only: an extra tap may land on something else
  const Sv = fullLogits ?? upsample(sam.logits, sam.width, sam.height, width, height), S0 = first ? upsample(first, sam.width, sam.height, width, height) : Sv;
  for (let i = 0; i < n; i++) prior[i] = S0[i] > 0 ? 1 : 0;
  const T = debug ? (debug.times = {}) : null; let t0 = Date.now(); const lap = (k) => { if (T) { T[k] = Date.now() - t0; t0 = Date.now(); } };
  // certain interior, used to learn the wall's color
  const r = Math.max(4, Math.round(Math.max(width, height) / 130));
  const soft = boxBlur(prior, width, height, r);
  const core = new Uint8Array(n);
  for (let i = 0; i < n; i++) core[i] = soft[i] > 0.985 ? 1 : 0;
  // two views of "the wall's color": across the whole wall, and right next to each pixel (a sun
  // patch or a dim corner is judged against the wall beside it, not against the wall's average)
  prep ??= prepare(rgba, width, height); lap("prepare");
  const near0 = wallLikeness(prep, width, height, core, undefined, !!(added || (addTaps && addTaps.length))), { like, dy } = near0;
  const near = wallLikeness(prep, width, height, core, 3 * r);
  // Every other pixel: the surer the model is that it is wall, the less the color has to agree.
  // Where the model is sure, only a clearly different color (a frame edge, a cord) is cut out; where
  // it is slightly unsure (the strips between picture frames), the color has to match the wall well;
  // where it says no (a frame, a TV, the ceiling), nothing gets in.
  // Color can only place an edge where the two sides differ. Where what lies just beyond the wall
  // has the wall's own color (a ceiling or a second wall in the same paint), color says nothing, and
  lap("color");
  // the model's outline is used as it is: amb is 1 there.
  const amb = new Float32Array(n);
  {
    const oc = new Float32Array(n), ol = new Float32Array(n);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = y * width + x; if (Sv[i] < UNSURE - 0.5) { oc[i] = 1; ol[i] = like[i]; } }
    const bc = boxBlur(oc, width, height, 2 * r), bl = boxBlur(ol, width, height, 2 * r);
    for (let i = 0; i < n; i++) amb[i] = bc[i] > 0.03 ? sstep(AMB0, AMB0 + 0.25, bl[i] / bc[i]) : 0;
  }
  lap("amb");
  // ---- Evidence: for every pixel, how sure are we it is (+1) or is not (-1) this wall ----
  //  - not the wall's color (a frame, a cord, a TV): no, however sure the model is
  //  - the wall's color and the model says wall: yes. That includes deep shadow, and sun patches
  //  - the wall's color but the model hesitates (strips between frames): yes if the color matches
  //    closely; where color cannot tell (same paint beyond), the model's own line is used
  //  - the wall's color, model says no: a weak no. These are left for the outline step to settle.
  const ev = new Float32Array(n), pocket = new Uint8Array(n);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    if (core[i]) { ev[i] = 1; continue; }
    const v = Sv[i];
    // blown out to white (direct sun through a window): the color is gone, so only the model can say
    if (Math.min(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) >= 244) { ev[i] = v > 0 ? 0.6 : v > -1.5 ? HES / 2 : -1; continue; }
    // relit: the wall's own paint under warmer light, darker or much brighter (a sun patch, the glow
    // beside a gilt frame). Brighter and cooler is something else: white trim, a switch plate.
    const wv = near0.warm[i] / near0.sigma, ov = near0.off[i] / near0.sigma;
    let relit = wv <= 0.9 || wv >= 5.5 || dy[i] <= -1.2 || dy[i] >= 2 || near0.warm[i] >= 0.35 ? 0 : Math.exp(-((ov / 2) ** 2)) * sstep(0.9, 1.4, wv) * (1 - sstep(0.25, 0.35, near0.warm[i])) * (1 - sstep(4, 5.5, wv)) * sstep(-1.2, -0.8, dy[i]) * (1 - sstep(1.6, 2, dy[i]));
    // where the model is sure it is wall, a lamp's glow on it may be much brighter and warmer still
    if (v > 1 && !relit && wv > 0.9 && dy[i] > 0 && dy[i] < 4 && near0.warm[i] < 0.6) relit = Math.exp(-((ov / 3) ** 2)) * sstep(1, 2, v);
    const wl = Math.max(like[i], near.like[i], relit, v > -1 ? Math.max(near0.litLike[i], near.litLike[i]) : 0);
    // the surer the model, the more the color may drift (wall between frames picks up their color)
    if (v > 0) ev[i] = 2 * Math.pow(wl, 1 / (1 + v / 2)) - 1;
    else if (v > UNSURE) {
      const t = sstep(-1.2, -0.2, v), col = 2 * (near.strict[i] * (1 - t) + wl * t) - 1, am = amb[i];
      // a hesitant yes is kept weak, so a real edge nearby (a baseboard in the same color) wins
      // and the further the model leans to "no", the weaker it gets, down to a weak no: wall-colored
      // trim (a baseboard in shadow) is exactly "the wall's color, model leaning no". Not where it is
      // clearly darker than the wall beside it: that is a shadow on the wall
      ev[i] = (col > 0 ? col * HES * (1 + (2 * sstep(LEAN - 0.75, LEAN, v) - 2) * sstep(-0.4, -0.25, near.dy[i])) : col) * (1 - am) + Math.min(col, v / 2) * am;
    } else if (relit > 0.5 && dy[i] > 0.15 && v > UNSURE - 1.5 && amb[i] < 0.3) ev[i] = HES * relit * sstep(UNSURE - 1.5, UNSURE - 0.5, v); // sunlit wall the model skipped
    else ev[i] = wl > 0.5 ? -(WEAK + (1 - WEAK) * sstep(-UNSURE, 5, -v)) : -1;
  }
  // Trim in the wall's own color (a baseboard in a dim room): the model hesitates over it, the
  // color says wall, and the only thing setting it apart is the line where it meets the wall. So
  // where hesitant wall-colored area meets sure wall, look across the meeting line: if most of it
  // nearby is a visible step, that area is its own thing and gets a weak no.
  const TW = Math.ceil(width / 2), TH = Math.ceil(height / 2), trim = new Uint8Array(TW * TH);
  if (TEDGE < 1) {
    const W = TW, H = TH, m = W * H, at = (k) => Math.min(height - 1, ((k / W) | 0) * 2) * width + Math.min(width - 1, (k % W) * 2);
    const kind = new Uint8Array(m); // 1 hesitant yes, 2 sure wall
    for (let k = 0; k < m; k++) { const i = at(k); if (ev[i] > 0) kind[k] = core[i] || Sv[i] > TSURE ? 2 : 1; }
    const C = new Float32Array(m), N = new Float32Array(m);
    for (let y = 0; y < H; y++) for (let x = 0, k = y * W; x < W; x++, k++) {
      if (kind[k] !== 1) continue;
      for (let dir = 0; dir < 4; dir++) {
        const dx = dir === 0 ? 1 : dir === 1 ? -1 : 0, dy2 = dir === 2 ? 1 : dir === 3 ? -1 : 0, xq = x + dx, yq = y + dy2;
        if (xq < 0 || yq < 0 || xq >= W || yq >= H) continue;
        if (kind[yq * W + xq] === 0) { // a thin line of something else, then sure wall: also a step
          for (let t = 2; t <= 8; t++) { const xt = x + t * dx, yt = y + t * dy2; if (xt < 0 || yt < 0 || xt >= W || yt >= H) break; const kt = kind[yt * W + xt]; if (kt === 2) { N[k]++; C[k]++; } if (kt) break; }
          continue;
        }
        if (kind[yq * W + xq] !== 2) continue;
        const x3 = x + 3 * dx, y3 = y + 3 * dy2, far = x3 >= 0 && y3 >= 0 && x3 < W && y3 < H && kind[y3 * W + x3] === 2 ? y3 * W + x3 : yq * W + xq;
        const xb = x - dx, yb = y - dy2, back = xb >= 0 && yb >= 0 && xb < W && yb < H && kind[yb * W + xb] === 1 ? yb * W + xb : k;
        const a = at(back), b = at(far); let step = 0;
        for (let c = 0; c < 3; c++) { const u = rgba[a * 4 + c], v = rgba[b * 4 + c]; step = Math.max(step, (u - v) / (u + 16)); } // brighter than the wall only: darker is a shadow on it
        N[k]++; if (step > TEDGE) C[k]++;
      }
    }
    const R = 12, bC = boxBlur(C, W, H, R), bN = boxBlur(N, W, H, R), area = (2 * R + 1) ** 2;
    for (let k = 0; k < m; k++) if (kind[k] === 1 && bN[k] * area >= 6 && bC[k] > 0.6 * bN[k]) trim[k] = 1;
    for (let y = 0; y < height; y++) for (let x = 0, i = y * width; x < width; x++, i++) if (trim[(y >> 1) * TW + (x >> 1)] && ev[i] > 0 && !core[i] && Sv[i] <= TSURE) ev[i] = -HES / 2;
  }
  if (objects) { // things on the wall the model picked out as objects of their own
    const O = fullObjects ?? upsample(objects, sam.width, sam.height, width, height);
    for (let y = 0; y < height; y++) for (let x = 0, i = y * width; x < width; x++, i++) if (O[i] > 0) { ev[i] = -1; trim[(y >> 1) * TW + (x >> 1)] = 1; }
  }
  lap("evidence");
  if (added) {
    const A = upsample(added, sam.width, sam.height, width, height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = y * width + x; if (!near0.pal[i] && Math.hypot(near0.warm[i], near0.off[i]) > 3.3 * near0.sigma) continue; const a = A[i]; if (a > 0) { ev[i] = Math.max(ev[i], HES + (1 - HES) * sstep(0, 3, a)); pocket[i] = 1; } }
  }
  // The spot under an extra tap is painted whatever the model thinks, as long as it is a color this
  // wall could be: everything joined to the tap in about the tapped color (the bit of wall seen
  // through a lamp base, a sliver behind a plant). Tapping an object itself adds nothing.
  for (const t of addTaps || []) {
    const sx = Math.max(1, Math.min(width - 2, Math.round(t.x * width))), sy = Math.max(1, Math.min(height - 2, Math.round(t.y * height)));
    const seed = [0, 0, 0]; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (let c = 0; c < 3; c++) seed[c] += rgba[((sy + b) * width + sx + a) * 4 + c] / 9;
    const ok = (i) => (near0.pal[i] || Math.hypot(near0.warm[i], near0.off[i]) <= 3.3 * near0.sigma) && Math.max(Math.abs(rgba[i * 4] - seed[0]), Math.abs(rgba[i * 4 + 1] - seed[1]), Math.abs(rgba[i * 4 + 2] - seed[2])) < 30;
    const i0 = sy * width + sx; if (!ok(i0)) continue;
    const seen = new Uint8Array(n), st = [i0], cells = []; seen[i0] = 1; const cap = 0.03 * n;
    // only through what is not already surely this wall: the patch the person means is bounded by the
    // wall already painted, not by the far side of the room
    while (st.length && cells.length <= cap) { const i = st.pop(), x = i % width, y = (i / width) | 0; cells.push(i);
      for (const q of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, y < height - 1 ? i + width : -1]) if (q >= 0 && !seen[q] && ev[q] < 0.5 && ok(q)) { seen[q] = 1; st.push(q); } }
    if (cells.length > cap) continue; // ran away: not a bounded patch, leave it to the model
    for (const i of cells) { ev[i] = 1; pocket[i] = 1; }
  }
  // Pockets: a small patch in the wall's color and light that is walled in by other things (the
  // bit of wall showing between three picture frames, the sliver between a frame and the door
  // trim) is wall, even if the model left it out. Anything that reaches the edge of the photo or is
  // large (a ceiling, the next wall) is not a pocket.
  {
    const p = 2, W = Math.ceil(width / p), H = Math.ceil(height / p), m = W * H, seen = new Uint8Array(m), cap = POCKET * m;
    const at = (k) => Math.min(height - 1, ((k / W) | 0) * p) * width + Math.min(width - 1, (k % W) * p);
    const cand = (k) => { const i = at(k); return !trim[k] && ev[i] <= 0 && Math.max(like[i], near.like[i]) * sstep(-0.9, -0.6, dy[i]) > 0.5; };
    for (let k0 = 0; k0 < m; k0++) {
      if (seen[k0] || !cand(k0)) continue;
      const st = [k0], cells = [], steps = []; seen[k0] = 1; let border = false, touch = 0;
      while (st.length) { const k = st.pop(), x = k % W, y = (k / W) | 0; cells.push(k);
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) border = true;
        for (const q of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, y > 0 ? k - W : -1, y < H - 1 ? k + W : -1]) { if (q < 0) continue; if (ev[at(q)] > 0) { touch++;
          // how different the wall just past the meeting line looks from the patch just inside it
          const d = q - k, q2 = q + 2 * d, x2 = (q % W) + 2 * (d === 1 ? 1 : d === -1 ? -1 : 0), a = at(k), b = at(q2 >= 0 && q2 < m && x2 >= 0 && x2 < W && ev[at(q2)] > 0 ? q2 : q);
          steps.push(Math.max((rgba[a * 4] - rgba[b * 4]) / (rgba[a * 4] + 16), (rgba[a * 4 + 1] - rgba[b * 4 + 1]) / (rgba[a * 4 + 1] + 16), (rgba[a * 4 + 2] - rgba[b * 4 + 2]) / (rgba[a * 4 + 2] + 16))); } // brighter than the wall only: darker is a shadow on it
        else if (!seen[q] && cand(q)) { seen[q] = 1; st.push(q); } } }
      if (border || cells.length > cap || !touch) continue;
      // a line all along where the patch meets the wall means it is its own thing in the wall's
      // color (trim, a switch plate), not more wall
      if (steps.length >= 6) { steps.sort((a, b) => a - b); if (steps[steps.length >> 1] > TEDGE) continue; }
      for (const k of cells) { const x0 = (k % W) * p, y0 = ((k / W) | 0) * p; for (let b = 0; b < p; b++) for (let c = 0; c < p; c++) if (x0 + c < width && y0 + b < height) ev[(y0 + b) * width + x0 + c] = HES; }
    }
  }
  lap("pockets");
  // ---- Outline: the cheapest boundary that respects the evidence ----
  // A boundary costs a lot where it crosses plain surface and next to nothing where it follows an
  // edge in the photo, so it settles on frames, trim and furniture, and runs straight and smooth
  // where there is no edge at all (wall meeting ceiling in the same paint). Solved as a weighted
  // total-variation problem (Chambolle and Pock 2011) at half size; plain stencil math, so the same
  // loop runs as a shader on the GPU.
  const out = new Float32Array(n);
  {
    const p = 2, W = Math.ceil(width / p), H = Math.ceil(height / p), m = W * H;
    const f = new Float32Array(m), c = new Float32Array(m), R = new Float32Array(m), G = new Float32Array(m), B = new Float32Array(m);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = y * width + x, j = ((y / p) | 0) * W + ((x / p) | 0); f[j] += ev[i]; c[j]++; R[j] += rgba[i * 4]; G[j] += rgba[i * 4 + 1]; B[j] += rgba[i * 4 + 2]; }
    for (let j = 0; j < m; j++) { f[j] /= c[j]; const k = 1 / (255 * c[j]); R[j] *= k; G[j] *= k; B[j] *= k; }
    const g = new Float32Array(m);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const j = y * W + x, jx = x < W - 1 ? j + 1 : j, jy = y < H - 1 ? j + W : j;
      const dx = Math.max(Math.abs(R[jx] - R[j]), Math.abs(G[jx] - G[j]), Math.abs(B[jx] - B[j])), dyv = Math.max(Math.abs(R[jy] - R[j]), Math.abs(G[jy] - G[j]), Math.abs(B[jy] - B[j]));
      g[j] = Math.max(0.03, Math.exp(-(dx * dx + dyv * dyv) / (EDGE * EDGE)));
    }
    const u = new Float32Array(m), px = new Float32Array(m), py = new Float32Array(m);
    if (!COARSE) for (let j = 0; j < m; j++) u[j] = f[j] > 0 ? 1 : 0;
    else {
      // the big decisions (which regions are in) are settled on coarser grids, where news travels
      // further per step; each finer grid then only has to place the outline
      const c = coarseSolve(f, R, G, B, W, H, LAMBDA * 2, LEVELS - 1);
      for (let y = 0; y < H; y++) for (let x = 0, j = y * W; x < W; x++, j++) { const k = (y >> 1) * c.W + (x >> 1); u[j] = c.u[k] > 0.5 ? 1 : 0; px[j] = c.px[k]; py[j] = c.py[k]; }
      lap("solveCoarse");
    }
    const act = BAND ? activeCells(u, f, W, H, BAND) : null;
    if (debug) debug.active = act ? act.length / m : 1;
    tvSolve(u, px, py, f, g, W, H, LAMBDA, ITER, act);
    lap("solveHalf");
    // Pieces not joined to the tapped wall stay only if the model itself is sure of them (wall seen
    // through the gap beside a lamp); pieces that got in on color alone are dropped.
    const dead = islands(u, W, H, p, S, pocket, width);
    for (let j = 0; j < m; j++) if (dead[j]) u[j] = 0;
    // Same problem again at full size, starting from the half-size answer, so the outline lands on
    // the exact pixel and comes out smooth instead of stair-stepped.
    const gf = new Float32Array(n), pxf = new Float32Array(n), pyf = new Float32Array(n), e2 = (EDGE / 1.5) ** 2;
    const ch = (i, k) => Math.max(Math.abs(rgba[i * 4] - rgba[k * 4]), Math.abs(rgba[i * 4 + 1] - rgba[k * 4 + 1]), Math.abs(rgba[i * 4 + 2] - rgba[k * 4 + 2])) / 255;
    out.set(upsample(u, W, H, width, height));
    let anyDead = false; for (let j = 0; j < m && !anyDead; j++) anyDead = dead[j] === 1;
    if (anyDead) for (let y = 0; y < height; y++) for (let x = 0, i = y * width; x < width; x++, i++) if (dead[((y / p) | 0) * W + ((x / p) | 0)]) ev[i] = -1;
    for (let y = 0; y < height; y++) { const r0 = ((y / p) | 0) * W; for (let x = 0, i = y * width; x < width; x++, i++) { const j = r0 + ((x / p) | 0); pxf[i] = px[j]; pyf[i] = py[j]; } }
    const actF = BAND ? activeCells(out, null, width, height, 5) : Int32Array.from({ length: n }, (_, i) => i);
    for (let k = 0; k < actF.length; k++) {
      const i = actF[k], x = i % width, y = (i / width) | 0, j = ((y / p) | 0) * W + ((x / p) | 0);
      const dx = x < width - 1 ? ch(i, i + 1) : 0, dv = y < height - 1 ? ch(i, i + width) : 0;
      gf[i] = Math.max(0.03, Math.exp(-(dx * dx + dv * dv) / e2));
    }
    lap("prepFull");
    tvSolve(out, pxf, pyf, ev, gf, width, height, LAMBDA / 2, ITER2, actF);
    lap("solveFull");
    // and once more on the final answer
    const u2 = new Float32Array(m); for (let j = 0; j < m; j++) u2[j] = out[Math.min(height - 1, ((j / W) | 0) * p) * width + Math.min(width - 1, (j % W) * p)];
    const dead2 = islands(u2, W, H, p, S, pocket, width);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (dead2[((y / p) | 0) * W + ((x / p) | 0)]) out[y * width + x] = 0;
    if (debug) debug.ev = ev;
  }
  lap("islands");
  const cov = matte(out, rgba, width, height, ev);
  lap("matte");
  if (debug) { debug.pal = near0.pal; debug.addedAt = added ? sampler(added, sam.width, sam.height, width, height) : null; debug.like = like; debug.warm = near0.warm; debug.off = near0.off; debug.sigma = near0.sigma; debug.nlike = near.like; debug.nstrict = near.strict; debug.ndy = near.dy; debug.amb = amb; debug.S = S; debug.prior = prior; debug.cov = cov; debug.hue = near0.hue; debug.dy = dy; }
  return cov;
}

// The whole tap. seg: from createSegmenter, photo already set. taps: [{x, y, add}] from the user
// (the first one is the wall). Returns { coverage, sam }.
// One tap gives one opinion, and the model's outline shifts a little with where the tap lands (a
// baseboard in the wall's own color is in from one spot and out from another). So the same wall is
// asked about from a few more spots, spread across it, and the answers are averaged.
const ASK = +(ENV.ASK ?? 4);
async function consensus(seg, sam, tap) {
  const L = sam.logits, w = sam.width, h = sam.height, n = w * h, cand = [];
  for (let y = 1; y < h; y += 3) for (let x = 1; x < w; x += 3) if (L[y * w + x] > 3) cand.push(y * w + x);
  if (!ASK || cand.length < 20) return L;
  const d = new Float32Array(cand.length).fill(1e9), pts = [], far = (px, py) => { for (let k = 0; k < cand.length; k++) { const dx = (cand[k] % w) - px, dy = ((cand[k] / w) | 0) - py; d[k] = Math.min(d[k], dx * dx + dy * dy); } };
  far(tap.x * w, tap.y * h);
  for (let q = 0; q < ASK; q++) { let b = 0; for (let k = 1; k < cand.length; k++) if (d[k] > d[b]) b = k; if (d[b] < 100) break; pts.push(cand[b]); far(cand[b] % w, (cand[b] / w) | 0); }
  let on = 0; for (let i = 0; i < n; i++) if (L[i] > 0) on++;
  const sum = Float32Array.from(L); let cnt = 1;
  for (const p of pts) {
    let best = null, bi = 0;
    for (const m of await seg.select([{ x: ((p % w) + 0.5) / w, y: (((p / w) | 0) + 0.5) / h }])) { let both = 0, mo = 0; for (let i = 0; i < n; i++) if (m.logits[i] > 0) { mo++; if (L[i] > 0) both++; } const iou = both / (on + mo - both); if (iou > bi) { bi = iou; best = m; } }
    if (bi > 0.75) { for (let i = 0; i < n; i++) sum[i] += best.logits[i]; cnt++; }
  }
  for (let i = 0; i < n; i++) sum[i] /= cnt;
  return sum;
}
// Small things mounted on the wall in the wall's own color (an outlet cover, a switch plate): the
// model's answer for the wall dips over them without quite saying no. Each small dip that is
// ringed by sure wall, and deep enough that the model itself doubts it is wall, is put to the model as its own question; if it comes back as a small object
// of its own, it is not wall. Returns the objects as one score map (positive = object), or null.
const THINGS = +(ENV.THINGS ?? 12);
async function things(seg, sam) {
  const L = sam.logits, w = sam.width, h = sam.height, n = w * h, seen = new Uint8Array(n), dips = [];
  for (let i0 = 0; i0 < n; i0++) {
    if (seen[i0] || L[i0] >= 1.5) continue;
    const st = [i0], cells = []; seen[i0] = 1; let border = false, low = i0;
    while (st.length) { const i = st.pop(), x = i % w, y = (i / w) | 0; cells.push(i); if (L[i] < L[low]) low = i;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
      for (const q of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (q >= 0 && !seen[q] && L[q] < 1.5) { seen[q] = 1; st.push(q); } }
    if (!border && L[low] < 0 && cells.length >= 2 && cells.length <= 0.004 * n) dips.push({ cells, low });
  }
  if (!THINGS || !dips.length) return null;
  dips.sort((a, b) => b.cells.length - a.cells.length);
  let out = null;
  for (const d of dips.slice(0, THINGS)) {
    const ms = await seg.select([{ x: ((d.low % w) + 0.5) / w, y: (((d.low / w) | 0) + 0.5) / h }]); let best = null, ba = 1e9;
    for (const m of ms) { let a = 0, hit = 0; for (let i = 0; i < n; i++) if (m.logits[i] > 0) a++; for (const i of d.cells) if (m.logits[i] > 0) hit++;
      if (m.score > 0.85 && a <= 0.01 * n && a < ba && hit >= 0.5 * d.cells.length) { best = m; ba = a; } }
    if (!best) continue;
    out ??= new Float32Array(n).fill(-9);
    for (let i = 0; i < n; i++) if (best.logits[i] > out[i]) out[i] = best.logits[i];
  }
  return out;
}
// The wall under a tap, found by SAM 3 alone (room = analyseRoom result, worked out once per photo).
// SAM 3's wall mask is coarse (288 x 288), so its edge is then snapped to the photo's real edges.
// No model runs here: a tap costs only the edge snapping.
export function tapSelect3({ room, rgba, width, height, taps, debug = {}, preview = false }) {
  const { width: w, height: h } = room;
  const first = wallAt(room, taps[0]);
  if (!first) return { coverage: new Uint8Array(width * height), found: false };
  const logits = Float32Array.from(first); let added = null;
  for (const t of taps.slice(1)) {
    const m = wallAt(room, t); if (!m) continue;
    if (t.add === false) { for (let i = 0; i < logits.length; i++) if (m[i] > 0) logits[i] = Math.min(logits[i], -m[i] - 2); }
    else { added ??= new Float32Array(logits.length).fill(-9); for (let i = 0; i < logits.length; i++) { logits[i] = Math.max(logits[i], m[i]); added[i] = Math.max(added[i], m[i]); } }
  }
  let objects = null;
  if (room.exclude) {
    objects = Float32Array.from(room.exclude);
    dropUnderTap(objects, w, h, taps[0]);
    for (let i = 0; i < objects.length; i++) if (objects[i] > 0) logits[i] = Math.min(logits[i], -objects[i]);
  }
  // Gaps inside the wall that SAM 3 did not name as anything (a lamp's glow, a sun patch) are left
  // for the colour step to decide: the wall's own paint under other light is painted, a thing is not.
  if (ENV.PZ_GAPS) openGaps(logits, objects, room, w, h);
  const sam = { logits, width: w, height: h };
  if (preview) return { coverage: previewWall({ rgba, width, height, sam }), found: true };
  if (!ENV.PZ_NOSELECT && !PREP.has(rgba)) PREP.set(rgba, prepare(rgba, width, height));
  // Both color refinement and edge protection need these same full-size maps.
  const fullLogits = upsample(logits, w, h, width, height);
  const fullObjects = objects && upsample(objects, w, h, width, height);
  let coverage = ENV.PZ_NOSELECT ? previewWall({ rgba, width, height, sam }) : selectWall({ rgba, width, height, sam, tap: taps[0], debug, added, objects, fullLogits, fullObjects, prep: PREP.get(rgba), first: taps.length > 1 ? first : null, addTaps: taps.slice(1).filter((t) => t.add !== false) });
  let blocked = null;
  if (fullObjects) {
    blocked = new Uint8Array(width * height);
    for (let i = 0; i < blocked.length; i++) if (fullObjects[i] > -1) blocked[i] = 1;
  }
  if (!ENV.PZ_NOSHADE) coverage = growShade({ rgba, width, height, coverage, Sv: fullLogits, blocked });
  if (!ENV.PZ_NOSTRAIGHT) coverage = straighten({ rgba, width, height, coverage, blocked, debug });
  if (!ENV.PZ_NOTRIM) coverage = dropTrim({ rgba, width, height, coverage, debug });
  return { coverage, found: true };
}
// Wall in shade at the edge of the photo or in a corner: the model trails off ("probably not"), and
// the colour is darker and warmer than the wall's average, so neither says yes. But it carries on
// from painted wall with no line in between, the colour changing only gradually. Grown out from the
// paint at half size, one small colour step at a time, only where the model hesitates rather than
// says no, never over a named object, and never further than the colour of the paint it started from.
function growShade({ rgba, width, height, coverage, Sv, blocked }) {
  const p = 2, W = Math.ceil(width / p), H = Math.ceil(height / p), m = W * H, col = new Float32Array(m * 3), v = new Float32Array(m), cov = new Uint8Array(m), blk = new Uint8Array(m);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const j = y * W + x; let c = 0, inC = 0;
    for (let b = 0; b < p; b++) for (let a = 0; a < p; a++) { const X = x * p + a, Y = y * p + b; if (X >= width || Y >= height) continue; const i = Y * width + X; for (let k = 0; k < 3; k++) col[j * 3 + k] += rgba[i * 4 + k]; v[j] += Sv[i]; if (coverage[i] > 127) inC++; if (blocked && blocked[i]) blk[j] = 1; c++; }
    for (let k = 0; k < 3; k++) col[j * 3 + k] /= c; v[j] /= c; cov[j] = inC * 2 > c ? 1 : 0;
  }
  const seed = new Int32Array(m).fill(-1), st = [];
  let wl = 0, wn = 0;
  for (let j = 0; j < m; j++) if (cov[j]) { seed[j] = j; st.push(j); wl += col[j * 3] + col[j * 3 + 1] + col[j * 3 + 2]; wn++; }
  wl /= Math.max(1, wn);
  const STEP = 6, FAR = 40, add = [];
  const d = (a, b) => Math.max(Math.abs(col[a * 3] - col[b * 3]), Math.abs(col[a * 3 + 1] - col[b * 3 + 1]), Math.abs(col[a * 3 + 2] - col[b * 3 + 2]));
  // breadth first, so each new cell is judged against the nearest paint
  for (let h0 = 0; h0 < st.length; h0++) {
    const j = st[h0], x = j % W, y = (j / W) | 0;
    for (const q of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, y > 0 ? j - W : -1, y < H - 1 ? j + W : -1]) {
      if (q < 0 || seed[q] >= 0 || blk[q] || v[q] < -1.5) continue;
      // in shade, not lit: lighter than the wall's usual colour is trim or a ceiling in the sun
      const s = seed[j], lq = col[q * 3] + col[q * 3 + 1] + col[q * 3 + 2];
      if (d(q, j) > STEP || d(q, s) > FAR || lq > wl + 15) continue;
      seed[q] = s; st.push(q); add.push(q);
    }
  }
  if (!add.length || add.length > 0.08 * m) return coverage; // a runaway means it found the ceiling, not a strip
  const out = Uint8Array.from(coverage);
  for (const j of add) { const x0 = (j % W) * p, y0 = ((j / W) | 0) * p; for (let b = 0; b < p; b++) for (let a = 0; a < p; a++) if (x0 + a < width && y0 + b < height) out[(y0 + b) * width + x0 + a] = 255; }
  return out;
}
function openGaps(logits, objects, room, w, h) {
  const n = w * h, out = new Uint8Array(n), st = [];
  // outside = not wall, reachable from the photo's border
  const push = (i) => { if (!out[i] && !(logits[i] > 0)) { out[i] = 1; st.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (st.length) { const i = st.pop(), x = i % w; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < n - w) push(i + w); }
  for (let i = 0; i < n; i++) {
    if (out[i] || logits[i] > 0 || (objects && objects[i] > 0)) continue;
    if (room.walls.some((f) => f.score >= 0.3 && f.logits[i] > 0)) continue; // another wall
    logits[i] = Math.max(logits[i], -0.5);
  }
}
// Everything about a photo a tap needs that does not depend on the tap, done ahead of time.
export function warmPhoto(rgba, width, height) {
  if (!PREP.has(rgba)) PREP.set(rgba, prepare(rgba, width, height));
  warmEdges(rgba, width, height);
}
// Clear the never-paint patch the tap landed in (a combined look-up can mark a whole wall as "door").
function dropUnderTap(ex, w, h, tap) {
  const s = Math.min(h - 1, Math.floor(tap.y * h)) * w + Math.min(w - 1, Math.floor(tap.x * w));
  if (!(ex[s] > 0)) return;
  const st = [s]; ex[s] = -9;
  while (st.length) { const i = st.pop(), x = i % w; for (const q of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (q >= 0 && q < ex.length && ex[q] > 0) { ex[q] = -9; st.push(q); } }
}
const PREP = new WeakMap(); // per photo, so a second tap does not pay for it again
// room: optional analyseRoom() result (engine/walls.mjs). Its exclusions (windows, frames, furniture)
// are never painted, whatever the tap model thinks.
export async function tapSelect({ seg, rgba, width, height, taps, debug = {}, onPreview, room }) {
  const sam0 = (await seg.select([taps[0]]))[0];
  if (onPreview) onPreview(previewWall({ rgba, width, height, sam: sam0 }));
  const sam = { ...sam0, logits: await consensus(seg, sam0, taps[0]) }, logits = Float32Array.from(sam.logits); let added = null;
  let objects = await things(seg, sam);
  if (room?.exclude) {
    const ex = resample(room.exclude, room.width, room.height, sam.width, sam.height);
    dropUnderTap(ex, sam.width, sam.height, taps[0]); // the person tapped it: it is wall, not an object
    objects ??= new Float32Array(ex.length).fill(-9);
    for (let i = 0; i < ex.length; i++) if (ex[i] > 0) { objects[i] = Math.max(objects[i], ex[i]); logits[i] = Math.min(logits[i], -ex[i]); }
  }
  if (debug) debug.objects = objects;
  for (const t of taps.slice(1)) {
    const m = (await seg.select([{ x: t.x, y: t.y }]))[0].logits;
    if (t.add === false) { for (let i = 0; i < logits.length; i++) if (m[i] > 0) logits[i] = Math.min(logits[i], -m[i] - 2); }
    else { added ??= new Float32Array(logits.length).fill(-9); for (let i = 0; i < logits.length; i++) { logits[i] = Math.max(logits[i], m[i]); added[i] = Math.max(added[i], m[i]); } }
  }
  const merged = { ...sam, logits };
  if (!PREP.has(rgba)) PREP.set(rgba, prepare(rgba, width, height));
  return { coverage: selectWall({ rgba, width, height, sam: merged, tap: taps[0], debug, added, objects, prep: PREP.get(rgba), first: taps.length > 1 ? sam.logits : null, addTaps: taps.slice(1).filter((t) => t.add !== false) }), sam: merged };
}
