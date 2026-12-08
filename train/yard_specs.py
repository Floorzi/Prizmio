"""Start an outline spec for every tap in test-photos/suite/labels.json whose photo has a draft:
the drafted wall under the tap. Existing specs are left alone.   python train/yard_specs.py
-> test-photos/dev/<photo>.t<k>.json and tmp/yard/fix/<id>-whole.jpg to look at."""
import json, os, sys, numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from yard_draft import load
import yard_view as V
L = json.load(open("test-photos/suite/labels.json")); os.makedirs("tmp/yard/fix", exist_ok=True)
for name, e in L.items():
    d = f"tmp/yard/draft/{name}.npz"
    if not os.path.exists(d) or not name.startswith("c"): continue   # the owner's own photos are kept for the locked test set
    lab = np.load(d)["lab"]; H, W = lab.shape; rgb = None
    for k, t in enumerate(e["taps"]):
        p = f"test-photos/dev/{name}.t{k}.json"
        if os.path.exists(p): continue
        x, y = t["tap"]; w = int(lab[int(round(y * (H - 1))), int(round(x * (W - 1)))])
        json.dump({"id": f"{name}.t{k}", "photo": e["file"], "draft": d, "wall": w, "taps": [{"tap": t["tap"], "where": "owner"}], "ops": []}, open(p, "w"), indent=1)
        if rgb is None: rgb = np.asarray(load(e["file"]))
        V.whole(rgb, lab, f"tmp/yard/fix/{name}.t{k}-draft.jpg", None, None, taps=[t["tap"]], width=1100)
        print(name, k, "wall", w, "of", int(lab.max()), flush=True)
