"""Draft wall outlines for the test sets with full SAM 3 (step 1 of docs/wall-training-plan.md).
Every flat wall SAM 3 finds in a photo is drafted once: a whole-photo pass decides which wall is
which, then zoomed-in tiles place the edges (the model's own mask is only 288 cells wide).
   python train/yard_draft.py <photo> [<photo> ...]     -> tmp/yard/draft/<name>.npz  (lab: 0 none, 1..n walls)
Drafts are never the answer: each one is checked by eye and fixed (train/yard_fix.py)."""
import sys, os, numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
from PIL import Image, ImageOps
LONG = 1600  # the app works on photos at most this long; outlines are made at the same size


def load(path):
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    if max(im.size) > LONG: im.thumbnail((LONG, LONG), Image.LANCZOS)
    return im


def tiles(W, H, size):
    def cuts(L):
        if L <= size * 1.15: return [(0, L)]
        n = int(np.ceil((L - size) / (size * 0.62))) + 1; step = (L - size) / (n - 1)
        return [(int(round(i * step)), int(round(i * step)) + size) for i in range(n)]
    return [(x0, y0, min(x1, W), min(y1, H)) for y0, y1 in cuts(H) for x0, x1 in cuts(W)]


def draft(s, im, tile=None, band=None, min_score=0.3):
    W, H = im.size; tile = tile or max(360, int(max(W, H) * 0.34)); band = band or max(6, int(max(W, H) / 90))
    s.set_image(im)
    g = [x for x in s.find("wall", out=(W, H), min_score=min_score) if x["mask"].sum() > W * H * 0.002]
    # one label per pixel: the surest wall wins where two overlap
    lab = np.zeros((H, W), np.uint8)
    for k, x in reversed(list(enumerate(g))): lab[x["mask"]] = k + 1
    n = len(g)
    if not n: return lab, []
    votes = np.zeros((n + 1, H, W), np.float32); wsum = np.zeros((H, W), np.float32)
    for (x0, y0, x1, y1) in tiles(W, H, tile):
        sub = lab[y0:y1, x0:x1]
        if (sub > 0).mean() < 0.01: continue
        c = im.crop((x0, y0, x1, y1)); s.set_image(c)
        found = s.find("wall", out=c.size, min_score=0.2)
        th, tw = sub.shape
        # trust falls off toward a tile's cut edges, where the model sees least context
        yy, xx = np.mgrid[0:th, 0:tw]; big = np.full((th, tw), 1e6)
        wgt = np.minimum.reduce([xx + 1 if x0 > 0 else big, tw - xx if x1 < W else big, yy + 1 if y0 > 0 else big, th - yy if y1 < H else big]).astype(np.float32)
        wgt = np.clip(wgt / (tile * 0.2), 0.05, 1)
        ans = np.zeros((th, tw), np.uint8); ok = True
        for t in sorted(found, key=lambda t: -t["score"]):
            m = t["mask"] & (ans == 0); a = m.sum()
            if a < 30: continue
            cnt = np.bincount(sub[m], minlength=n + 1); k = cnt[1:].argmax() + 1
            if cnt[k] / a > 0.7: ans[m] = k            # a piece of one wall
            elif cnt[0] / a > 0.7: pass                # something the whole-photo pass did not call wall
            else: ok = False                           # the tile could not tell two walls apart: do not use it
        if not ok: continue
        for k in range(n + 1): votes[k, y0:y1, x0:x1] += wgt * (ans == k)
        wsum[y0:y1, x0:x1] += wgt
    fine = np.where(wsum > 0, votes.argmax(0), lab).astype(np.uint8)
    out = np.zeros_like(lab); ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * band + 1, 2 * band + 1))
    for k in range(1, n + 1):
        m0 = (lab == k).astype(np.uint8); core = cv2.erode(m0, ker); near = cv2.dilate(m0, ker)
        out[((fine == k) & (near > 0) & (out == 0)) | (core > 0)] = k
    return out, [{"score": x["score"], "box": x["box"]} for x in g]


if __name__ == "__main__":
    from sam3_onnx import Sam3
    s = Sam3(); os.makedirs("tmp/yard/draft", exist_ok=True)
    for f in sys.argv[1:]:
        name = os.path.splitext(os.path.basename(f))[0]; im = load(f)
        lab, info = draft(s, im)
        np.savez_compressed(f"tmp/yard/draft/{name}.npz", lab=lab, scores=np.array([i["score"] for i in info]))
        print(name, im.size, "walls", len(info), [round(i["score"], 2) for i in info], flush=True)
