"""Turn drafts into outline files the scorer reads (test run only: drafts are NOT checked outlines).
   python train/yard_export.py <out-dir> <photo> [<photo> ...]
Writes <out-dir>/<name>.w<k>.png (255 wall, 0 not wall, 128 don't care) and <out-dir>/set.json with
taps per wall: middle, near an edge, and two more spread over the wall."""
import sys, os, json, numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
from yard_draft import load


def taps_for(m, rng):
    H, W = m.shape; d = cv2.distanceTransform(m.astype(np.uint8), cv2.DIST_L2, 5); out = []
    y, x = np.unravel_index(d.argmax(), d.shape); out.append((x, y, "middle"))
    ys, xs = np.nonzero((d > 6) & (d < 14))                      # near an edge, but clearly on the wall
    if len(ys): i = rng.integers(len(ys)); out.append((xs[i], ys[i], "edge"))
    ys, xs = np.nonzero(d > 20)
    for _ in range(2):
        if len(ys): i = rng.integers(len(ys)); out.append((xs[i], ys[i], "any"))
    return [{"tap": [round(float(x) / (W - 1), 4), round(float(y) / (H - 1), 4)], "where": w} for x, y, w in out]


if __name__ == "__main__":
    out = sys.argv[1]; os.makedirs(out, exist_ok=True); rng = np.random.default_rng(7); walls = []
    for f in sys.argv[2:]:
        name = os.path.splitext(os.path.basename(f))[0]; lab = np.load(f"tmp/yard/draft/{name}.npz")["lab"]
        for k in range(1, int(lab.max()) + 1):
            m = lab == k
            if m.mean() < 0.03: continue                          # slivers are not worth a tap in the test run
            cv2.imwrite(f"{out}/{name}.w{k}.png", m.astype(np.uint8) * 255)
            walls.append({"id": f"{name}.w{k}", "photo": f.replace("\\", "/"), "outline": f"{out}/{name}.w{k}.png", "taps": taps_for(m, rng)})
    json.dump(walls, open(f"{out}/set.json", "w"), indent=1); print(len(walls), "walls", sum(len(w["taps"]) for w in walls), "taps")
