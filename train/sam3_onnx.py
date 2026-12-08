"""Full SAM 3 (ONNX, models/sam3) on the graphics card: used only to draft outlines.
   s = Sam3(); s.set_image(pil); found = s.find("wall", points=[(x, y, True)], out=(W, H))"""
import json, numpy as np, torch, onnxruntime as ort
from PIL import Image
SIZE = 1008
class Sam3:
    def __init__(self, d="models/sam3/sam3_", providers=("CUDAExecutionProvider", "CPUExecutionProvider")):
        so = ort.SessionOptions(); so.log_severity_level = 3
        # without a memory cap ONNX Runtime grows past the card's memory and everything crawls
        opts = {"arena_extend_strategy": "kSameAsRequested", "cudnn_conv_algo_search": "HEURISTIC", "gpu_mem_limit": str(9 * 2**30)}
        providers = [(p, opts) if p == "CUDAExecutionProvider" else p for p in providers]
        mk = lambda n: ort.InferenceSession(d + n, so, providers=list(providers))
        self.enc, self.lang, self.dec = mk("image_encoder.onnx"), mk("language_encoder.onnx"), mk("decoder.onnx")
        self.tokens = json.load(open("train/tokens.json")); self.words = {}; self.img = None
        self.dec_in = {i.name for i in self.dec.get_inputs()}
        cap = next(i for i in self.dec.get_inputs() if i.name == "box_coords").shape[0]
        self.cap = cap if isinstance(cap, int) and cap > 0 else 1
    def word(self, name):
        if name not in self.words:
            o = self.lang.run(None, {"tokens": np.array([self.tokens[name]["t32"]], dtype=np.int64)})
            self.words[name] = dict(zip(["language_mask", "language_features", "language_embeds"], o))
        return self.words[name]
    def set_image(self, pil):
        a = np.asarray(pil.convert("RGB").resize((SIZE, SIZE), Image.BILINEAR)).transpose(2, 0, 1).copy()
        o = self.enc.run(None, {self.enc.get_inputs()[0].name: a})
        self.img = dict(zip(["vision_pos_enc_0", "vision_pos_enc_1", "vision_pos_enc_2", "backbone_fpn_0", "backbone_fpn_1", "backbone_fpn_2"], o))
    def find(self, name, points=(), out=(288, 288), min_score=0.3):
        n = max(self.cap, len(points), 1)
        coords = np.zeros((n, 1, 4), np.float32); labels = np.ones((n, 1), np.int64); masks = np.ones((1, n), bool)
        for i, (x, y, add) in enumerate(points): coords[i, 0] = [x, y, 0.01, 0.01]; labels[i, 0] = 1 if add else 0; masks[0, i] = False
        feeds = {"original_height": np.array(out[1], np.int64), "original_width": np.array(out[0], np.int64), **self.img, **self.word(name), "box_coords": coords, "box_labels": labels, "box_masks": masks}
        feeds = {k: v for k, v in feeds.items() if k in self.dec_in}
        boxes, scores, m = self.dec.run(None, feeds)
        r = [{"score": float(scores[q]), "box": (boxes[q] / np.array([out[0], out[1], out[0], out[1]])).tolist(), "mask": m[q, 0].astype(bool)} for q in range(len(scores)) if scores[q] > min_score]
        return sorted(r, key=lambda x: -x["score"])
if __name__ == "__main__":
    import time, sys
    t = time.time(); s = Sam3(); print("load", time.time() - t)
    im = Image.open(sys.argv[1] if len(sys.argv) > 1 else "test-photos/den.jpg"); from PIL import ImageOps; im = ImageOps.exif_transpose(im)
    for _ in range(2): t = time.time(); s.set_image(im); print("encode", time.time() - t)
    t = time.time(); r = s.find("wall", out=(1600, 1200)); print("find", time.time() - t, [(round(x["score"], 2), [round(v, 2) for v in x["box"]], x["mask"].shape, int(x["mask"].sum())) for x in r])
    print([(i.name, i.shape, i.type) for i in s.dec.get_inputs()]); print([(i.name, i.shape) for i in s.dec.get_outputs()])
