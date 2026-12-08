"""ADE20K rooms as training examples (broad layer, step 4): for each indoor photo, one map of its
walls (each ADE20K wall polygon its own number, with whatever stands in front cut out) and one map
of the things the app must never paint (windows, doors, pictures, shelves, curtains, lamps).
   python train/ade_walls.py          -> D:/Dev/WallTraining/prep/<split>/<file>.npz + tmp/ade/list-<split>.json
Maps are stored at 576 x 576, stretched like the model stretches the photo.
ADE20K's outlines are rough at the edges: they teach which wall, never where exactly it ends."""
import json, os, sys, numpy as np, cv2
from multiprocessing import Pool
ROOT, S = "D:/Dev/WallTraining", 576
THINGS = {"window": 1, "windows": 1, "blind": 1, "door": 2, "double door": 2, "door frame": 2, "sliding door": 2, "doors": 2, "folding door": 2, "elevator door": 2,
          "picture": 3, "poster": 3, "frame": 3, "painting": 3, "shelf": 4, "bookcase": 4, "curtain": 5, "curtains": 5,
          "table lamp": 6, "pendant lamp": 6, "sconce": 6, "floor lamp": 6, "desk lamp": 6, "torchiere lamp": 6}


def one(a):
    split, f = a
    d = json.load(open(f"{ROOT}/{split}/ann/{f}.json", encoding="utf8")); W, H = d["size"]["width"], d["size"]["height"]
    ids = np.zeros((H, W), np.int32)
    for i, o in enumerate(d["objects"]):
        if o["geometryType"] != "polygon": continue
        cv2.fillPoly(ids, [np.array(o["points"]["exterior"], np.int32)], i + 1)
        for h in o["points"]["interior"]: cv2.fillPoly(ids, [np.array(h, np.int32)], 0)
    walls = np.zeros((H, W), np.uint8); things = np.zeros((H, W), np.uint8); nw = nt = 0
    for i, o in enumerate(d["objects"]):
        t = o["classTitle"]
        if t != "wall" and t not in THINGS: continue
        m = ids == i + 1; a_ = m.mean()
        if t == "wall":
            if a_ > 0.01 and nw < 250: nw += 1; walls[m] = nw
        elif a_ > 0.0008 and nt < 250: nt += 1; things[m] = nt
    if not nw: return None
    os.makedirs(f"{ROOT}/prep/{split}", exist_ok=True)
    np.savez_compressed(f"{ROOT}/prep/{split}/{f}.npz", walls=cv2.resize(walls, (S, S), interpolation=cv2.INTER_NEAREST), things=cv2.resize(things, (S, S), interpolation=cv2.INTER_NEAREST))
    return {"file": f, "walls": nw, "things": nt, "w": W, "h": H}


if __name__ == "__main__":
    idx = [json.loads(l) for l in open("tmp/ade/index.jsonl", encoding="utf8")]
    for split in ("training", "validation"):
        jobs = [(split, r["file"]) for r in idx if r["split"] == split and r["wall"][1] > 0.1 and r["ceiling"][0] + r["floor"][0] > 0 and str(r.get("scene", "")).startswith("indoor")]
        with Pool(20) as p: out = [r for r in p.imap_unordered(one, jobs, chunksize=32) if r]
        json.dump(sorted(out, key=lambda r: r["file"]), open(f"tmp/ade/list-{split}.json", "w"))
        print(split, len(jobs), "photos ->", len(out), "with walls;", sum(r["walls"] for r in out), "walls,", sum(r["things"] for r in out), "things", flush=True)
