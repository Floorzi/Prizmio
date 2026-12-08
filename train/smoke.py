"""Smoke test of the training pipeline (not a real training run): a few dozen ADE20K rooms, a few
minutes of training on the decoder only, to prove every piece connects and to measure speed.
   python train/smoke.py [photos=24] [steps=60]        -> tmp/smoke/decoder.pt
Loss: each wall in the photo is matched to the model's best-fitting answer (Hungarian matching on
mask overlap), then mask + score losses, as SAM 3 itself is trained."""
import sys, os, json, time, numpy as np, cv2, torch, torch.nn.functional as F
sys.path.insert(0, os.path.dirname(__file__))
import esam3_model as E
from scipy.optimize import linear_sum_assignment
from PIL import Image
ROOT, N, STEPS, BATCH = "D:/Dev/WallTraining", int(sys.argv[1]) if len(sys.argv) > 1 else 24, int(sys.argv[2]) if len(sys.argv) > 2 else 60, 2
torch.cuda.set_per_process_memory_fraction(0.6)            # never fill the card: the PC must stay usable


def walls_of(file, split="training", size=288):
    """Each ADE20K wall polygon as its own mask, with everything drawn in front of it cut out."""
    d = json.load(open(f"{ROOT}/{split}/ann/{file}.json", encoding="utf8")); W, H = d["size"]["width"], d["size"]["height"]
    ids = np.zeros((H, W), np.int32)
    for i, o in enumerate(d["objects"]):
        if o["geometryType"] != "polygon": continue
        cv2.fillPoly(ids, [np.array(o["points"]["exterior"], np.int32)], i + 1)
        for h in o["points"]["interior"]: cv2.fillPoly(ids, [np.array(h, np.int32)], 0)
    out = []
    for i, o in enumerate(d["objects"]):
        if o["classTitle"] != "wall": continue
        m = (ids == i + 1).astype(np.uint8)
        if m.mean() > 0.02: out.append(cv2.resize(m, (size, size), interpolation=cv2.INTER_AREA) > 0)
    return out


def dice_cost(logits, gt):   # [Q,P] x [G,P] -> [Q,G]
    p = logits.sigmoid(); num = 2 * p @ gt.T; den = p.sum(1, keepdim=True) + gt.sum(1)[None]
    return 1 - (num + 1) / (den + 1)


if __name__ == "__main__":
    os.makedirs("tmp/smoke", exist_ok=True); t0 = time.time()
    idx = [json.loads(l) for l in open("tmp/ade/index.jsonl", encoding="utf8")]
    pick = [r for r in idx if r["split"] == "training" and r.get("scene", "") and "home or hotel" in r["scene"] and r["wall"][0] >= 2 and r["wall"][1] > 0.2][:N]
    m = E.load_esam3(device="cuda", verbose=False); E.freeze_encoders(m.model)
    tok = torch.tensor([json.load(open("train/tokens.json"))["wall"]["t16"]], device="cuda")
    with torch.no_grad(): lf, lp, _ = m.text_encoder(tok)
    data = []; t1 = time.time()
    for r in pick:
        gts = walls_of(r["file"])
        if not gts: continue
        im = Image.open(f"{ROOT}/training/img/{r['file']}").convert("RGB").resize((E.SIZE, E.SIZE), Image.BILINEAR)
        x = torch.from_numpy(np.asarray(im)).permute(2, 0, 1)[None].float().cuda() / 127.5 - 1
        with torch.no_grad(), torch.autocast("cuda", dtype=torch.float16): f0, f1, f2, _, _, p2 = m.image_encoder(x)
        data.append(([t.half().cpu() for t in (f0, f1, f2, p2)], torch.from_numpy(np.stack(gts)).float()))
    enc_s = (time.time() - t1) / max(1, len(data))
    print(f"{len(data)} photos, {sum(len(g) for _, g in data)} walls; reading + encoding {enc_s:.2f} s per photo", flush=True)
    params = E.decoder_parameters(m.model); opt = torch.optim.AdamW(params, lr=1e-5, weight_decay=0.01); scaler = torch.amp.GradScaler("cuda")
    rng = np.random.default_rng(0); log = []; t2 = time.time()
    for step in range(STEPS):
        b = rng.choice(len(data), BATCH, replace=False)
        feats = [torch.cat([data[i][0][k] for i in b]).cuda().float() for k in range(4)]
        ex = E.no_exemplars(BATCH, "cuda")
        with torch.autocast("cuda", dtype=torch.float16):
            logits, boxes, masks, presence = m.decoder(feats[0], feats[1], feats[2], feats[3], lf.expand(-1, BATCH, -1), lp.expand(BATCH, -1), *ex)
        loss = 0
        for j, i in enumerate(b):
            gt = data[i][1].cuda().flatten(1); pm = masks[j].float().flatten(1); sc = logits[j, :, 0].float()
            with torch.no_grad():
                cost = dice_cost(pm, gt) * 5 - sc.sigmoid()[:, None] * 2
                q, g = linear_sum_assignment(cost.cpu().numpy())
            tgt = torch.zeros_like(sc); tgt[q] = 1
            lm = F.binary_cross_entropy_with_logits(pm[q], gt[g]) * 5 + dice_cost(pm[q], gt[g]).diagonal().mean() * 5
            loss = loss + lm + F.binary_cross_entropy_with_logits(sc, tgt) * 2
        loss = loss / BATCH; opt.zero_grad(set_to_none=True); scaler.scale(loss).backward(); scaler.unscale_(opt); torch.nn.utils.clip_grad_norm_(params, 0.1); scaler.step(opt); scaler.update()
        log.append(loss.item())
        if step % 10 == 0 or step == STEPS - 1: print(f"step {step:3d}  loss {np.mean(log[-10:]):.4f}", flush=True)
    step_s = (time.time() - t2) / STEPS
    torch.save(E.decoder_state_dict(m.model), "tmp/smoke/decoder.pt")
    print(f"training {step_s:.3f} s per step of {BATCH} photos ({BATCH / step_s:.1f} photos/s); peak GPU memory {torch.cuda.max_memory_allocated() / 2**30:.1f} GB; first 10 steps loss {np.mean(log[:10]):.4f}, last 10 {np.mean(log[-10:]):.4f}; total {time.time() - t0:.0f} s")
