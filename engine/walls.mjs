// Room understanding from EfficientSAM3, done once per photo:
//   walls    every wall SAM 3 found (masks as logits on its 288 x 288 grid)
//   exclude  one map of everything that must never be painted (windows, doors, frames, furniture...)
// A tap then just picks walls from this; the outline is placed exactly by selectWall.
// Each name costs one decoder run (about 3 s on the test laptop), so the list is kept to what goes
// wrong most: windows, doors, art, shelves and furniture against the wall.
// One combined look-up finds all of them at once (one decoder run instead of four)
export const EXCLUDE = ["window. door. picture frame. shelf. curtain. lamp"];
export const MIN_SCORE = 0.3;
// a plain wall SAM 3 is only fairly sure about is still the wall the person tapped: weaker pieces
// are kept, and used only when no sure piece covers the tap
export const WALL_MIN = 0.1;
export const SURFACES = null; // a ceiling/floor look-up made no difference once edges are straightened; saves a decoder run

// s3: from createEsam3, photo already set; or any object with find(name, opts) (the test server
// wraps each look-up so a tap can go first). rgb: the photo at 288 x 288 (RGB), to tell paints apart.
export async function analyseRoom(s3, { exclude = EXCLUDE, onProgress, rgb } = {}) {
  const walls = await s3.find("wall", { minScore: WALL_MIN });
  onProgress?.("wall", walls);
  let ex = null, w = 288, h = 288;
  for (const name of exclude) {
    const found = await s3.find(name, { minScore: MIN_SCORE });
    const sure = walls.filter((f) => f.score >= MIN_SCORE);
    for (const f of found) {
      // a "door" or "curtain" that is mostly a wall SAM 3 is sure of, is that wall (a combined
      // look-up sometimes names a whole plain wall); real objects are holes in the wall pieces
      let a = 0, onWall = 0;
      for (let i = 0; i < f.logits.length; i++) if (f.logits[i] > 0) { a++; if (sure.some((s) => s.logits[i] > 0)) onWall++; }
      if (a > f.logits.length * 0.05 && onWall / a > 0.5) continue; // only a big one: a frame on the wall is a real object
      w = f.width; h = f.height; ex ??= new Float32Array(w * h).fill(-20);
      for (let i = 0; i < ex.length; i++) if (f.logits[i] > ex[i]) ex[i] = f.logits[i];
    }
    onProgress?.(name, found);
  }
  // where SAM 3 is surer it is looking at wall than at the object, it is wall
  if (ex) for (const f of walls) if (f.score >= MIN_SCORE) for (let i = 0; i < ex.length; i++) if (f.logits[i] > ex[i]) ex[i] = -20;
  // the ceiling and floor: where a wall ends at the top and bottom is where these take over
  let surfaces = null;
  if (SURFACES) for (const f of await s3.find(SURFACES, { minScore: MIN_SCORE })) {
    surfaces ??= new Float32Array(f.logits.length).fill(-20);
    for (let i = 0; i < f.logits.length; i++) if (f.logits[i] > surfaces[i]) surfaces[i] = f.logits[i];
  }
  return { walls, exclude: ex, surfaces, rgb: rgb || null, width: walls[0]?.width || w, height: walls[0]?.height || h };
}

// A broad detection can cover several distinct planes. A smaller detection
// is evidence of a separate side only if an upright seam runs through the
// interior of the broad mask. Ignore edges along windows and picture frames.
function sidePlane(piece, whole, W, H, exclude) {
  let area = 0, overlap = 0, rest = 0, sx = 0, rx = 0;
  for (let i = 0; i < whole.length; i++) {
    if (piece[i] > 0) {
      area++;
      if (whole[i] > 0) { overlap++; sx += i % W; }
    } else if (whole[i] > 0) { rest++; rx += i % W; }
  }
  if (overlap < area * .7 || Math.min(overlap, rest) < W * H * .012) return false;
  const delta = sx / overlap - rx / rest;
  if (Math.abs(delta) < W * .17) return false;
  const step = delta < 0 ? 1 : -1;
  const columns = new Uint16Array(W);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 3; x < W - 3; x++) {
      const i = row + x;
      if (piece[i] <= 0 || piece[i + step] > 0 || whole[i] <= 0) continue;
      if (piece[i - 3 * step] <= 0 || whole[i + 3 * step] <= 0) continue;
      if (exclude && (exclude[i] > 0 || exclude[i + 2 * step] > 0)) continue;
      columns[x]++;
      break;
    }
  }
  let count = 0;
  const span = Math.ceil(W * .035);
  for (let x = 0; x < W; x++) {
    count += columns[x];
    if (x >= span) count -= columns[x - span];
    if (count >= .08 * H) return true;
  }
  return false;
}

