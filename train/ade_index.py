"""Index the ADE20K copy (Supervisely format) in D:/Dev/WallTraining: one line per photo with its
scene, size, and how much of it is wall / ceiling / floor.   python train/ade_index.py"""
import json, os, sys
from multiprocessing import Pool
ROOT = "D:/Dev/WallTraining"
def area(p):
    s = 0
    for i in range(len(p)):
        x1, y1 = p[i]; x2, y2 = p[i - 1]; s += x1 * y2 - x2 * y1
    return abs(s) / 2
def one(a):
    split, f = a
    try:
        d = json.load(open(f"{ROOT}/{split}/ann/{f}", encoding="utf8"))
    except Exception as e:
        return {"split": split, "file": f[:-5], "error": str(e)}
    W, H = d["size"]["width"], d["size"]["height"]
    scene = next((t.get("value") for t in d.get("tags", []) if t.get("name") == "scene"), None)
    cls = {}
    for o in d["objects"]:
        if o["geometryType"] != "polygon": cls.setdefault("_" + o["geometryType"], [0, 0])[0] += 1; continue
        a_ = area(o["points"]["exterior"]) - sum(area(h) for h in o["points"]["interior"])
        c = cls.setdefault(o["classTitle"], [0, 0]); c[0] += 1; c[1] += a_
    pick = lambda k: [cls.get(k, [0, 0])[0], round(cls.get(k, [0, 0])[1] / (W * H), 4)]
    return {"split": split, "file": f[:-5], "w": W, "h": H, "scene": scene, "n": len(d["objects"]), "wall": pick("wall"), "ceiling": pick("ceiling"), "floor": pick("floor"),
            "classes": sorted(cls, key=lambda k: -cls[k][1])[:12]}
if __name__ == "__main__":
    jobs = [(s, f) for s in ("training", "validation") for f in sorted(os.listdir(f"{ROOT}/{s}/ann"))]
    with Pool(12) as p, open("tmp/ade/index.jsonl", "w", encoding="utf8") as out:
        for i, r in enumerate(p.imap(one, jobs, chunksize=64)):
            out.write(json.dumps(r) + "\n")
            if i % 5000 == 0: print(i, len(jobs), flush=True)
