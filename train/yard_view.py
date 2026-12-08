"""Pictures for checking an outline by eye: the whole photo with the outline drawn on it, and
zoomed pieces along the outline's edge with pixel rulers.
   python train/yard_view.py <photo> <mask.png|draft.npz[:k]> <out-prefix> [zoom boxes x0,y0,x1,y1 ...]"""
import sys, os, numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
from yard_draft import load
COL = [(255, 0, 200), (0, 200, 255), (255, 160, 0), (0, 230, 80), (120, 80, 255), (255, 255, 0), (255, 60, 60), (60, 255, 220)]


def paint(rgb, lab, fill=0.35, only=None):
    a = rgb.astype(np.float32).copy()
    for k in range(1, int(lab.max()) + 1):
        if only and k != only: continue
        m = lab == k
        if not m.any(): continue
        a[m] = a[m] * (1 - fill) + np.array(COL[(k - 1) % 8], np.float32) * fill
    return a.astype(np.uint8)


def edges(img, lab, scale, only=None):
    for k in range(1, int(lab.max()) + 1):
        if only and k != only: continue
        cs, _ = cv2.findContours((lab == k).astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
        cv2.drawContours(img, [(c.astype(np.float32) * scale + scale / 2).astype(np.int32) for c in cs], -1, COL[(k - 1) % 8], 1, cv2.LINE_AA)
    return img


def ruler(a, W, H, sc, step=200):
    for gx in range(0, W, step):
        cv2.putText(a, str(gx), (int(gx * sc) + 2, 12), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 0, 0), 3, cv2.LINE_AA); cv2.putText(a, str(gx), (int(gx * sc) + 2, 12), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1, cv2.LINE_AA); cv2.line(a, (int(gx * sc), 0), (int(gx * sc), 6), (255, 255, 255), 1)
    for gy in range(0, H, step):
        cv2.putText(a, str(gy), (2, int(gy * sc) + 12), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 0, 0), 3, cv2.LINE_AA); cv2.putText(a, str(gy), (2, int(gy * sc) + 12), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1, cv2.LINE_AA); cv2.line(a, (0, int(gy * sc)), (6, int(gy * sc)), (255, 255, 255), 1)


def whole(rgb, lab, path, only=None, dc=None, taps=(), width=1400, numbers=True):
    H, W = lab.shape; a = paint(rgb, lab, 0.4, only)
    if dc is not None: a[dc] = (a[dc] * 0.5 + 64).astype(np.uint8)
    sc = width / W; a = cv2.resize(a, (width, int(H * sc)), interpolation=cv2.INTER_AREA); ruler(a, W, H, sc)
    if numbers:
        for k in range(1, int(lab.max()) + 1):
            if only and k != only: continue
            m = (lab == k).astype(np.uint8)
            if not m.any(): continue
            d = cv2.distanceTransform(m, cv2.DIST_L2, 3); y, x = np.unravel_index(d.argmax(), d.shape)
            cv2.putText(a, str(k), (int(x * sc) - 8, int(y * sc) + 8), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 0, 0), 4, cv2.LINE_AA); cv2.putText(a, str(k), (int(x * sc) - 8, int(y * sc) + 8), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2, cv2.LINE_AA)
    for (x, y) in taps: cv2.drawMarker(a, (int(x * W * sc), int(y * H * sc)), (255, 255, 0), cv2.MARKER_CROSS, 22, 2)
    cv2.imwrite(path, cv2.cvtColor(a, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 82])


def zoom(rgb, lab, box, path, only=None, dc=None, out=1100):
    """box x0,y0,x1,y1 in outline pixels. Left: the photo untouched. Right: the outline tinted, with its edge line."""
    H, W = lab.shape; x0, y0, x1, y1 = [int(v) for v in box]; x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    sc = max(1, min(int(out / 2 / max(x1 - x0, 1)), int(900 / max(y1 - y0, 1))))
    c = rgb[y0:y1, x0:x1]; l = lab[y0:y1, x0:x1]
    up = lambda a: cv2.resize(a, None, fx=sc, fy=sc, interpolation=cv2.INTER_NEAREST if sc >= 4 else cv2.INTER_CUBIC)
    left = up(c).copy(); t = paint(c, l, 0.38, only)
    if dc is not None: d = dc[y0:y1, x0:x1]; t[d] = (t[d] * 0.5 + 64).astype(np.uint8)
    right = edges(up(t).copy(), l, sc, only)
    step = max(10, int(round((x1 - x0) / 8 / 10)) * 10)
    for img in (left, right):
        for gx in range((x0 // step + 1) * step, x1, step):
            cv2.line(img, ((gx - x0) * sc, 0), ((gx - x0) * sc, 5), (255, 255, 255), 1); cv2.putText(img, str(gx), ((gx - x0) * sc + 2, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (0, 0, 0), 3, cv2.LINE_AA); cv2.putText(img, str(gx), ((gx - x0) * sc + 2, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (255, 255, 255), 1, cv2.LINE_AA)
        for gy in range((y0 // step + 1) * step, y1, step):
            cv2.line(img, (0, (gy - y0) * sc), (5, (gy - y0) * sc), (255, 255, 255), 1); cv2.putText(img, str(gy), (7, (gy - y0) * sc + 4), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (0, 0, 0), 3, cv2.LINE_AA); cv2.putText(img, str(gy), (7, (gy - y0) * sc + 4), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (255, 255, 255), 1, cv2.LINE_AA)
    a = np.concatenate([left, np.full((left.shape[0], 6, 3), 255, np.uint8), right], 1)
    cv2.imwrite(path, cv2.cvtColor(a, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88])


def read_lab(spec):
    if ".npz" in spec:
        p, _, k = spec.partition(".npz"); return np.load(p + ".npz")["lab"], None, (int(k[1:]) if k else None)
    m = cv2.imread(spec, cv2.IMREAD_GRAYSCALE); return (m == 255).astype(np.uint8), m == 128, 1


if __name__ == "__main__":
    photo, spec, pre = sys.argv[1:4]; rgb = np.asarray(load(photo)); lab, dc, only = read_lab(spec)
    whole(rgb, lab, pre + "-whole.jpg", only, dc)
    for i, b in enumerate(sys.argv[4:]): zoom(rgb, lab, [int(v) for v in b.split(",")], f"{pre}-z{i}.jpg", only, dc)
