"""Export EfficientSAM3 EV-M from PyTorch to the three ONNX files the app runs, and check them.

    .venv/Scripts/python train/esam3_export.py                                   # original checkpoint -> tmp/esam3-export
    .venv/Scripts/python train/esam3_export.py --decoder-state runs/x/decoder.pt --out tmp/esam3-x
    .venv/Scripts/python train/esam3_export.py --only decoder --decoder-state ...  # the encoders do not change in a decoder fine-tune

Writes efficientsam3_ev_m_{image_encoder,text_encoder,decoder}.onnx with the input/output names,
shapes and dtypes of models/esam3/*.onnx (opset 17, fixed shapes, weights inside the file). Then,
on real photos and the word "wall", with onnxruntime on the CPU:
  - the file's inputs/outputs/opset against the app's file,
  - exported file vs PyTorch,
  - exported file vs the app's file (with --decoder-state the decoder is meant to differ: informational).
Refuses to write into models/esam3. --decoder-state takes what esam3_model.decoder_state_dict saves.
"""
import argparse
import hashlib
import sys
import warnings
from collections import Counter
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import esam3_model as E  # noqa: E402
import esam3_parity as P  # noqa: E402

OPSET = 17


def example_inputs(m, photo, word):
    """Real inputs for tracing each graph (decoder inputs come from the PyTorch encoders)."""
    image = torch.from_numpy(P.load_photo(photo))
    tokens = torch.from_numpy(P.load_tokens(word))
    with torch.no_grad():
        fpn_0, fpn_1, fpn_2, _, _, pos_2 = m.image_encoder(image)
        lf, lp, _ = m.text_encoder(tokens)
    return {
        "image_encoder": (image,),
        "text_encoder": (tokens,),
        "decoder": (fpn_0, fpn_1, fpn_2, pos_2, lf, lp, *E.no_exemplars(1)),
    }


def export_graph(m, graph, args, path):
    ins, outs = E.IO[graph]
    E.clear_position_cache(m.model)  # so position codes are traced as ops, not baked from a cache
    wrapper = getattr(m, graph)
    m.model.eval()
    wrapper.training = False  # the exporter puts back the mode it found on the wrapper
    with torch.no_grad(), warnings.catch_warnings():
        warnings.simplefilter("ignore")
        torch.onnx.export(
            wrapper, args, str(path), input_names=ins, output_names=outs,
            opset_version=OPSET, do_constant_folding=True, dynamo=False)
    m.model.eval()
    E.clear_position_cache(m.model)


