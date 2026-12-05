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

const LUT = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255));
const HES = +(process.env.HES ?? 0.35);
const POCKET = +(process.env.POCKET ?? 0.006);
const LAMBDA = +(process.env.LAMBDA ?? 0.12), EDGE = +(process.env.EDGE ?? 0.06), ITER = +(process.env.ITER ?? 250), ITER2 = +(process.env.ITER2 ?? 40), WEAK = +(process.env.WEAK ?? 0.2);
const AMB0 = +(process.env.AMB0 ?? 0.35);
const UNSURE = +(process.env.UNSURE ?? -2); // model score below which a pixel is "not this wall"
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
  const hue = new Float32Array(n), like = new Float32Array(n), strict = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // a shadow is lit by different light (sky, bounce) than the lit wall, so its color drifts:
    // the darker the pixel, the more drift is allowed
    hue[i] = Math.exp(-((dc[i] / (sigma * (1 + 1.5 * clamp01(-dy[i])))) ** 2));
    like[i] = hue[i] * sstep(-2.1, -1.5, dy[i]) * (1 - sstep(0.3, 0.55, dy[i]));
    // strict: the same color in about the same light, no allowance for shadow. Used where the model
    // does not vouch for the pixel, so a dark TV cannot pass as "wall in shadow".
    strict[i] = Math.exp(-((dc[i] / sigma) ** 2)) * sstep(-0.7, -0.35, dy[i]) * (1 - sstep(0.3, 0.55, dy[i]));
  }
  return { like, strict, hue, dy, sigma, ly };
}

// Weighted total variation: find u in 0..1 that follows the evidence f (positive = wall) with the
// cheapest boundary, where g prices the boundary per pixel (low on photo edges). Primal-dual
// iteration of Chambolle and Pock (2011). u, px, py are updated in place and can be warm-started.
function tvSolve(u, px, py, f, g, W, H, lambda, iters) {
  const m = W * H, ub = Float32Array.from(u), tau = 0.35, sig = 0.35;
  for (let it = 0; it < iters; it++) {
    for (let y = 0; y < H; y++) for (let x = 0, j = y * W; x < W; x++, j++) {
      let a1 = px[j] + sig * (x < W - 1 ? ub[j + 1] - ub[j] : 0), a2 = py[j] + sig * (y < H - 1 ? ub[j + W] - ub[j] : 0);
      const nrm = Math.hypot(a1, a2) / g[j]; if (nrm > 1) { a1 /= nrm; a2 /= nrm; }
      px[j] = a1; py[j] = a2;
    }
    for (let y = 0; y < H; y++) for (let x = 0, j = y * W; x < W; x++, j++) {
      const div = px[j] - (x > 0 ? px[j - 1] : 0) + py[j] - (y > 0 ? py[j - W] : 0);
      let un = u[j] + tau * (div + lambda * f[j]); un = un < 0 ? 0 : un > 1 ? 1 : un;
      ub[j] = 2 * un - u[j]; u[j] = un;
    }
  }
}

