"""Does the PyTorch EfficientSAM3 (train/esam3_model.py) compute what the app's ONNX files compute?

    .venv/Scripts/python train/esam3_parity.py                      # CPU PyTorch vs CPU onnxruntime
    .venv/Scripts/python train/esam3_parity.py --device cuda        # GPU PyTorch vs CPU onnxruntime
    .venv/Scripts/python train/esam3_parity.py --bench              # + decoder forward/backward cost

For each photo and the word "wall" it prints the largest absolute difference for every output of
every graph:
  image encoder, text encoder   same input into both
  decoder (isolated)            both decoders fed the ONNX encoders' outputs
  decoder (end to end)          PyTorch encoders -> PyTorch decoder  vs  ONNX encoders -> ONNX decoder
Then it checks that gradients reach the decoder's parameters, and only those, with the encoders frozen.
"""
import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import torch  # before onnxruntime: it brings the CUDA DLLs

sys.path.insert(0, str(Path(__file__).resolve().parent))
import esam3_model as E  # noqa: E402

REPO = E.REPO
PHOTOS = ["test-photos/den.jpg", "test-photos/suite/c013.jpg"]
# what models/esam3/README.md publishes for ONNX vs PyTorch
TOL = {"image_encoder": 2.1e-5, "text_encoder": 2.8e-6, "decoder": 5.0e-3}


def load_photo(path):
    """Photo stretched to 1008 x 1008, RGB -1..1, NCHW float32: what engine/esam3.mjs feeds."""
    from PIL import Image
    im = Image.open(REPO / path if not Path(path).is_absolute() else path).convert("RGB")
    im = im.resize((E.SIZE, E.SIZE), Image.BILINEAR)
    x = np.asarray(im, dtype=np.float32) / 255.0 * 2.0 - 1.0
    return np.ascontiguousarray(x.transpose(2, 0, 1)[None])


def load_tokens(word="wall"):
    t = json.loads((REPO / "train" / "tokens.json").read_text())[word]["t16"]
    return np.asarray([t], dtype=np.int64)


def exemplar_feed():
    b, l, m = E.no_exemplars(1)
    return {"exemplar_boxes": b.numpy(), "exemplar_labels": l.numpy(), "exemplar_mask": m.numpy()}


def ort_session(path, providers=("CPUExecutionProvider",)):
    import onnxruntime as ort
    so = ort.SessionOptions()
    so.log_severity_level = 3
    return ort.InferenceSession(str(path), so, providers=list(providers))


def ort_sessions(folder=E.ONNX_DIR, names=None, providers=("CPUExecutionProvider",)):
    folder = Path(folder)
    return {g: ort_session(folder / (names or E.ONNX_FILES)[g], providers) for g in E.IO}


def ort_run(sess, feed):
    names = [o.name for o in sess.get_outputs()]
    want = {i.name for i in sess.get_inputs()}
    return dict(zip(names, sess.run(names, {k: v for k, v in feed.items() if k in want})))


def pt_run(m, graph, feed, device):
    """Run one of the three PyTorch callables on numpy inputs, numpy outputs by ONNX name."""
    ins, outs = E.IO[graph]
    args = [torch.from_numpy(np.asarray(feed[k])).to(device) for k in ins]
    with torch.no_grad():
        res = getattr(m, graph)(*args)
    return {k: v.float().cpu().numpy() for k, v in zip(outs, res)}


def diff(a, b):
    a, b = np.asarray(a, dtype=np.float64), np.asarray(b, dtype=np.float64)
    if a.shape != b.shape:
        return float("inf")
    return float(np.abs(a - b).max()) if a.size else 0.0


def report(title, got, ref, tol=None):
    """Print max |got - ref| per output; return the worst."""
    worst = 0.0
    print(f"  {title}")
    for k in ref:
        d = diff(got[k], ref[k])
        worst = max(worst, d)
        print(f"    {k:18s} {str(tuple(ref[k].shape)):20s} max|diff| {d:9.3e}   (values up to {np.abs(ref[k]).max():.3g})")
    if tol is not None:
        print(f"    worst {worst:.3e}  vs published {tol:.1e}  -> {'within' if worst <= tol else 'ABOVE'}")
    return worst


