"""Train the last stage (decoder) of EfficientSAM3 EV-M on ADE20K rooms. The image and text encoders
stay frozen, so the app keeps its size and speed (docs/wall-training-plan.md, step 5).
   python train/train_walls.py --out tmp/train/r1 [--epochs 3] [--batch 4] [--lr 1e-5] [--limit N]
Each photo is asked one of the app's two questions: "wall" (every flat wall its own answer) or the
never-paint list (windows, doors, pictures, shelves, curtains, lamps), so the model keeps both skills.
Each true wall/thing is matched to the model's best-fitting answer (Hungarian matching); the loss
is mask (edges weigh 3x) + overlap + box + "is this a real answer" + "is there any at all".
Photos get the changes a phone causes: brightness, white balance, blur, JPEG, mirror.
Writes <out>/log.txt, <out>/step-<n>.pt (decoder weights) and <out>/last.pt."""
import sys, os, json, time, io, math, argparse, numpy as np, cv2, torch, torch.nn.functional as F
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageFilter
from scipy.optimize import linear_sum_assignment
ROOT, S, M = "D:/Dev/WallTraining", 1008, 288
THINGS_PHRASE = "window. door. picture frame. shelf. curtain. lamp"


class Rooms(torch.utils.data.Dataset):
    def __init__(self, split, items, augment): self.split, self.items, self.augment = split, items, augment
    def __len__(self): return len(self.items)
    def __getitem__(self, i):
        f = self.items[i]["file"]; rng = np.random.default_rng()
        im = Image.open(f"{ROOT}/{self.split}/img/{f}").convert("RGB"); z = np.load(f"{ROOT}/prep/{self.split}/{f}.npz"); walls, things = z["walls"], z["things"]
        if self.augment:
            if rng.random() < 0.3: im = im.filter(ImageFilter.GaussianBlur(rng.uniform(0.4, 1.4)))
            if rng.random() < 0.5: b = io.BytesIO(); im.save(b, "JPEG", quality=int(rng.integers(35, 90))); im = Image.open(b).convert("RGB")
        a = np.asarray(im.resize((S, S), Image.BILINEAR)).astype(np.float32)
        if self.augment:
            a = a * rng.uniform(0.6, 1.3) * np.array([rng.uniform(0.88, 1.12), 1, rng.uniform(0.88, 1.12)], np.float32)   # exposure, white balance
            a = 255 * np.clip(a / 255, 0, 1) ** rng.uniform(0.75, 1.35)                                                     # dim rooms, harsh light
            if rng.random() < 0.5: a, walls, things = a[:, ::-1], walls[:, ::-1], things[:, ::-1]
        x = torch.from_numpy(np.ascontiguousarray(a)).permute(2, 0, 1) / 127.5 - 1
        return x, torch.from_numpy(np.ascontiguousarray(walls)), torch.from_numpy(np.ascontiguousarray(things))


def instances(idmap):
    """id map [576,576] on the GPU -> masks [G,288,288] float (a 288 cell is in when most of it is)."""
    n = int(idmap.max())
    if n == 0: return torch.zeros((0, M, M), device=idmap.device)
    one = F.one_hot(idmap.long(), n + 1)[..., 1:].permute(2, 0, 1).float()
    m = (F.avg_pool2d(one[None], 2)[0] > 0.5).float()
    return m[m.flatten(1).sum(1) >= 12]


def boxes_of(m):   # [G,H,W] -> cx, cy, w, h in 0..1
    ys = m.any(2).float(); xs = m.any(1).float(); H, W = m.shape[1:]
    x0 = xs.argmax(1); x1 = W - xs.flip(1).argmax(1); y0 = ys.argmax(1); y1 = H - ys.flip(1).argmax(1)
    return torch.stack([(x0 + x1) / 2 / W, (y0 + y1) / 2 / H, (x1 - x0) / W, (y1 - y0) / H], 1).float()


