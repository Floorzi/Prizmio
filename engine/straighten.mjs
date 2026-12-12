// Straight wall edges. A wall meets the ceiling, the next wall and the floor along straight lines,
// but SAM 3's mask (288 x 288) follows them only roughly: wavy, with rounded corners, a little
// short of the ceiling. This finds the long, nearly straight runs of the outline, moves each onto
// the straight line in the photo next to it (where the ceiling or corner really is), and rebuilds
// the outline from those lines. Short or curved runs (furniture, a lamp) are left as they are.
//   const cov2 = straighten({ rgba, width, height, coverage, blocked })
// coverage: 0..255 per pixel; blocked (optional): 1 where paint must never go (windows, art...).

const GRAD = new WeakMap(), ENV_CROWN = !!globalThis.process?.env?.PZ_CROWN;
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
  // other painted patches (a sliver of wall the person added by tapping) are not this outline's
  // business: only paint belonging to the main region (or just outside its cells) is ever taken away
  const own = new Uint8Array(w * h), R0 = regions[0].mask;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (R0[y * w + x]) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < w && Y < h) own[Y * w + X] = 1; }
  const mine = (x, y) => own[Math.min(h - 1, (y / S) | 0) * w + Math.min(w - 1, (x / S) | 0)];
  let snapped = 0;
  for (const r of regions) {
    const res = snapRegion(r.mask, w, h, S, g, W, H, diag, r.hole ? 0.03 : 0.08);
    if (!res) continue; snapped += res.count;
    const { pts, lines, reach } = res, band = reach * 1.6, inPoly = insideTest(pts);
    if (debug && !r.hole) debug.poly = pts.map((p) => p.map(Math.round).join(",")).join(" ");
    // pixels near a snapped edge follow the new straight outline
    for (const L of lines) {
      if (!L || L.corner || L.fixed) continue;
      // the wall's colour along this edge, from the painted side: new paint only goes on that colour
      const cs = [0, 0, 0], cq = [0, 0, 0]; let cn = 0;
      forBand(W, H, L, band, (i) => { if (out[i] > 200) { for (let c = 0; c < 3; c++) { const v = rgba[i * 4 + c]; cs[c] += v; cq[c] += v * v; } cn++; } });
      const mean = cs.map((v) => v / Math.max(1, cn)), tol = cq.map((v, c) => Math.max(14, 2.5 * Math.sqrt(Math.max(0, v / Math.max(1, cn) - mean[c] * mean[c]))));
      const like = (i) => cn > 30 && [0, 1, 2].every((c) => Math.abs(rgba[i * 4 + c] - mean[c]) < tol[c]);
      forBand(W, H, L, band, (i, x, y) => {
        const ins = inPoly(x + 0.5, y);
        const paint = r.hole ? !ins : ins;
        if (!paint) { if (r.hole || mine(x, y)) out[i] = 0; }
        else if (out[i] < 128 && !(blocked && blocked[i]) && !r.hole && like(i)) out[i] = 255;
        // an object hole is only ever made cleaner by taking paint away, never by adding it
      });
    }
  }
  if (debug) debug.lines = snapped;
  return out;
}