// Two matching wall sections separated by a narrow dark picture rail.
// Demand aligned spans and a visible separator, so a white ceiling directly
// touching a white wall is never sufficient evidence for a join.
function acrossRail(a, b, rgb, ca, cb, W, H) {
  if (!ca || !cb || ca.some((v, c) => Math.abs(v - cb[c]) > 10)) return false;
  let shared = 0, span = 0, rail = 0;
  const dark = .65 * Math.min(ca[0] + ca[1] + ca[2], cb[0] + cb[1] + cb[2]);
  for (let x = 0; x < W; x++) {
    let a0 = H, a1 = -1, b0 = H, b1 = -1;
    for (let y = 0, i = x; y < H; y++, i += W) {
      if (a[i] > 0) { a0 = Math.min(a0, y); a1 = y; }
      if (b[i] > 0) { b0 = Math.min(b0, y); b1 = y; }
    }
    if (a1 < 0 && b1 < 0) continue;
    span++;
    if (a1 - a0 < .05 * H || b1 - b0 < .05 * H) continue;
    const top = Math.min(a1, b1), bottom = Math.max(a0, b0);
    if (bottom < top - 2 || bottom - top > .06 * H) continue;
    shared++;
    for (let y = Math.max(0, top - 2); y <= Math.min(H - 1, bottom + 2); y++) {
      const i = (y * W + x) * 3;
      if (rgb[i] + rgb[i + 1] + rgb[i + 2] < dark) { rail++; break; }
    }
  }
  return shared >= W * .25 && shared > span * .5 && rail > shared * .8;
}

