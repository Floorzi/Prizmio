// Straight wall edges. A wall meets the ceiling, the next wall and the floor along straight lines,
// but SAM 3's mask (288 x 288) follows them only roughly: wavy, with rounded corners, a little
// short of the ceiling. This finds the long, nearly straight runs of the outline, moves each onto
// the straight line in the photo next to it (where the ceiling or corner really is), and rebuilds
// the outline from those lines. Short or curved runs (furniture, a lamp) are left as they are.
//   const cov2 = straighten({ rgba, width, height, coverage, blocked })
// coverage: 0..255 per pixel; blocked (optional): 1 where paint must never go (windows, art...).

const GRAD = new WeakMap();
// work out the photo's edges ahead of the first tap (while SAM 3 is still busy)
export function warmEdges(rgba, W, H) { if (!GRAD.has(rgba)) GRAD.set(rgba, gradient(rgba, W, H)); }
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function straighten({ rgba, width: W, height: H, coverage, blocked, debug }) {
  const S = Math.max(1, Math.round(Math.max(W, H) / 400)), w = Math.ceil(W / S), h = Math.ceil(H / S);
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = coverage[Math.min(H - 1, y * S + (S >> 1)) * W + Math.min(W - 1, x * S + (S >> 1))] > 127 ? 1 : 0;
  if (!GRAD.has(rgba)) GRAD.set(rgba, gradient(rgba, W, H)); // once per photo
  const g = GRAD.get(rgba), diag = Math.hypot(W, H), out = Uint8Array.from(coverage);
  // the painted region (its outline), then each object hole inside it big enough to matter
  const regions = [{ mask: fillHoles(largest(m, w, h), w, h), hole: false }];
  if (!regions[0].mask) return coverage;
  for (const hm of holes(regions[0].mask, m, w, h, (0.002 * w * h) | 0)) regions.push({ mask: hm, hole: true });
  let snapped = 0;
  for (const r of regions) {
    const res = snapRegion(r.mask, w, h, S, g, W, H, diag, r.hole ? 0.03 : 0.08);
    if (!res) continue; snapped += res.count;
    const { pts, lines, reach } = res, band = reach * 1.6, inPoly = insideTest(pts);
    // pixels near a snapped edge follow the new straight outline
    for (const L of lines) {
      if (!L || L.corner) continue;
      // the wall's colour along this edge, from the painted side: new paint only goes on that colour
      const cs = [0, 0, 0], cq = [0, 0, 0]; let cn = 0;
      forBand(W, H, L, band, (i) => { if (out[i] > 200) { for (let c = 0; c < 3; c++) { const v = rgba[i * 4 + c]; cs[c] += v; cq[c] += v * v; } cn++; } });
      const mean = cs.map((v) => v / Math.max(1, cn)), tol = cq.map((v, c) => Math.max(14, 2.5 * Math.sqrt(Math.max(0, v / Math.max(1, cn) - mean[c] * mean[c]))));
      const like = (i) => cn > 30 && [0, 1, 2].every((c) => Math.abs(rgba[i * 4 + c] - mean[c]) < tol[c]);
      forBand(W, H, L, band, (i, x, y) => {
        const ins = inPoly(x + 0.5, y);
        const paint = r.hole ? !ins : ins;
        if (!paint) out[i] = 0;
        else if (out[i] < 128 && !(blocked && blocked[i]) && !r.hole && like(i)) out[i] = 255;
        // an object hole is only ever made cleaner by taking paint away, never by adding it
      });
    }
  }
  if (debug) debug.lines = snapped;
  return out;
}

