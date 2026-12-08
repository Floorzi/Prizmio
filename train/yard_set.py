"""Build the dev set file from the checked outlines in test-photos/dev: the owner's tap plus three
more per wall (middle, near an edge, anywhere), because a user can tap anywhere.
   python train/yard_set.py  -> test-photos/dev/set.json"""
import json, glob, os, sys, numpy as np, cv2
sys.path.insert(0, os.path.dirname(__file__))
from yard_export import taps_for
rng = np.random.default_rng(11); walls = []
for p in sorted(glob.glob("test-photos/dev/*.t*.json")):
    s = json.load(open(p)); png = p[:-5] + ".png"
    if not os.path.exists(png): continue
    m = cv2.imread(png, cv2.IMREAD_GRAYSCALE) == 255
    taps = [t for t in s["taps"] if t.get("where") == "owner"] + taps_for(m, rng)[:3]
    walls.append({"id": s["id"], "photo": s["photo"], "outline": png.replace("\\", "/"), "taps": taps})
json.dump(walls, open("test-photos/dev/set.json", "w"), indent=1)
print(len(walls), "walls", len({w["photo"] for w in walls}), "photos", sum(len(w["taps"]) for w in walls), "taps")
