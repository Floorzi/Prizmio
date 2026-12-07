// Room understanding from EfficientSAM3, done once per photo:
//   walls    every wall SAM 3 found (masks as logits on its 288 x 288 grid)
//   exclude  one map of everything that must never be painted (windows, doors, frames, furniture...)
// A tap then just picks walls from this; the outline is placed exactly by selectWall.
// Each name costs one decoder run (about 3 s on the test laptop), so the list is kept to what goes
// wrong most: windows, doors, art, shelves and furniture against the wall.
export const EXCLUDE = ["window", "door", "picture frame", "shelf"]; // "furniture" spilled onto the wall behind it; colour already handles furniture
export const MIN_SCORE = 0.3;

// s3: from createEsam3, photo already set; or any object with find(name, opts) (the test server
// wraps each look-up so a tap can go first).
export async function analyseRoom(s3, { exclude = EXCLUDE, onProgress } = {}) {
  const walls = await s3.find("wall", { minScore: MIN_SCORE });
  onProgress?.("wall", walls);
  let ex = null, w = 288, h = 288;
  for (const name of exclude) {
    const found = await s3.find(name, { minScore: MIN_SCORE });
    for (const f of found) {
      w = f.width; h = f.height; ex ??= new Float32Array(w * h).fill(-20);
      for (let i = 0; i < ex.length; i++) if (f.logits[i] > ex[i]) ex[i] = f.logits[i];
    }
    onProgress?.(name, found);
  }
  // where SAM 3 is surer it is looking at wall than at the object, it is wall (a "furniture" match
  // often spills onto the wall behind the furniture)
  if (ex) for (const f of walls) for (let i = 0; i < ex.length; i++) if (f.logits[i] > ex[i]) ex[i] = -20;
  return { walls, exclude: ex, width: walls[0]?.width || w, height: walls[0]?.height || h };
}

// The wall under a tap (x, y in 0..1): the wall instance most sure of that spot, joined with any
// other wall instance SAM 3 split off the same surface (touching it along a long seam).
// Returns logits on the 288 grid, or null when SAM 3 has no wall there.
export function wallAt(room, tap) {
  const { walls, width: W, height: H } = room;
  const j = Math.min(H - 1, Math.floor(tap.y * H)) * W + Math.min(W - 1, Math.floor(tap.x * W));
  let best = -1, bv = 0;
  walls.forEach((f, k) => { if (f.logits[j] > bv) { bv = f.logits[j]; best = k; } });
  if (best < 0) return null;
  const out = Float32Array.from(walls[best].logits), inside = (k, i) => walls[k].logits[i] > 0;
  for (let k = 0; k < walls.length; k++) {
    if (k === best) continue;
    // seam: cells of one instance whose neighbour is in the other
    let seam = 0, edge = 0;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; if (!inside(best, i)) continue;
      const n4 = [i - 1, i + 1, i - W, i + W];
      if (n4.some((q) => !inside(best, q))) { edge++; if (n4.some((q) => inside(k, q))) seam++; }
    }
    if (edge && seam / edge > 0.15) for (let i = 0; i < out.length; i++) if (walls[k].logits[i] > out[i]) out[i] = walls[k].logits[i];
  }
  return out;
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
