"""Fix a drafted wall outline by hand and save the checked outline.
   python train/yard_fix.py <spec.json> [zoom boxes x0,y0,x1,y1 ...]
spec: { "id", "photo", "draft": "tmp/yard/draft/<name>.npz", "wall": k, "ops": [...] }
Saves <spec folder>/<id>.png (255 wall, 0 not wall, 128 don't care) and check pictures in tmp/yard/fix/.
Ops, applied in order (coordinates are outline pixels, as on the check pictures' rulers):
  { "op": "merge", "walls": [k2, ...] }                     add other drafted pieces of the same wall
  { "op": "poly", "mode": "add" | "sub" | "dc", "pts": [[x, y], ...] }
  { "op": "cut", "a": [x, y], "b": [x, y], "keep": [x, y] }  drop everything across the line a-b from `keep`
  { "op": "color", "mode": "add" | "sub", "seed": [x, y], "box": [x0, y0, x1, y1], "tol": 6 }
        grow from the seed over pixels of nearly the same colour, inside the box only (stops at real edges)
  { "op": "fill", "max": 400 }                               fill holes up to this many pixels
  { "op": "speck", "max": 400 }                              drop islands up to this many pixels
  { "op": "close", "r": 3 } / { "op": "open", "r": 3 }       smooth small notches / spurs"""
import sys, os, json, numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
from yard_draft import load
import yard_view as V


def apply(rgb, lab, spec):
    H, W = lab.shape; m = (lab == spec["wall"]).astype(np.uint8); dc = np.zeros((H, W), np.uint8)
    for o in spec.get("ops", []):
        k = o["op"]
        if k == "merge":
            for w in o["walls"]: m |= (lab == w).astype(np.uint8)
        elif k == "poly":
            p = np.zeros((H, W), np.uint8); cv2.fillPoly(p, [np.array(o["pts"], np.int32)], 1)
            if o["mode"] == "add": m |= p
            elif o["mode"] == "sub": m &= 1 - p
            else: dc |= p
        elif k == "cut":
            (ax, ay), (bx, by), (kx, ky) = o["a"], o["b"], o["keep"]; yy, xx = np.mgrid[0:H, 0:W]
            side = (bx - ax) * (yy - ay) - (by - ay) * (xx - ax); ks = (bx - ax) * (ky - ay) - (by - ay) * (kx - ax)
            m[(side * np.sign(ks)) < 0] = 0
        elif k == "color":
            x0, y0, x1, y1 = o["box"]; sub = cv2.cvtColor(np.ascontiguousarray(rgb[y0:y1, x0:x1]), cv2.COLOR_RGB2LAB); sub = cv2.GaussianBlur(sub, (3, 3), 0)
            mask = np.zeros((y1 - y0 + 2, x1 - x0 + 2), np.uint8); t = o.get("tol", 6)
            cv2.floodFill(sub, mask, (o["seed"][0] - x0, o["seed"][1] - y0), 0, (t * 2.5, t, t), (t * 2.5, t, t), 4 | cv2.FLOODFILL_MASK_ONLY | cv2.FLOODFILL_FIXED_RANGE | (1 << 8))
            g = mask[1:-1, 1:-1] > 0
            if o["mode"] == "add": m[y0:y1, x0:x1][g] = 1
            else: m[y0:y1, x0:x1][g] = 0
        elif k in ("fill", "speck"):
            src = (1 - m) if k == "fill" else m; n, cc, st, _ = cv2.connectedComponentsWithStats(src, connectivity=4)
            for i in range(1, n):
                if st[i, cv2.CC_STAT_AREA] <= o["max"]: m[cc == i] = 1 if k == "fill" else 0
        elif k in ("close", "open"):
            ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * o["r"] + 1, 2 * o["r"] + 1)); m = cv2.morphologyEx(m, cv2.MORPH_CLOSE if k == "close" else cv2.MORPH_OPEN, ker)
        else: raise ValueError(k)
    out = m * 255; out[(dc > 0)] = 128
    return out


if __name__ == "__main__":
    path = sys.argv[1]; spec = json.load(open(path)); rgb = np.asarray(load(spec["photo"])); lab = np.load(spec["draft"])["lab"]
    out = apply(rgb, lab, spec); png = os.path.join(os.path.dirname(path), spec["id"] + ".png"); cv2.imwrite(png, out)
    os.makedirs("tmp/yard/fix", exist_ok=True); pre = f"tmp/yard/fix/{spec['id']}"
    V.whole(rgb, (out == 255).astype(np.uint8), pre + "-whole.jpg", 1, out == 128, taps=[t["tap"] for t in spec.get("taps", [])], numbers=False)
    for i, b in enumerate(sys.argv[2:]): V.zoom(rgb, (out == 255).astype(np.uint8), [int(v) for v in b.split(",")], f"{pre}-z{i}.jpg", 1, out == 128)
    print(spec["id"], "wall px", int((out == 255).sum()), "dont-care px", int((out == 128).sum()))