def mask_agreement(got, ref, min_score=0.3):
    """Among the queries the app would keep (score > 0.3): share of mask pixels with the same sign."""
    sig = lambda v: 1 / (1 + np.exp(-v))
    score = sig(ref["pred_logits"][0, :, 0]) * sig(ref["presence_logit"][0, 0])
    keep = np.nonzero(score > min_score)[0]
    if not len(keep):
        return len(keep), 1.0
    same = ((got["pred_masks"][0, keep] > 0) == (ref["pred_masks"][0, keep] > 0)).mean()
    return len(keep), float(same)


def compare(m, sess, photo, word, device):
    """All four comparisons for one photo; returns {test: worst diff}."""
    image, tokens, ex = load_photo(photo), load_tokens(word), exemplar_feed()
    worst = {}
    o_img = ort_run(sess["image_encoder"], {"image": image})
    p_img = pt_run(m, "image_encoder", {"image": image}, device)
    worst["image_encoder"] = report("image encoder", p_img, o_img, TOL["image_encoder"])
    o_txt = ort_run(sess["text_encoder"], {"tokens": tokens})
    p_txt = pt_run(m, "text_encoder", {"tokens": tokens}, device)
    worst["text_encoder"] = report("text encoder", p_txt, o_txt, TOL["text_encoder"])

    o_dec = ort_run(sess["decoder"], {**o_img, **o_txt, **ex})
    p_dec = pt_run(m, "decoder", {**o_img, **o_txt, **ex}, device)
    worst["decoder"] = report("decoder, isolated (both fed the ONNX encoders' outputs)", p_dec, o_dec, TOL["decoder"])
    n, same = mask_agreement(p_dec, o_dec)
    print(f"    {n} queries score above 0.3; their mask pixels agree in sign on {same * 100:.4f}%")

    p_e2e = pt_run(m, "decoder", {**p_img, **p_txt, **ex}, device)
    worst["end_to_end"] = report("decoder, end to end (PyTorch encoders -> PyTorch decoder vs all-ONNX)", p_e2e, o_dec, TOL["decoder"])
    n, same = mask_agreement(p_e2e, o_dec)
    print(f"    {n} queries score above 0.3; their mask pixels agree in sign on {same * 100:.4f}%")
    return worst


def decoder_inputs(m, photo, word, device, batch=1):
    """Encoder outputs (no gradient) as decoder arguments, repeated to a batch."""
    image = torch.from_numpy(load_photo(photo)).to(device)
    tokens = torch.from_numpy(load_tokens(word)).to(device)
    with torch.no_grad():
        fpn_0, fpn_1, fpn_2, _, _, pos_2 = m.image_encoder(image)
        lf, lp, _ = m.text_encoder(tokens)
    r = lambda t: t.repeat(batch, 1, 1, 1)
    return (r(fpn_0), r(fpn_1), r(fpn_2), r(pos_2), lf.repeat(1, batch, 1), lp.repeat(batch, 1),
            *E.no_exemplars(batch, device))


def gradient_check(m, photo, word, device):
    """Encoders frozen, dummy loss over pred_masks: which parameters get a gradient?"""
    print("gradient check: encoders frozen, loss = mean(sigmoid(pred_masks)), loss.backward()")
    E.freeze_encoders(m.model)
    m.model.eval()
    m.model.zero_grad(set_to_none=True)
    args = decoder_inputs(m, photo, word, device)
    _, _, pred_masks, _ = m.decoder(*args)
    loss = pred_masks.sigmoid().mean()
    loss.backward()
    print(f"  loss {loss.item():.6f}")
    ok = True
    for g, items in E.param_groups(m.model).items():
        with_grad = [(n, p) for n, p in items if p.grad is not None and p.grad.abs().sum().item() > 0]
        norm = float(torch.sqrt(sum((p.grad.double() ** 2).sum() for _, p in with_grad))) if with_grad else 0.0
        trainable = sum(p.requires_grad for _, p in items)
        print(f"  {g:18s} trainable {trainable:4d}/{len(items):4d} tensors, non-zero gradient in {len(with_grad):4d}, grad norm {norm:.3e}")
        if g in E.ENCODER_GROUPS:
            ok &= len(with_grad) == 0 and trainable == 0
    n_dec = sum(len(v) for g, v in E.param_groups(m.model).items() if g in E.DECODER_GROUPS)
    n_grad = sum(1 for p in E.decoder_parameters(m.model) if p.grad is not None and p.grad.abs().sum().item() > 0)
    ok &= n_grad > 0
    print(f"  decoder tensors with non-zero gradient: {n_grad} of {n_dec}; encoders untouched: "
          f"{'yes' if ok else 'NO'}")
    print("  (tensors with none: parts a mask-only loss cannot reach, e.g. the scoring and presence heads"
          " and the last layer's box head, plus parts the graph never uses with no exemplars)")
    m.model.zero_grad(set_to_none=True)
    return ok