def signature(path):
    import onnx
    mod = onnx.load(str(path), load_external_data=False)
    init = {i.name for i in mod.graph.initializer}

    def sig(vs):
        out = []
        for v in vs:
            if v.name in init:
                continue
            t = v.type.tensor_type
            out.append((v.name, onnx.TensorProto.DataType.Name(t.elem_type),
                        tuple(d.dim_value if d.HasField("dim_value") else "?" for d in t.shape.dim)))
        return out
    return {
        "inputs": sig(mod.graph.input), "outputs": sig(mod.graph.output),
        "opset": sorted((o.domain or "ai.onnx", o.version) for o in mod.opset_import),
        "ir": mod.ir_version, "ops": Counter(n.op_type for n in mod.graph.node),
        "external": any(i.data_location == 1 for i in mod.graph.initializer),
    }


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def check_signature(graph, new, ref):
    """Names, dtypes and opset must be equal; shapes must be equal wherever the app's file states one
    (it leaves the image encoder's output sizes unstated; the runtime shapes are compared later)."""
    a, b = signature(new), signature(ref)
    ok = a["opset"] == b["opset"] and not a["external"]
    for kind in ("inputs", "outputs"):
        same = len(a[kind]) == len(b[kind])
        for x, y in zip(a[kind], b[kind]):
            shape_ok = len(x[2]) == len(y[2]) and all(q == "?" or p == q for p, q in zip(x[2], y[2]))
            same &= x[0] == y[0] and x[1] == y[1] and shape_ok
        ok &= same
        print(f"    {kind:8s} {'same as the app file' if same else 'DIFFERENT'}: "
              + ", ".join(f"{n} {t.lower()}{list(s)}" for n, t, s in a[kind]))
        if not same:
            print(f"    app file : " + ", ".join(f"{n} {t.lower()}{list(s)}" for n, t, s in b[kind]))
    ops_same = a["ops"] == b["ops"]
    print(f"    opset {a['opset']} (app file {b['opset']}), ir {a['ir']} (app {b['ir']}), "
          f"{sum(a['ops'].values())} nodes (app {sum(b['ops'].values())}), node types "
          f"{'identical' if ops_same else 'differ: ' + str({k: (a['ops'][k], b['ops'][k]) for k in set(a['ops']) | set(b['ops']) if a['ops'][k] != b['ops'][k]})}")
    sa, sb = sha256(new), sha256(ref)
    print(f"    {Path(new).stat().st_size:,} bytes, sha256 {sa[:16]}...  "
          f"{'byte-identical to the app file' if sa == sb else f'(app file {Path(ref).stat().st_size:,} bytes, {sb[:16]}...)'}")
    return ok


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default=str(E.REPO / "tmp" / "esam3-export"))
    ap.add_argument("--checkpoint", default=str(E.CKPT))
    ap.add_argument("--decoder-state", default=None, help="fine-tuned decoder state dict (.pt) laid over the checkpoint")
    ap.add_argument("--only", nargs="*", choices=list(E.IO), default=list(E.IO))
    ap.add_argument("--photos", nargs="*", default=P.PHOTOS, help="first one is used for tracing, all for checking")
    ap.add_argument("--word", default="wall")
    ap.add_argument("--no-check", action="store_true")
    a = ap.parse_args()

    out = Path(a.out).resolve()
    if out == E.ONNX_DIR.resolve() or E.ONNX_DIR.resolve() in out.parents:
        sys.exit("refusing to write into models/esam3 (the app's verified files); pick another --out")
    out.mkdir(parents=True, exist_ok=True)

    m = E.load_esam3(checkpoint=a.checkpoint, decoder_state=a.decoder_state, device="cpu")
    ex = example_inputs(m, a.photos[0], a.word)
    for g in a.only:
        path = out / E.ONNX_FILES[g]
        print(f"exporting {g} -> {path}")
        export_graph(m, g, ex[g], path)
    if a.no_check:
        return 0

    import onnx
    ok = True
    print("structure:")
    for g in a.only:
        print(f"  {g}")
        onnx.checker.check_model(str(out / E.ONNX_FILES[g]))
        ok &= check_signature(g, out / E.ONNX_FILES[g], E.ONNX_DIR / E.ONNX_FILES[g])

    new = {g: P.ort_session(out / E.ONNX_FILES[g]) for g in a.only}  # CPU provider, like the app
    ref = P.ort_sessions(E.ONNX_DIR)
    finetuned = a.decoder_state is not None
    worst_pt, worst_ref = {}, {}
    for photo in a.photos:
        print(f"{photo}, \"{a.word}\"  (onnxruntime CPU)")
        feed = {"image": P.load_photo(photo), "tokens": P.load_tokens(a.word), **P.exemplar_feed()}
        # the app's encoders give the decoder's inputs, so each exported graph is tested on its own
        feed.update(P.ort_run(ref["image_encoder"], feed))
        feed.update(P.ort_run(ref["text_encoder"], feed))
        for g in a.only:
            got = P.ort_run(new[g], feed)
            pt = P.pt_run(m, g, feed, "cpu")
            app = P.ort_run(ref[g], feed)
            d = P.report(f"{g}: exported vs PyTorch", got, pt, P.TOL[g])
            worst_pt[g] = max(worst_pt.get(g, 0.0), d)
            note = "  (decoder was fine-tuned: expected to differ)" if finetuned and g == "decoder" else ""
            d = P.report(f"{g}: exported vs the app's file{note}", got, app)
            worst_ref[g] = max(worst_ref.get(g, 0.0), d)
            if g == "decoder":
                n, same = P.mask_agreement(got, app)
                print(f"    {n} queries score above 0.3 in the app's file; mask pixels agree in sign on {same * 100:.4f}%")
    print("worst over all photos:")
    for g in a.only:
        within = worst_pt[g] <= P.TOL[g]
        ok &= within
        print(f"  {g:14s} exported vs PyTorch {worst_pt[g]:.3e} (published {P.TOL[g]:.1e}: "
              f"{'within' if within else 'ABOVE'}),  exported vs the app's file {worst_ref[g]:.3e}")
    print("files:", ", ".join(str(out / E.ONNX_FILES[g]) for g in a.only))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