function snapRegion(mask, w, h, S, g, W, H, diag, minFrac) {
  const outline = trace(mask, w, h);
  if (!outline || outline.length < 12) return null;
  const eps = Math.max(1.2, (0.008 * diag) / S), poly = simplify(outline, eps);
  if (poly.length < 3) return null;
  const minLen = minFrac * diag, reach = Math.max(6, 0.02 * diag), lines = [], n = poly.length;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], ax = a[0] * S, ay = a[1] * S, bx = b[0] * S, by = b[1] * S;
    if (Math.hypot(bx - ax, by - ay) < minLen || !straightRun(outline, a, b, eps * 1.2)) { lines.push(null); continue; }
    // the photo's own line where there is one; otherwise the straight line the outline itself runs
    // along (a soft ceiling edge is still straight), so the edge never wobbles
    const L = fitLine(g, W, H, ax, ay, bx, by, reach) || leastSquares(outline, a, b, S); lines.push(L); if (L) count++;
  }
  if (!count) return null;
  // a short rounded run between two straight edges is a corner SAM 3 rounded off: the two edges
  // simply meet
  const drop = new Set();
  for (let i = 0; i < n; i++) {
    const p = lines[(i - 1 + n) % n], q = lines[(i + 1) % n], a = poly[i], b = poly[(i + 1) % n];
    if (globalThis.process?.env?.PZ_NOCORNER || lines[i] || !p || !q || Math.hypot(b[0] - a[0], b[1] - a[1]) * S > minLen) continue;
    const x = intersect(p, q); if (!x) continue;
    const v = [a[0] * S, a[1] * S]; if (Math.hypot(x[0] - v[0], x[1] - v[1]) > 3 * reach) continue;
    drop.add(i); lines[i] = { corner: x };
  }
  const pts = [];
  for (let i = 0; i < n; i++) {
    let prev = lines[(i - 1 + n) % n], cur = lines[i]; const v = [poly[i][0] * S, poly[i][1] * S];
    if (cur && cur.corner) { pts.push(cur.corner); continue; } // vertex i becomes the corner; i+1 is skipped
    if (prev && prev.corner) continue;
    if (prev && cur) { const p = intersect(prev, cur); pts.push(p && Math.hypot(p[0] - v[0], p[1] - v[1]) < 3 * reach ? p : v); }
    else if (cur) pts.push(project(cur, v));
    else if (prev) pts.push(project(prev, v));
    else pts.push(v);
  }
  return { pts, lines, reach, count };
}
function largest(m, w, h) {
  const lab = new Int32Array(w * h); let best = 0, bestN = 0, cur = 0;
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || lab[s]) continue; cur++; let cnt = 0; const st = [s]; lab[s] = cur;
    while (st.length) { const i = st.pop(); cnt++; const x = i % w; for (const q of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (q >= 0 && q < m.length && m[q] && !lab[q]) { lab[q] = cur; st.push(q); } }
    if (cnt > bestN) { bestN = cnt; best = cur; }
  }
  if (!best) return null;
  const o = new Uint8Array(w * h); for (let i = 0; i < o.length; i++) o[i] = lab[i] === best ? 1 : 0; return o;
}
// background reachable from the border = outside; everything else is inside
function outsideOf(mask, w, h) {
  const out = new Uint8Array(w * h), st = [];
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const i = y * w + x; if (!mask[i] && !out[i]) { out[i] = 1; st.push(i); } }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const i = y * w + x; if (!mask[i] && !out[i]) { out[i] = 1; st.push(i); } }
  while (st.length) { const i = st.pop(), x = i % w; for (const q of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (q >= 0 && q < mask.length && !mask[q] && !out[q]) { out[q] = 1; st.push(q); } }
  return out;
}
function fillHoles(mask, w, h) { if (!mask) return null; const o = outsideOf(mask, w, h), f = new Uint8Array(w * h); for (let i = 0; i < f.length; i++) f[i] = o[i] ? 0 : 1; return f; }
function holes(filled, m, w, h, minN) {
  const lab = new Int32Array(w * h), res = []; let cur = 0;
  for (let s = 0; s < m.length; s++) {
    if (!filled[s] || m[s] || lab[s]) continue; cur++; const cells = [s]; lab[s] = cur;
    for (let k = 0; k < cells.length; k++) { const i = cells[k], x = i % w; for (const q of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (q >= 0 && q < m.length && filled[q] && !m[q] && !lab[q]) { lab[q] = cur; cells.push(q); } }
    if (cells.length >= minN) { const o = new Uint8Array(w * h); for (const i of cells) o[i] = 1; res.push(o); }
  }
  return res;
}
// inside test for a polygon, one row at a time: the row's crossings are worked out once
function insideTest(pts) {
  const rows = new Map(), n = pts.length;
  return (x, y) => {
    let xs = rows.get(y);
    if (!xs) {
      const yc = y + 0.5; xs = [];
      for (let i = 0; i < n; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % n]; if ((y1 <= yc && y2 > yc) || (y2 <= yc && y1 > yc)) xs.push(x1 + ((yc - y1) / (y2 - y1)) * (x2 - x1)); }
      xs.sort((p, q) => p - q); rows.set(y, xs);
    }
    let c = 0; for (const v of xs) { if (v > x) break; c++; }
    return (c & 1) === 1;
  };
}
function pointIn(pts, x, y) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; }
  return c;
}
function forBand(W, H, L, band, fn) {
  const half = L.len * 0.55, nx = -L.dy, ny = L.dx;
  const xs = [L.x - L.dx * half, L.x + L.dx * half], ys = [L.y - L.dy * half, L.y + L.dy * half];
  const x0 = clamp(Math.floor(Math.min(...xs) - band), 0, W - 1), x1 = clamp(Math.ceil(Math.max(...xs) + band), 0, W - 1);
  const y0 = clamp(Math.floor(Math.min(...ys) - band), 0, H - 1), y1 = clamp(Math.ceil(Math.max(...ys) + band), 0, H - 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const rx = x - L.x, ry = y - L.y; if (Math.abs(rx * L.dx + ry * L.dy) <= half && Math.abs(rx * nx + ry * ny) <= band) fn(y * W + x, x, y); }
}