def edge_weight(gt):   # 3x within 2 cells of an outline's edge
    k = 5; d = F.max_pool2d(gt[:, None], k, 1, k // 2) - (-F.max_pool2d(-gt[:, None], k, 1, k // 2))
    return 1 + 2 * d[:, 0]


def sample_loss(logit, box, mask, presence, gt):
    """One photo. logit [Q], box [Q,4], mask [Q,288,288], presence [], gt [G,288,288]."""
    G = gt.shape[0]; tgt = torch.zeros_like(logit)
    l_pres = F.binary_cross_entropy_with_logits(presence, torch.tensor(float(G > 0), device=logit.device))
    if G == 0: return 2 * F.binary_cross_entropy_with_logits(logit, tgt) + l_pres, {}
    pm, g = mask.flatten(1), gt.flatten(1); gb = boxes_of(gt)
    with torch.no_grad():
        p = pm.sigmoid(); dice = 1 - (2 * p @ g.T + 1) / (p.sum(1, keepdim=True) + g.sum(1)[None] + 1)
        cost = 5 * dice + 2 * torch.cdist(box, gb, p=1) - 2 * logit.sigmoid()[:, None]
        q, j = linear_sum_assignment(cost.cpu().numpy())
    tgt[q] = 1; w = edge_weight(gt[j]).flatten(1); pq = pm[q]; gq = g[j]
    l_bce = (F.binary_cross_entropy_with_logits(pq, gq, reduction="none") * w).sum(1) / w.sum(1)
    ps = pq.sigmoid(); l_dice = 1 - (2 * (ps * gq).sum(1) + 1) / (ps.sum(1) + gq.sum(1) + 1)
    l_box = F.l1_loss(box[q], gb[j]); l_cls = F.binary_cross_entropy_with_logits(logit, tgt)
    with torch.no_grad(): iou = (((pq > 0) & (gq > 0.5)).sum(1) / (((pq > 0) | (gq > 0.5)).sum(1) + 1e-6)).mean().item()
    return 5 * l_bce.mean() + 5 * l_dice.mean() + 2 * l_box + 2 * l_cls + l_pres, {"iou": iou}


def run_batch(m, E, text, x, walls, things, rng, force=None):
    B = x.shape[0]
    with torch.no_grad(), torch.autocast("cuda", dtype=torch.float16): f0, f1, f2, _, _, p2 = m.image_encoder(x)
    which = [force if force is not None else int(rng.random() < 0.4) for _ in range(B)]        # 0 wall, 1 never-paint list
    lf = torch.cat([text[w][0] for w in which], 1); lp = torch.cat([text[w][1] for w in which], 0)
    with torch.autocast("cuda", dtype=torch.float16):
        logits, boxes, masks, presence = m.decoder(f0.float(), f1.float(), f2.float(), p2.float(), lf, lp, *E.no_exemplars(B, "cuda"))
    loss = 0; ious = []
    for b in range(B):
        gt = instances(things[b] if which[b] else walls[b])
        l, info = sample_loss(logits[b, :, 0].float(), boxes[b].float(), masks[b].float(), presence[b].float().reshape(()), gt)
        loss = loss + l
        if "iou" in info: ious.append(info["iou"])
    return loss / B, ious


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); ap.add_argument("--epochs", type=float, default=3); ap.add_argument("--batch", type=int, default=4)
    ap.add_argument("--lr", type=float, default=1e-5); ap.add_argument("--limit", type=int, default=0); ap.add_argument("--workers", type=int, default=10); ap.add_argument("--val", type=int, default=160)
    ap.add_argument("--every", type=int, default=1000); a = ap.parse_args()
    import esam3_model as E
    os.makedirs(a.out, exist_ok=True); torch.cuda.set_per_process_memory_fraction(0.9); torch.backends.cudnn.benchmark = True
    log = open(f"{a.out}/log.txt", "a")
    def say(*s): line = " ".join(str(v) for v in s); print(line, flush=True); log.write(line + "\n"); log.flush()
    tr = json.load(open("tmp/ade/list-training.json")); va = json.load(open("tmp/ade/list-validation.json"))
    if a.limit: tr = tr[:a.limit]
    # held-out ADE20K photos reserved for the test sets never train: validation here is only a loss check
    m = E.load_esam3(device="cuda", verbose=False); E.freeze_encoders(m.model); params = E.decoder_parameters(m.model)
    tok = json.load(open("train/tokens.json")); text = []
    with torch.no_grad():
        for name in ("wall", THINGS_PHRASE): lf, lp, _ = m.text_encoder(torch.tensor([tok[name]["t16"]], device="cuda")); text.append((lf, lp))
    dl = torch.utils.data.DataLoader(Rooms("training", tr, True), batch_size=a.batch, shuffle=True, num_workers=a.workers, drop_last=True, persistent_workers=True, pin_memory=True)
    vl = torch.utils.data.DataLoader(Rooms("validation", va[-a.val:], False), batch_size=a.batch, shuffle=False, num_workers=2)
    steps = int(len(dl) * a.epochs); opt = torch.optim.AdamW(params, lr=a.lr, weight_decay=0.01); scaler = torch.amp.GradScaler("cuda")
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: min(1, (s + 1) / 200) * (0.05 + 0.95 * 0.5 * (1 + math.cos(math.pi * min(1, s / steps)))))
    rng = np.random.default_rng(0)
    def validate():
        tot = {0: [0, 0, []], 1: [0, 0, []]}
        with torch.no_grad():
            for x, w, t in vl:
                for force in (0, 1):
                    l, ious = run_batch(m, E, text, x.cuda(), w.cuda(), t.cuda(), rng, force); tot[force][0] += l.item(); tot[force][1] += 1; tot[force][2] += ious
        return " ".join(f"{n} loss {tot[k][0] / max(1, tot[k][1]):.4f} overlap {np.mean(tot[k][2]) if tot[k][2] else 0:.4f}" for k, n in ((0, "walls"), (1, "things")))
    say(f"photos {len(tr)}  steps {steps}  batch {a.batch}  lr {a.lr}  trainable {sum(p.numel() for p in params):,}")
    say("step 0 validation:", validate())
    step, t0, run, run_iou = 0, time.time(), [], []
    while step < steps:
        for x, w, t in dl:
            loss, ious = run_batch(m, E, text, x.cuda(non_blocking=True), w.cuda(non_blocking=True), t.cuda(non_blocking=True), rng)
            opt.zero_grad(set_to_none=True); scaler.scale(loss).backward(); scaler.unscale_(opt); torch.nn.utils.clip_grad_norm_(params, 0.1); scaler.step(opt); scaler.update(); sched.step()
            run.append(loss.item()); run_iou += ious; step += 1
            if step % 100 == 0:
                el = time.time() - t0; say(f"step {step}/{steps}  loss {np.mean(run):.4f}  overlap {np.mean(run_iou) if run_iou else 0:.4f}  {el / step:.2f} s/step  left {(steps - step) * el / step / 60:.0f} min"); run, run_iou = [], []
            if step % a.every == 0 or step == steps:
                torch.save(E.decoder_state_dict(m.model), f"{a.out}/step-{step}.pt"); torch.save(E.decoder_state_dict(m.model), f"{a.out}/last.pt"); say(f"step {step} validation:", validate())
            if step >= steps: break
    say(f"done in {(time.time() - t0) / 60:.0f} min")