def bench(m, photo, word, batches=(1, 2, 4, 8, 12, 16), amp=False, steps=4):
    """Time and peak GPU memory of one decoder forward + backward (eval mode, encoders frozen)."""
    dev = "cuda"
    E.freeze_encoders(m.model)
    m.model.eval()
    params = [p for p in E.decoder_parameters(m.model)]
    total = torch.cuda.get_device_properties(0).total_memory / 2 ** 30
    print(f"decoder forward + backward, {'autocast float16' if amp else 'float32'}, "
          f"{sum(p.numel() for p in params):,} trainable parameters, GPU has {total:.1f} GB")
    for b in batches:
        try:
            args = decoder_inputs(m, photo, word, dev, batch=b)
            torch.cuda.empty_cache()
            torch.cuda.reset_peak_memory_stats()
            times = []
            for _ in range(steps):
                m.model.zero_grad(set_to_none=True)
                torch.cuda.synchronize()
                t = time.perf_counter()
                with torch.autocast("cuda", dtype=torch.float16, enabled=amp):
                    _, _, masks, _ = m.decoder(*args)
                    loss = masks.float().sigmoid().mean()
                loss.backward()
                torch.cuda.synchronize()
                times.append(time.perf_counter() - t)
            print(f"  batch {b:2d}: {min(times[1:]) * 1000:7.1f} ms per step, peak {torch.cuda.max_memory_allocated() / 2 ** 30:5.2f} GB "
                  f"allocated, {torch.cuda.max_memory_reserved() / 2 ** 30:5.2f} GB reserved")
        except torch.OutOfMemoryError:
            print(f"  batch {b:2d}: out of memory")
            break
        finally:
            m.model.zero_grad(set_to_none=True)
            args = masks = loss = None
            torch.cuda.empty_cache()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--device", default="cpu", help="where PyTorch runs: cpu (default, like the published check) or cuda")
    ap.add_argument("--photos", nargs="*", default=PHOTOS)
    ap.add_argument("--word", default="wall")
    ap.add_argument("--onnx", default=str(E.ONNX_DIR), help="folder with the three ONNX files")
    ap.add_argument("--decoder-state", default=None, help="fine-tuned decoder state dict to lay over the checkpoint")
    ap.add_argument("--bench", action="store_true", help="also time decoder forward+backward on the GPU")
    a = ap.parse_args()

    m = E.load_esam3(device=a.device, decoder_state=a.decoder_state)
    sess = ort_sessions(a.onnx)
    print(f"PyTorch {torch.__version__} on {a.device}  vs  onnxruntime on CPU, files in {a.onnx}")
    worst = {}
    for photo in a.photos:
        print(f"{photo}, \"{a.word}\"")
        for k, v in compare(m, sess, photo, a.word, a.device).items():
            worst[k] = max(worst.get(k, 0.0), v)
    print("worst over all photos:")
    for k, v in worst.items():
        tol = TOL.get(k, TOL["decoder"])
        print(f"  {k:14s} {v:.3e}   published {tol:.1e}   {'within' if v <= tol else 'ABOVE'}")
    gdev = "cuda" if torch.cuda.is_available() else a.device
    if gdev != a.device:
        m.model.to(gdev)
        E.clear_position_cache(m.model)
    ok = gradient_check(m, a.photos[0], a.word, gdev)
    if a.bench and torch.cuda.is_available():
        bench(m, a.photos[0], a.word, amp=False)
        bench(m, a.photos[0], a.word, amp=True)
    return 0 if ok and all(v <= TOL.get(k, TOL["decoder"]) for k, v in worst.items() if k != "end_to_end") else 1


if __name__ == "__main__":
    sys.exit(main())