// ----- outline tracing (Moore neighbourhood) of the largest region, after filling its holes
function trace(m, w, h) {
  let start = -1; for (let i = 0; i < m.length; i++) if (m[i]) { start = i; break; }
  if (start < 0) return null;
  const inR = (x, y) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1;
  const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  let x = start % w, y = (start / w) | 0, d = 7; const out = [[x, y]], sx = x, sy = y;
  for (let it = 0; it < 8 * w * h; it++) {
    let found = false;
    for (let k = 0; k < 8; k++) { const dd = (d + 6 + k) % 8, nx = x + dirs[dd][0], ny = y + dirs[dd][1]; if (inR(nx, ny)) { x = nx; y = ny; d = dd; found = true; break; } }
    if (!found || (x === sx && y === sy)) break;
    out.push([x, y]);
  }
  return out;
}
// Douglas-Peucker on a closed outline
function simplify(pts, eps) {
  // split at the two farthest points so the closed loop becomes two open runs
  let far = 0, fd = 0; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > fd) { fd = d; far = i; } }
  const run = (a, b) => { const seg = pts.slice(a, b + 1); return dp(seg, eps).slice(0, -1); };
  const back = pts.slice(far).concat([pts[0]]);
  return [...run(0, far), ...dp(back, eps).slice(0, -1)];
}
function dp(pts, eps) {
  if (pts.length < 3) return pts.slice();
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1], L = Math.hypot(bx - ax, by - ay) || 1;
  let idx = 0, dm = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L; if (d > dm) { dm = d; idx = i; } }
  if (dm <= eps) return [pts[0], pts[pts.length - 1]];
  const l = dp(pts.slice(0, idx + 1), eps), r = dp(pts.slice(idx), eps);
  return l.slice(0, -1).concat(r);
}
function straightRun(outline, a, b, tol) {
  const ia = outline.findIndex((p) => p[0] === a[0] && p[1] === a[1]), ib = outline.findIndex((p) => p[0] === b[0] && p[1] === b[1]);
  if (ia < 0 || ib < 0) return false;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let bad = 0, cnt = 0;
  for (let i = ia; i !== ib; i = (i + 1) % outline.length) { const p = outline[i]; cnt++; if (Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L > tol) bad++; if (cnt > outline.length) break; }
  return cnt > 0 && bad / cnt < 0.1;
}
// brightness gradient (Sobel on a 2-pixel blur)
function gradient(rgba, W, H) {
  const Y = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) Y[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  const B = blur(blur(Y, W, H), W, H), gx = new Float32Array(W * H), gy = new Float32Array(W * H), edge = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    gx[i] = B[i - W + 1] + 2 * B[i + 1] + B[i + W + 1] - B[i - W - 1] - 2 * B[i - 1] - B[i + W - 1];
    gy[i] = B[i + W - 1] + 2 * B[i + W] + B[i + W + 1] - B[i - W - 1] - 2 * B[i - W] - B[i - W + 1];
    edge[i] = Math.hypot(gx[i], gy[i]);
  }
  const sample = []; for (let i = 0; i < edge.length; i += 97) sample.push(edge[i]); sample.sort((a, b) => a - b);
  return { gx, gy, edge, med: sample[sample.length >> 1] || 1, strong: sample[Math.floor(sample.length * 0.97)] || 50 };
}
function blur(a, W, H) {
  const o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, c = 0; for (let k = -1; k <= 1; k++) { const X = x + k; if (X >= 0 && X < W) { s += a[y * W + X]; c++; } } o[y * W + x] = s / c; }
  const p = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, c = 0; for (let k = -1; k <= 1; k++) { const Y = y + k; if (Y >= 0 && Y < H) { s += o[Y * W + x]; c++; } } p[y * W + x] = s / c; }
  return p;
}
// best straight line near segment a-b: shift up to reach, tilt up to 4 degrees, scored by how strong
// and how consistent the brightness step across it is
function fitLine(g, W, H, ax, ay, bx, by, reach) {
  const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy, ny = ux, cx = (ax + bx) / 2, cy = (ay + by) / 2;
  const score = (off, ang) => {
    const c = Math.cos(ang), s = Math.sin(ang), dx = ux * c - uy * s, dy = ux * s + uy * c, px = -dy, py = dx;
    const ox = cx + nx * off, oy = cy + ny * off; let sum = 0, cnt = 0, hits = 0;
    for (let t = -0.45; t <= 0.45; t += 0.9 / 60) {
      const x = Math.round(ox + dx * t * L), y = Math.round(oy + dy * t * L); if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
      const i = y * W + x, v = Math.abs(g.gx[i] * px + g.gy[i] * py); sum += v; cnt++; if (v > 2.5 * g.med) hits++;
    }
    return cnt > 20 ? { v: sum / cnt, hits: hits / cnt } : { v: 0, hits: 0 };
  };
  let best = null;
  for (let ang = -4; ang <= 4; ang += 0.5) for (let off = -reach; off <= reach; off += 1.5) {
    const r = score(off, (ang * Math.PI) / 180); if (r.hits < 0.6) continue;
    const v = r.v * (1 - (0.25 * Math.abs(off)) / reach);
    if (!best || v > best.v) best = { v, off, ang };
  }
  if (!best || best.v < 3 * g.med) return null;
  const a = (best.ang * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), dx = ux * c - uy * s, dy = ux * s + uy * c;
  return { x: cx + nx * best.off, y: cy + ny * best.off, dx, dy, len: L };
}
function leastSquares(outline, a, b, S) {
  const ia = outline.findIndex((p) => p[0] === a[0] && p[1] === a[1]), ib = outline.findIndex((p) => p[0] === b[0] && p[1] === b[1]);
  if (ia < 0 || ib < 0) return null;
  const pts = []; for (let i = ia; i !== ib && pts.length <= outline.length; i = (i + 1) % outline.length) pts.push(outline[i]);
  if (pts.length < 8) return null;
  let mx = 0, my = 0; for (const p of pts) { mx += p[0]; my += p[1]; } mx /= pts.length; my /= pts.length;
  let sxx = 0, syy = 0, sxy = 0; for (const p of pts) { const dx = p[0] - mx, dy = p[1] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), dx = Math.cos(ang), dy = Math.sin(ang);
  return { x: mx * S + S / 2, y: my * S + S / 2, dx, dy, len: Math.hypot(b[0] - a[0], b[1] - a[1]) * S };
}
function intersect(A, B) {
  const den = A.dx * B.dy - A.dy * B.dx; if (Math.abs(den) < 1e-6) return null;
  const t = ((B.x - A.x) * B.dy - (B.y - A.y) * B.dx) / den; return [A.x + A.dx * t, A.y + A.dy * t];
}
function project(A, v) { const t = (v[0] - A.x) * A.dx + (v[1] - A.y) * A.dy; return [A.x + A.dx * t, A.y + A.dy * t]; }
// even-odd scanline fill
function rasterize(pts, W, H) {
  const out = new Uint8Array(W * H), n = pts.length;
  for (let y = 0; y < H; y++) {
    const yc = y + 0.5, xs = [];
    for (let i = 0; i < n; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % n]; if ((y1 <= yc && y2 > yc) || (y2 <= yc && y1 > yc)) xs.push(x1 + ((yc - y1) / (y2 - y1)) * (x2 - x1)); }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = clamp(Math.ceil(xs[k] - 0.5), 0, W); x < clamp(Math.ceil(xs[k + 1] - 0.5), 0, W); x++) out[y * W + x] = 1;
  }
  return out;
}
function markBand(near, W, H, L, band) {
  const half = L.len * 0.55, nx = -L.dy, ny = L.dx;
  const x0 = clamp(Math.floor(Math.min(L.x - L.dx * half, L.x + L.dx * half) - band), 0, W - 1), x1 = clamp(Math.ceil(Math.max(L.x - L.dx * half, L.x + L.dx * half) + band), 0, W - 1);
  const y0 = clamp(Math.floor(Math.min(L.y - L.dy * half, L.y + L.dy * half) - band), 0, H - 1), y1 = clamp(Math.ceil(Math.max(L.y - L.dy * half, L.y + L.dy * half) + band), 0, H - 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const rx = x - L.x, ry = y - L.y; if (Math.abs(rx * L.dx + ry * L.dy) <= half && Math.abs(rx * nx + ry * ny) <= band) near[y * W + x] = 1; }
}
function feather(out, W, H, near) {
  const o = Uint8Array.from(out);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!near[i]) continue; o[i] = (2 * out[i] + out[i - 1] + out[i + 1] + out[i - W] + out[i + W]) / 6; }
  return o;
}