// ---- Putting it together ----
// rgba/width/height: the photo. sam: { logits, width, height } from the segmenter.
// tap: {x, y} 0..1.
// Returns Uint8 coverage 0..255 at full resolution.
export function selectWall({ rgba, width, height, sam, tap, debug }) {
  const n = width * height;
  const S = sampler(sam.logits, sam.width, sam.height, width, height);
  const prior = new Float32Array(n);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) prior[y * width + x] = S(x, y) > 0 ? 1 : 0;
  // certain interior, used to learn the wall's color
  const r = Math.max(4, Math.round(Math.max(width, height) / 130));
  const soft = boxBlur(prior, width, height, r);
  const core = new Uint8Array(n);
  for (let i = 0; i < n; i++) core[i] = soft[i] > 0.985 ? 1 : 0;
  // two views of "the wall's color": across the whole wall, and right next to each pixel (a sun
  // patch or a dim corner is judged against the wall beside it, not against the wall's average)
  const near0 = wallLikeness(rgba, width, height, core), { like, dy } = near0;
  const near = wallLikeness(rgba, width, height, core, 3 * r);
  // Every other pixel: the surer the model is that it is wall, the less the color has to agree.
  // Where the model is sure, only a clearly different color (a frame edge, a cord) is cut out; where
  // it is slightly unsure (the strips between picture frames), the color has to match the wall well;
  // where it says no (a frame, a TV, the ceiling), nothing gets in.
  // Color can only place an edge where the two sides differ. Where what lies just beyond the wall
  // has the wall's own color (a ceiling or a second wall in the same paint), color says nothing, and
  // the model's outline is used as it is: amb is 1 there.
  const amb = new Float32Array(n);
  {
    const oc = new Float32Array(n), ol = new Float32Array(n);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = y * width + x; if (S(x, y) < UNSURE - 0.5) { oc[i] = 1; ol[i] = like[i]; } }
    const bc = boxBlur(oc, width, height, 2 * r), bl = boxBlur(ol, width, height, 2 * r);
    for (let i = 0; i < n; i++) amb[i] = bc[i] > 0.03 ? sstep(AMB0, AMB0 + 0.25, bl[i] / bc[i]) : 0;
  }
  // ---- Evidence: for every pixel, how sure are we it is (+1) or is not (-1) this wall ----
  //  - not the wall's color (a frame, a cord, a TV): no, however sure the model is
  //  - the wall's color and the model says wall: yes. That includes deep shadow, and sun patches
  //  - the wall's color but the model hesitates (strips between frames): yes if the color matches
  //    closely; where color cannot tell (same paint beyond), the model's own line is used
  //  - the wall's color, model says no: a weak no. These are left for the outline step to settle.
  const ev = new Float32Array(n);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    if (core[i]) { ev[i] = 1; continue; }
    const v = S(x, y), sun = sstep(0.2, 0.4, dy[i]) * sstep(1, 2.5, v);
    const wl = Math.max(like[i], near.like[i], sun);
    // the surer the model, the more the color may drift (wall between frames picks up their color)
    if (v > 0) ev[i] = 2 * Math.pow(wl, 1 / (1 + v / 2)) - 1;
    else if (v > UNSURE) {
      const t = sstep(-1.2, -0.2, v), col = 2 * (near.strict[i] * (1 - t) + wl * t) - 1, am = amb[i];
      // a hesitant yes is kept weak, so a real edge nearby (a baseboard in the same color) wins
      ev[i] = (col > 0 ? col * HES : col) * (1 - am) + Math.min(col, v / 2) * am;
    } else ev[i] = wl > 0.5 ? -(WEAK + (1 - WEAK) * sstep(-UNSURE, 5, -v)) : -1;
  }
  // Pockets: a small patch in the wall's color and light that is walled in by other things (the
  // bit of wall showing between three picture frames, the sliver between a frame and the door
  // trim) is wall, even if the model left it out. Anything that reaches the edge of the photo or is
  // large (a ceiling, the next wall) is not a pocket.
  {
    const p = 2, W = Math.ceil(width / p), H = Math.ceil(height / p), m = W * H, seen = new Uint8Array(m), cap = POCKET * m;
    const at = (k) => Math.min(height - 1, ((k / W) | 0) * p) * width + Math.min(width - 1, (k % W) * p);
    const cand = (k) => { const i = at(k); return ev[i] <= 0 && Math.max(like[i], near.like[i]) * sstep(-0.9, -0.6, dy[i]) > 0.5; };
    for (let k0 = 0; k0 < m; k0++) {
      if (seen[k0] || !cand(k0)) continue;
      const st = [k0], cells = []; seen[k0] = 1; let border = false, touch = 0;
      while (st.length) { const k = st.pop(), x = k % W, y = (k / W) | 0; cells.push(k);
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) border = true;
        for (const q of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, y > 0 ? k - W : -1, y < H - 1 ? k + W : -1]) { if (q < 0) continue; if (ev[at(q)] > 0) touch++; else if (!seen[q] && cand(q)) { seen[q] = 1; st.push(q); } } }
      if (border || cells.length > cap || !touch) continue;
      for (const k of cells) { const x0 = (k % W) * p, y0 = ((k / W) | 0) * p; for (let b = 0; b < p; b++) for (let c = 0; c < p; c++) if (x0 + c < width && y0 + b < height) ev[(y0 + b) * width + x0 + c] = HES; }
    }
  }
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
    for (let j = 0; j < m; j++) u[j] = f[j] > 0 ? 1 : 0;
    tvSolve(u, px, py, f, g, W, H, LAMBDA, ITER);
    // Pieces not joined to the tapped wall stay only if the model itself is sure of them (wall seen
    // through the gap beside a lamp); pieces that got in on color alone are dropped.
    const lab = new Int32Array(m), sizes = [0], sure = [0];
    for (let k0 = 0; k0 < m; k0++) {
      if (lab[k0] || u[k0] <= 0.5) continue;
      const id = sizes.length, st = [k0]; lab[k0] = id; let cnt = 0, c1 = 0;
      while (st.length) { const k = st.pop(), x = k % W, y = (k / W) | 0; cnt++; if (S(x * p, y * p) > 0.5) c1++;
        if (x > 0 && !lab[k - 1] && u[k - 1] > 0.5) { lab[k - 1] = id; st.push(k - 1); } if (x < W - 1 && !lab[k + 1] && u[k + 1] > 0.5) { lab[k + 1] = id; st.push(k + 1); }
        if (y > 0 && !lab[k - W] && u[k - W] > 0.5) { lab[k - W] = id; st.push(k - W); } if (y < H - 1 && !lab[k + W] && u[k + W] > 0.5) { lab[k + W] = id; st.push(k + W); } }
      sizes.push(cnt); sure.push(c1);
    }
    const main = sizes.indexOf(Math.max(...sizes)), dead = new Uint8Array(m);
    for (let j = 0; j < m; j++) { const id = lab[j]; if (id && id !== main && (sure[id] < 0.5 * sizes[id] || sizes[id] < 30)) { u[j] = 0; dead[j] = 1; } }
    // Same problem again at full size, starting from the half-size answer, so the outline lands on
    // the exact pixel and comes out smooth instead of stair-stepped.
    const gf = new Float32Array(n), pxf = new Float32Array(n), pyf = new Float32Array(n), e2 = (EDGE / 1.5) ** 2;
    const ch = (i, k) => Math.max(Math.abs(rgba[i * 4] - rgba[k * 4]), Math.abs(rgba[i * 4 + 1] - rgba[k * 4 + 1]), Math.abs(rgba[i * 4 + 2] - rgba[k * 4 + 2])) / 255;
    for (let y = 0; y < height; y++) {
      const fy = Math.max(0, Math.min(H - 1, (y + 0.5) / p - 0.5)), y0 = Math.floor(fy), y1 = Math.min(H - 1, y0 + 1), ty = fy - y0;
      for (let x = 0; x < width; x++) {
        const fx = Math.max(0, Math.min(W - 1, (x + 0.5) / p - 0.5)), x0 = Math.floor(fx), x1 = Math.min(W - 1, x0 + 1), tx = fx - x0, i = y * width + x, j = ((y / p) | 0) * W + ((x / p) | 0);
        out[i] = (u[y0 * W + x0] * (1 - tx) + u[y0 * W + x1] * tx) * (1 - ty) + (u[y1 * W + x0] * (1 - tx) + u[y1 * W + x1] * tx) * ty;
        const dx = x < width - 1 ? ch(i, i + 1) : 0, dv = y < height - 1 ? ch(i, i + width) : 0;
        gf[i] = Math.max(0.03, Math.exp(-(dx * dx + dv * dv) / e2)); pxf[i] = px[j]; pyf[i] = py[j];
        if (dead[j]) ev[i] = -1;
      }
    }
    tvSolve(out, pxf, pyf, ev, gf, width, height, LAMBDA / 2, ITER2);
    if (debug) debug.ev = ev;
  }
  {
    const d = Float32Array.from(out);
    for (let y = 1; y < height - 1; y++) for (let x = 1, i = y * width + 1; x < width - 1; x++, i++) out[i] = Math.max(d[i], d[i - 1], d[i + 1], d[i - width], d[i + width]);
  }
  const sm = boxBlur(out, width, height, 1), cov = new Uint8Array(n);
  for (let i = 0; i < n; i++) cov[i] = Math.round(255 * sstep(0.25, 0.75, sm[i]));
  if (debug) { debug.like = like; debug.nlike = near.like; debug.amb = amb; debug.S = S; debug.prior = prior; debug.cov = cov; debug.hue = near0.hue; debug.dy = dy; }
  return cov;
}

// The whole tap. seg: from createSegmenter, photo already set. taps: [{x, y, add}] from the user
// (the first one is the wall). Returns { coverage, sam }.
export async function tapSelect({ seg, rgba, width, height, taps, debug = {} }) {
  const sam = (await seg.select([taps[0]]))[0], logits = Float32Array.from(sam.logits);
  for (const t of taps.slice(1)) {
    const m = (await seg.select([{ x: t.x, y: t.y }]))[0].logits;
    if (t.add === false) { for (let i = 0; i < logits.length; i++) if (m[i] > 0) logits[i] = Math.min(logits[i], -m[i] - 2); }
    else for (let i = 0; i < logits.length; i++) logits[i] = Math.max(logits[i], m[i]);
  }
  const merged = { ...sam, logits };
  return { coverage: selectWall({ rgba, width, height, sam: merged, tap: taps[0], debug }), sam: merged };
}