// Baseboards and crown molding. Trim is often close to the wall's colour (white trim, a white-ish
// wall), and SAM 3 counts it as wall. What gives it away is where it sits and its edge: a band
// along the bottom (or top) of the painted area, a few percent of the photo tall, with one long
// straight line across the top of it (the shadow line where trim meets wall), lighter or less
// colourful than the wall above. Each such band is taken out of the paint.
export function dropTrim({ rgba, width: W, height: H, coverage, debug }) {
  if (!GRAD.has(rgba)) GRAD.set(rgba, gradient(rgba, W, H));
  const g = GRAD.get(rgba), out = Uint8Array.from(coverage), step = Math.max(1, Math.round(W / 300));
  const hmin = Math.max(3, Math.round(0.006 * H)), hmax = Math.round(0.07 * H), found = [];
  for (const dir of ENV_CROWN ? [1, -1] : [1]) { // 1: baseboard (band below the line), -1: crown (band above it; off: it took lit wall by the ceiling)
    const cand = [];
    for (let x = 2; x < W - 2; x += step) {
      // the painted area's last row in this column (bottom for a baseboard, top for crown)
      let yb = -1;
      if (dir === 1) { for (let y = H - 3; y > H * 0.45; y--) if (out[y * W + x] > 127) { if (out[(y + 1) * W + x] < 128 && out[(y + 2) * W + x] < 128) yb = y; break; } }
      else { for (let y = 2; y < H * 0.4; y++) if (out[y * W + x] > 127) { if (out[(y - 1) * W + x] < 128 && out[(y - 2) * W + x] < 128) yb = y; break; } }
      if (yb < 0) continue;
      // every clear edge across the column inside that reach (the strongest may be a chair's shadow)
      const es = [];
      for (let k = hmin; k <= hmax; k++) {
        const y = yb - dir * k; if (y < 1 || y >= H - 1 || out[y * W + x] < 128) break;
        es.push({ y, e: (Math.abs(g.gy[y * W + x - 1]) + Math.abs(g.gy[y * W + x]) + Math.abs(g.gy[y * W + x + 1])) / 3 });
      }
      for (let k = 0; k < es.length; k++) { const e = es[k].e; if (e > 4 * g.med && (k === 0 || e >= es[k - 1].e) && (k === es.length - 1 || e > es[k + 1].e)) cand.push({ x, y: es[k].y, yb }); }
    }
    if (debug) (debug.trimCand ??= []).push(dir + ":" + cand.length + " " + cand.filter((c, k) => k % 4 === 0).map((c) => c.x + "/" + c.y + "/" + c.yb).join(" "));
    // one straight line through as many of those edges as possible, tilted up to 8 degrees
    const used = new Uint8Array(cand.length);
    for (let round = 0; round < 5; round++) {
      let top = null;
      for (let a = -8; a <= 8; a += 0.5) {
        const t = Math.tan((a * Math.PI) / 180), bins = new Map();
        for (let k = 0; k < cand.length; k++) if (!used[k]) { const b = Math.round((cand[k].y - t * cand[k].x) / 2); for (const q of [b - 1, b, b + 1]) bins.set(q, (bins.get(q) || 0) + (q === b ? 2 : 1)); }
        for (const [b, v] of bins) { const s = v - Math.abs(a) * 0.15; if (!top || s > top.s) top = { s, t, c: b * 2 }; } // level lines win ties
      }
      if (!top) break;
      const all = []; for (let k = 0; k < cand.length; k++) if (!used[k] && Math.abs(cand[k].y - (top.c + top.t * cand[k].x)) <= 2.5) all.push(k);
      if (!all.length) break;
      // the longest unbroken stretch along that line (trim is continuous; scattered hits are not trim)
      let sup = [], run = [all[0]];
      for (let q = 1; q <= all.length; q++) {
        if (q < all.length && cand[all[q]].x - cand[all[q - 1]].x <= 4 * step) run.push(all[q]);
        else { if (run.length > sup.length) sup = run; if (q < all.length) run = [all[q]]; }
      }
      for (const k of sup) used[k] = 1;
      if (debug) (debug.trimCand ??= []).push("round " + round + " t=" + top.t.toFixed(3) + " c=" + top.c + " sup=" + sup.length + " x=" + cand[sup[0]].x + ".." + cand[sup[sup.length - 1]].x);
      if (sup.length * step < 0.05 * W) { if (sup.length < 3) break; continue; }
      // refit through the stretch itself
      { let mx = 0, my = 0; for (const k of sup) { mx += cand[k].x; my += cand[k].y; } mx /= sup.length; my /= sup.length; let sxy = 0, sxx = 0; for (const k of sup) { sxy += (cand[k].x - mx) * (cand[k].y - my); sxx += (cand[k].x - mx) ** 2; } const t = sxx ? sxy / sxx : 0; top = { t, c: my - t * mx }; }
      const x0 = cand[sup[0]].x, x1 = cand[sup[sup.length - 1]].x, inSpan = cand.filter((c) => c.x >= x0 && c.x <= x1).length;
      if (sup.length < 0.6 * inSpan) continue;
      // wall just past the line vs the band: the band has to look like trim, not like more wall
      const ly = (x) => top.c + top.t * x, wall = [0, 0, 0, 0], band = [0, 0, 0, 0];
      for (const k of sup) { const { x, yb } = cand[k], y0 = ly(x);
        for (let d = 3; d < Math.max(6, 0.03 * H); d++) { const y = Math.round(y0 - dir * d); if (y < 0 || y >= H || out[y * W + x] < 128) break; const i = (y * W + x) * 4; wall[0] += rgba[i]; wall[1] += rgba[i + 1]; wall[2] += rgba[i + 2]; wall[3]++; }
        for (let y = Math.round(y0 + dir * 3); dir === 1 ? y <= yb - 1 : y >= yb + 1; y += dir) { const i = (y * W + x) * 4; band[0] += rgba[i]; band[1] += rgba[i + 1]; band[2] += rgba[i + 2]; band[3]++; } }
      if (wall[3] < 20 || band[3] < 10) continue;
      const mw = wall.slice(0, 3).map((v) => v / wall[3]), mb = band.slice(0, 3).map((v) => v / band[3]);
      const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2], sat = (c) => (Math.max(...c) - Math.min(...c)) / (Math.max(...c) + 1);
      const dl = lum(mb) - lum(mw), ds = sat(mb) - sat(mw), dist = Math.hypot(mb[0] - mw[0], mb[1] - mw[1], mb[2] - mw[2]);
      // trim is one even band of constant height with a crisp line on top; lit wall is uneven
      let hs = 0, hq = 0, bl = 0, bq = 0, bn = 0, sharp = 0;
      for (const k of sup) { const { x, yb } = cand[k], y0 = ly(x), hh = dir * (yb - y0); hs += hh; hq += hh * hh;
        for (let y = Math.round(y0 + dir * 3); dir === 1 ? y <= yb - 2 : y >= yb + 2; y += dir) { const i = (y * W + x) * 4, L = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]; bl += L; bq += L * L; bn++; }
        const yi = Math.round(y0), on = Math.abs(g.gy[yi * W + x]), off = (Math.abs(g.gy[(yi - 4 * dir) * W + x] || 0) + Math.abs(g.gy[(yi + 4 * dir) * W + x] || 0)) / 2; sharp += on / (off + g.med); }
      const hm = hs / sup.length, hsd = Math.sqrt(Math.max(0, hq / sup.length - hm * hm)) / H, bsd = bn ? Math.sqrt(Math.max(0, bq / bn - (bl / bn) ** 2)) : 99; sharp /= sup.length;
      const trimLike = dl > 6 && ds < -0.015 && bsd < 14 && hsd < 0.004 && ly((x0 + x1) / 2) > 0.5 * H; // the floor line under trim is as straight as its top
      if (debug) (debug.trim ??= []).push({ dir, H, x0, x1, y: Math.round(ly((x0 + x1) / 2)), n: sup.length, dl: +dl.toFixed(1), ds: +ds.toFixed(3), dist: +dist.toFixed(1), h: +(hm / H).toFixed(3), hsd: +hsd.toFixed(4), bsd: +bsd.toFixed(1), sharp: +sharp.toFixed(2), trimLike });
      if (!trimLike) continue;
      found.push(1);
      // take the band out: every column across the line's run whose painted area ends inside the band
      for (let x = Math.max(0, x0 - step); x <= Math.min(W - 1, x1 + step); x++) {
        const y0 = ly(x);
        for (let k = 0; k <= hmax + 2; k++) {
          const y = Math.round(y0) + dir * k; if (y < 0 || y >= H) break;
          const i = y * W + x; if (out[i] < 128 && k > 1) { // reached the end of the paint: only now is it a band
            for (let q = 0; q < k; q++) { const yy = Math.round(y0) + dir * q, keep = q === 0 ? clamp(dir * (y0 - yy) + 0.5, 0, 1) : 0; out[yy * W + x] = Math.min(out[yy * W + x], Math.round(255 * keep)); }
            break;
          }
          if (out[i] < 128) break; // the paint stops at the line itself: nothing to take
          if (k === hmax + 2) break; // painted all the way: wall continues below, leave it
        }
      }
    }
  }
  return found.length ? out : coverage;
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
    // a run along the photo's own edge is where the picture stops, not a wall edge: never moved
    const onEdge = (u, v) => (u <= 1 && v <= 1) || (u >= w - 2 && v >= w - 2);
    if (onEdge(a[0], b[0]) || (a[1] <= 1 && b[1] <= 1) || (a[1] >= h - 2 && b[1] >= h - 2)) { const L = Math.hypot(bx - ax, by - ay); lines.push({ x: (ax + bx) / 2, y: (ay + by) / 2, dx: (bx - ax) / L, dy: (by - ay) / L, len: L, fixed: true }); continue; }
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
  // A strong vertical edge one decoder cell away can be the frame of a
  // mirror or a door beside the corner. Keep upright fits close to the
  // already refined contour instead of jumping onto the foreground edge.
  // At the photo margin the coarse contour can be clipped. Keep the
  // full search there so a narrow return stays separate from the main wall.
  if (Math.abs(uy) > .9 && Math.min(cx, W - cx) > 2 * reach) {
    reach = Math.min(reach, Math.max(4, 2 * W / 288));
  }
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
