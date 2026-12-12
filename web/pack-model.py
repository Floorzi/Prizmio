"""Shrinks an ONNX model for the phone build: the graph alone, plus its weights with every float32
tensor stored as float16. The page widens them back to float32 before handing them to ONNX
Runtime (as external data), so the model runs exactly as before, from weights rounded to float16.

    python web/pack-model.py models/esam3/efficientsam3_ev_m_decoder.onnx tmp/pack/decoder

Writes <out>.onnx (graph, weights external in "w.bin"), <out>.pack (the weights, float32 as
float16) and <out>.json (the table: [offset, bytes, is_float32] per tensor, and w.bin's size).
"""
import json
import os
import sys

import numpy as np
import onnx
from onnx.external_data_helper import convert_model_to_external_data

src, out = sys.argv[1], sys.argv[2]
os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
tmp = os.path.dirname(out) or "."
m = onnx.load(src)
convert_model_to_external_data(m, location="w.bin", size_threshold=1024)
onnx.save_model(m, os.path.join(tmp, "graph.onnx"))  # writes tmp/w.bin beside it
os.replace(os.path.join(tmp, "graph.onnx"), out + ".onnx")
w = np.fromfile(os.path.join(tmp, "w.bin"), dtype=np.uint8)
os.remove(os.path.join(tmp, "w.bin"))

table, parts = [], []
m2 = onnx.load(out + ".onnx", load_external_data=False)
for t in m2.graph.initializer:
    ext = {e.key: e.value for e in t.external_data}
    if "offset" not in ext:
        continue
    off, n = int(ext["offset"]), int(ext["length"])
    f32 = t.data_type == onnx.TensorProto.FLOAT
    table.append([off, n, f32])
table.sort()
for off, n, f32 in table:
    b = w[off:off + n]
    parts.append(b.view(np.float32).astype(np.float16).view(np.uint8) if f32 else b)
pack = np.concatenate(parts) if parts else np.zeros(0, np.uint8)
pack.tofile(out + ".pack")
with open(out + ".json", "w") as f:
    json.dump({"size": int(w.size), "tensors": table}, f)
print(f"{src}: weights {w.size / 1e6:.1f} MB -> {pack.size / 1e6:.1f} MB")