// The wall under a tap (x, y in 0..1). SAM 3 gives each flat wall its own piece, so a piece that
// touches this one along a corner is the next wall and stays separate. Pieces of this wall that a
// window, door or curtain cut apart are joined back: they touch the same window (or door, curtain)
// and have the same paint. Returns logits on the 288 grid, or null when there is no wall there.
export function wallAt(room, tap) {
  const { walls, width: W, height: H } = room, n = W * H;
  const tx = Math.min(W - 1, Math.floor(tap.x * W)), ty = Math.min(H - 1, Math.floor(tap.y * H));
  let j = ty * W + tx;
  const border = Math.min(tx, ty, W - 1 - tx, H - 1 - ty) < 2;
  const pick = (min, at) => { let best = -1, bv = 0; walls.forEach((f, k) => { if (f.score >= min && f.logits[at] > bv) { bv = f.logits[at]; best = k; } }); return best; };
  let best = pick(MIN_SCORE, j);
  // A weak object-sized detection can win at the edge of a confident
  // wall. Resolve close calls against nearby wall evidence and keep the
  // resolved location for the corner tests as well.
  if (best < 0) {
    const weak = pick(0, j);
    let strength = weak < 0 ? 0 : .5;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = tx + dx, y = ty + dy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const at = y * W + x;
      const k = pick(MIN_SCORE, at);
      if (k < 0 || (weak >= 0 && walls[k].logits[ty * W + tx] < -1)) continue;
      if (walls[k].logits[at] > strength) {
        best = k;
        strength = walls[k].logits[at];
        if (!border) j = at;
      }
    }
    if (best < 0) best = weak;
    // A faint nearby response alone cannot establish which side was tapped.
    if (strength < .5) j = ty * W + tx;
  }
  if (best < 0) return null;
  // At photo borders the outermost decoder cells can be negative even
  // inside a wall. Compare the stronger interior evidence just inside.
  if (W >= 5 && H >= 5 && border) {
    for (let d = 2; d <= Math.min(8, W >> 1, H >> 1) && walls[best].logits[j] < 0.5; d++) {
      const inset = Math.min(H - 1 - d, Math.max(d, ty)) * W + Math.min(W - 1 - d, Math.max(d, tx));
      const inner = pick(MIN_SCORE, inset);
      if (inner >= 0) { best = inner; j = inset; }
    }
  }
  // Pair geometry is fixed for the lifetime of a room, across all taps.
  const sides = room._sides ??= new Map();
  const separate = (a, b) => {
    if (walls[best].logits[j] <= 0) return false;
    const key = a * walls.length + b;
    if (!sides.has(key)) sides.set(key, sidePlane(walls[a].logits, walls[b].logits, W, H, room.exclude));
    return sides.get(key);
  };
  const broad = new Set();
  for (let k = 0; k < walls.length; k++) {
    if (k === best || walls[k].score < MIN_SCORE) continue;
    // The narrower plane can end a cell or two short at a fuzzy edge.
    if (walls[k].logits[j] <= 0 && (walls[k].logits[j] <= -.5 || walls[best].logits[j] >= .6)) continue;
    if (separate(k, best)) { broad.add(best); best = k; }
  }
  for (let k = 0; k < walls.length; k++) {
    if (k !== best && walls[k].score >= MIN_SCORE && separate(best, k)) broad.add(k);
  }
  const out = Float32Array.from(walls[best].logits), inS = (k, i) => walls[k].logits[i] > 0;
  const joined = new Set([best]), add = (k) => { joined.add(k); for (let i = 0; i < n; i++) if (walls[k].logits[i] > out[i]) out[i] = walls[k].logits[i]; };
  // A piece lying mostly on this one is either the same wall found twice (join it), or a wall SAM 3
  // also lumped into this one, like the next wall round a corner: then a line runs between them in
  // the photo (the corner), and that part is cut away.
  const lum = room.rgb ? Float32Array.from({ length: n }, (_, i) => 0.299 * room.rgb[i * 3] + 0.587 * room.rgb[i * 3 + 1] + 0.114 * room.rgb[i * 3 + 2]) : null;
  const carve = [];
  for (let k = 0; k < walls.length; k++) {
    if (joined.has(k) || broad.has(k) || walls[k].score < MIN_SCORE) continue; let mine = 0, both = 0;
    for (let i = 0; i < n; i++) if (inS(k, i)) { mine++; if (inS(best, i)) both++; }
    if (!(mine && both / mine > 0.6)) continue;
    // a bigger piece that also spills well beyond this wall is the room as a whole, not this wall again
    let mineBest = 0; for (let i = 0; i < n; i++) if (inS(best, i)) mineBest++;
    // a bigger piece that spills beyond this wall (the room as a whole) only adds the parts no other
    // wall piece claims: what another piece calls its own is that other wall
    if (mine - both > 0.1 * mineBest) {
      // another wall: a piece reaching well outside both (a piece lying inside them is a bit of this wall)
      const others = walls.map((f, m) => {
        if (m === k || m === best || f.score < MIN_SCORE) return false;
        let a = 0, outside = 0; for (let i = 0; i < n; i++) if (f.logits[i] > 0) { a++; if (!(walls[k].logits[i] > 0) && !(walls[best].logits[i] > 0)) outside++; }
        return a > 0 && outside > 0.4 * a;
      });
      for (let i = 0; i < n; i++) {
        if (!(walls[k].logits[i] > out[i])) continue;
        if (walls.some((f, m) => others[m] && f.logits[i] > 0)) continue;
        out[i] = walls[k].logits[i];
      }
      continue;
    }
    if (walls[k].logits[j] < 0 && (separate(k, best) || (lum && cornerBetween(lum, walls[k].logits, walls[best].logits, W, H, room.exclude)))) carve.push(k); else add(k);
  }
  // pieces cut apart by the same window, door or curtain, in the same paint
  const comp = objectParts(room);
  const eligible = (f, k) => f.score >= MIN_SCORE || k === best;
  const cols = room.rgb ? walls.map((f, k) => eligible(f, k) ? paintOf(room.rgb, f.logits, n) : null) : null;
  if (cols && walls[best].score >= .5) {
    for (let k = 0; k < walls.length; k++) {
      if (joined.has(k) || broad.has(k) || carve.includes(k) || walls[k].score < .5) continue;
      if (acrossRail(walls[best].logits, walls[k].logits, room.rgb, cols[best], cols[k], W, H)) add(k);
    }
  }
  const touches = walls.map((f, k) => eligible(f, k) ? touchedParts(f.logits, comp, W, H) : null);
  for (let grew = !globalThis.process?.env?.PZ_NOBRIDGE; grew; ) {
    grew = false;
    for (let k = 0; k < walls.length; k++) {
      if (joined.has(k) || broad.has(k) || walls[k].score < MIN_SCORE) continue;
      const shared = [...joined].some((m) => [...touches[k].keys()].some((c) => touches[m].has(c) && Math.min(touches[k].get(c), touches[m].get(c)) >= 4));
      if (!shared || carve.includes(k)) continue;
      // pieces that meet each other directly along an upright line are two walls meeting at a corner
      if ([...joined].some((m) => seam(walls[k].logits, walls[m].logits, W, H) >= 15)) continue;
      if (cols && ![...joined].some((m) => samePaint(cols[k], cols[m]))) continue;
      add(k); grew = true;
    }
  }
  // A piece right next to this one with no corner line between them is the same wall in other
  // light (a lamp's glow, a sunlit patch): it joins. Next to it with a straight line between them,
  // it is the next wall.
  if (lum && !globalThis.process?.env?.PZ_NOADJ) for (let grew = true; grew; ) {
    grew = false;
    for (let k = 0; k < walls.length; k++) {
      if (joined.has(k) || broad.has(k) || carve.includes(k) || walls[k].score < MIN_SCORE || walls[k].logits[j] > 0) continue;
      if (seam(walls[k].logits, out, W, H) < 15) { if (globalThis.process?.env?.PZ_DBG) console.log("adj", k, "no seam", seam(walls[k].logits, out, W, H)); continue; }
      // only a patch of light: smaller than the wall and clearly brighter than it
      const pk = cols && cols[k], po = cols && paintOf(room.rgb, out, n);
      if (!pk || !po || !similarPaint(pk, po) || pk[0] + pk[1] + pk[2] < 1.2 * (po[0] + po[1] + po[2])) continue;
      let ak = 0, ao = 0; for (let i = 0; i < n; i++) { if (walls[k].logits[i] > 0) ak++; if (out[i] > 0) ao++; }
      if (ak > 0.3 * ao) continue;
      if (cornerAlong(lum, walls[k].logits, out, W, H, room.exclude)) { if (globalThis.process?.env?.PZ_DBG) console.log("adj", k, "corner line"); continue; }
      add(k); grew = true;
    }
  }
  for (const k of carve) for (let i = 0; i < n; i++) if (walls[k].logits[i] > 0) out[i] = Math.min(out[i], -walls[k].logits[i]);
  if (globalThis.process?.env?.PZ_NOCOMPETE) return out;
  // Where this wall ends: SAM 3's mask is soft at the edges, so the wall is settled against what
  // lies beyond it (the next wall, the ceiling or floor, an object): it reaches out to wherever it
  // is the better answer, and gives way wherever something else is.
  const ex = room.exclude, sf = globalThis.process?.env?.PZ_NOSURF ? null : room.surfaces;
  const rivals = walls.filter((f, k) => !joined.has(k) && !broad.has(k) && f.score >= MIN_SCORE);
  for (let i = 0; i < n; i++) {
    let comp = -20;
    for (const f of rivals) if (f.logits[i] > comp) comp = f.logits[i];
    if (sf && sf[i] > comp) comp = sf[i];
    if (ex && ex[i] > comp) comp = ex[i];
    const p = out[i];
    if (comp >= p) out[i] = Math.min(p, p - comp);
    else if (p > -4 && comp > -2) out[i] = Math.max(p, Math.min(3, (p - comp) / 2)); // only a contested edge, never a hole an object left
  }
  return out;
}
// cells of piece a lying within 3 cells of piece b (two walls meeting at a corner run side by side)
// is there a clear line in the photo along where piece k meets the rest of piece b?
function cornerBetween(lum, k, b, W, H, ex) {
  const g = (i) => { const x = i % W; if (x < 1 || x >= W - 1 || i < W || i >= W * (H - 1)) return 0; return Math.hypot(lum[i + 1] - lum[i - 1], lum[i + W] - lum[i - W]); };
  let es = 0, ec = 0; const inner = [], pts = [];
  for (let i = W; i < W * (H - 1); i++) {
    if (!(b[i] > 0)) continue;
    if (k[i] > 0) { if ([i - 1, i + 1, i - W, i + W].some((q) => b[q] > 0 && !(k[q] > 0))) { es += Math.max(g(i), g(i - 1), g(i + 1), g(i - W), g(i + W)); ec++; pts.push(i); } }
    else if (i % 7 === 0) inner.push(g(i));
  }
  if (ec < 8 || !inner.length) return false;
  // a corner is one long straight line
  let mx = 0, my = 0; for (const i of pts) { mx += i % W; my += (i / W) | 0; } mx /= pts.length; my /= pts.length;
  let sxx = 0, syy = 0, sxy = 0; for (const i of pts) { const dx = (i % W) - mx, dy = ((i / W) | 0) - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const tr = (sxx + syy) / pts.length, det = (sxx * syy - sxy * sxy) / (pts.length * pts.length), l1 = tr / 2 + Math.sqrt(Math.max(0, tr * tr / 4 - det)), l2 = tr / 2 - Math.sqrt(Math.max(0, tr * tr / 4 - det));
  if (Math.sqrt(Math.max(0, l2)) > 0.12 * Math.sqrt(l1) || Math.sqrt(l1) * 3.4 < 0.2 * H) return false;
  // corners stand upright in a photo (a rail or shelf line runs across), and are not a window's edge
  const angle = Math.abs(0.5 * Math.atan2(2 * sxy, sxx - syy)); // 0 = horizontal, pi/2 = vertical
  if (angle < (65 * Math.PI) / 180) return false;
  if (ex) { let byObject = 0; for (const i of pts) { const x = i % W, y = (i / W) | 0; let hit = false; for (let d = -3; d <= 3 && !hit; d++) for (let e = -3; e <= 3 && !hit; e++) { const X = x + e, Y = y + d; if (X >= 0 && Y >= 0 && X < W && Y < H && ex[Y * W + X] > 0) hit = true; } if (hit) byObject++; } if (byObject > 0.4 * pts.length) return false; }
  inner.sort((p, q) => p - q);
  const base = inner[inner.length >> 1];
  return es / ec > 2 * base + 1.5;
}
// a looser paint match: the same paint in quite different light (warmer near a lamp)
function similarPaint(a, b) {
  if (!a || !b) return false; const sa = a[0] + a[1] + a[2] + 1, sb = b[0] + b[1] + b[2] + 1;
  const d = Math.hypot(a[0] / sa - b[0] / sb, a[1] / sa - b[1] / sb, a[2] / sa - b[2] / sb), ratio = sa / sb;
  return d < 0.06 && ratio > 0.4 && ratio < 2.5;
}
// is there a long straight line in the photo where piece k runs alongside region b?
function cornerAlong(lum, k, b, W, H, ex) {
  const g = (i) => { const x = i % W; if (x < 1 || x >= W - 1 || i < W || i >= W * (H - 1)) return 0; return Math.hypot(lum[i + 1] - lum[i - 1], lum[i + W] - lum[i - W]); };
  const pts = []; let es = 0; const inner = [];
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const i = y * W + x;
    if (b[i] > 0 && !(k[i] > 0) && i % 7 === 0) inner.push(g(i));
    if (!(k[i] > 0) || b[i] > 0) continue;
    let near = false; for (let d = -2; d <= 2 && !near; d++) for (let e = -2; e <= 2 && !near; e++) if (b[(y + d) * W + x + e] > 0) near = true;
    if (!near) continue;
    let m = 0; for (let d = -2; d <= 2; d++) for (let e = -2; e <= 2; e++) m = Math.max(m, g((y + d) * W + x + e));
    es += m; pts.push(i);
  }
  if (pts.length < 8 || !inner.length) return true; // too little to tell: keep them apart
  inner.sort((p, q) => p - q);
  if (es / pts.length < 2.5 * inner[inner.length >> 1] + 4) return false; // no line at all: same wall
  let mx = 0, my = 0; for (const i of pts) { mx += i % W; my += (i / W) | 0; } mx /= pts.length; my /= pts.length;
  let sxx = 0, syy = 0, sxy = 0; for (const i of pts) { const dx = (i % W) - mx, dy = ((i / W) | 0) - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const tr = (sxx + syy) / pts.length, det = (sxx * syy - sxy * sxy) / (pts.length * pts.length), r = Math.sqrt(Math.max(0, tr * tr / 4 - det));
  if (Math.sqrt(Math.max(0, tr / 2 - r)) >= 0.15 * Math.sqrt(tr / 2 + r)) return false; // not straight
  const angle = Math.abs(0.5 * Math.atan2(2 * sxy, sxx - syy));
  if (angle < (65 * Math.PI) / 180) return false; // across the wall: a rail or shelf, not a corner
  if (ex) { let byObject = 0; for (const i of pts) { const x = i % W, y = (i / W) | 0; let hit = false; for (let d = -3; d <= 3 && !hit; d++) for (let e = -3; e <= 3 && !hit; e++) { const X = x + e, Y = y + d; if (X >= 0 && Y >= 0 && X < W && Y < H && ex[Y * W + X] > 0) hit = true; } if (hit) byObject++; } if (byObject > 0.4 * pts.length) return false; }
  return true;
}
function seam(a, b, W, H) {
  let c = 0; const R = 3;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!(a[i] > 0) || b[i] > 0) continue;
    let hit = false;
    for (let dy = -R; dy <= R && !hit; dy++) for (let dx = -R; dx <= R && !hit; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H && b[Y * W + X] > 0) hit = true; }
    if (hit) c++;
  }
  return c;
}
// connected never-paint objects (each window, door, curtain) on the 288 grid, labelled 1..n
function objectParts(room) {
  if (room._comp !== undefined) return room._comp;
  const ex = room.exclude; if (!ex) return (room._comp = null);
  const W = room.width, H = room.height, lab = new Int32Array(W * H); let next = 0;
  for (let s = 0; s < lab.length; s++) {
    if (!(ex[s] > 0) || lab[s]) continue; const st = [s]; lab[s] = ++next;
    while (st.length) { const i = st.pop(), x = i % W; for (const q of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (q >= 0 && q < lab.length && ex[q] > 0 && !lab[q]) { lab[q] = next; st.push(q); } }
  }
  return (room._comp = lab);
}
// which objects a wall piece runs up against (within 2 cells), and along how many cells
function touchedParts(logits, comp, W, H) {
  const m = new Map(); if (!comp) return m;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!(logits[i] > 0)) continue;
    let c = 0; for (let dy = -2; dy <= 2 && !c; dy++) for (let dx = -2; dx <= 2 && !c; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) c = comp[Y * W + X]; }
    if (c) m.set(c, (m.get(c) || 0) + 1);
  }
  return m;
}
function paintOf(rgb, logits, n) { let r = 0, g = 0, b = 0, c = 0; for (let i = 0; i < n; i++) if (logits[i] > 1) { r += rgb[i * 3]; g += rgb[i * 3 + 1]; b += rgb[i * 3 + 2]; c++; } return c ? [r / c, g / c, b / c] : null; }
// same paint under different light: the same balance of red, green and blue, brightness may differ
function samePaint(a, b) {
  if (!a || !b) return false; const sa = a[0] + a[1] + a[2] + 1, sb = b[0] + b[1] + b[2] + 1;
  const d = Math.hypot(a[0] / sa - b[0] / sb, a[1] / sa - b[1] / sb, a[2] / sa - b[2] / sb), ratio = sa / sb;
  return d < 0.03 && ratio > 0.5 && ratio < 2;
}

// Resample a logit map from one grid to another (bilinear).
export function resample(src, sw, sh, dw, dh) {
  const out = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const fy = Math.max(0, Math.min(sh - 1, ((y + 0.5) * sh) / dh - 0.5)), y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < dw; x++) {
      const fx = Math.max(0, Math.min(sw - 1, ((x + 0.5) * sw) / dw - 0.5)), x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      out[y * dw + x] = (src[y0 * sw + x0] * (1 - tx) + src[y0 * sw + x1] * tx) * (1 - ty) + (src[y1 * sw + x0] * (1 - tx) + src[y1 * sw + x1] * tx) * ty;
    }
  }
  return out;
}
