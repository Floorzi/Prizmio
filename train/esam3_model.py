"""EfficientSAM3 EV-M in PyTorch, cut into the same three pieces as the app's ONNX files.

    from esam3_model import load_esam3
    m = load_esam3()                                   # original checkpoint, eval mode, on the GPU
    fpn_0, fpn_1, fpn_2, pos_0, pos_1, pos_2 = m.image_encoder(image)            # image [B,3,1008,1008], -1..1
    language_features, language_padding, language_embeds = m.text_encoder(tokens)  # tokens int64 [B,16]
    pred_logits, pred_boxes, pred_masks, presence_logit = m.decoder(
        fpn_0, fpn_1, fpn_2, pos_2, language_features, language_padding,
        exemplar_boxes, exemplar_labels, exemplar_mask)

Inputs, outputs, names and order are those of models/esam3/efficientsam3_ev_m_*.onnx (see IO below).
The model is built from the source in models/efficientsam3-src (EfficientViT-B1 image encoder,
MobileCLIP-S0 text encoder, SAM 3 decoder) and the checkpoint models/esam3-pt/efficientsam3_efficientvit.pt.

For fine-tuning "the last stage": freeze_encoders(m.model) leaves only the parameters inside the
decoder graph trainable; param_groups(m.model) names them by part. Keep the model in eval() while
training unless you want the source's training-only behaviour (dropout 0.1 and "DAC", which doubles
the 200 queries to 400): the decoder callable here works in both modes and always returns the 200
one-to-one queries, but only eval() is what the exported ONNX graph computes.
"""
import os
import sys
from collections import OrderedDict
from pathlib import Path

import torch
import torch.nn as nn

REPO = Path(__file__).resolve().parents[1]
SRC = REPO / "models" / "efficientsam3-src" / "sam3"
CKPT = REPO / "models" / "esam3-pt" / "efficientsam3_efficientvit.pt"
ONNX_DIR = REPO / "models" / "esam3"
ONNX_FILES = {
    "image_encoder": "efficientsam3_ev_m_image_encoder.onnx",
    "text_encoder": "efficientsam3_ev_m_text_encoder.onnx",
    "decoder": "efficientsam3_ev_m_decoder.onnx",
}

SIZE, CTX, SLOTS, QUERIES, MASK = 1008, 16, 8, 200, 288

# name -> (input names, output names), exactly as in the app's ONNX files
IO = {
    "image_encoder": (["image"], ["fpn_0", "fpn_1", "fpn_2", "pos_0", "pos_1", "pos_2"]),
    "text_encoder": (["tokens"], ["language_features", "language_padding", "language_embeds"]),
    "decoder": (
        ["fpn_0", "fpn_1", "fpn_2", "pos_2", "language_features", "language_padding",
         "exemplar_boxes", "exemplar_labels", "exemplar_mask"],
        ["pred_logits", "pred_boxes", "pred_masks", "presence_logit"],
    ),
}


def _import_source():
    if str(SRC) not in sys.path:
        sys.path.insert(0, str(SRC))
    import sam3.model_builder as mb  # noqa: needs timm ftfy regex iopath pycocotools psutil
    return mb


class ImageEncoder(nn.Module):
    """image float32 [B,3,1008,1008] (RGB, -1..1) -> fpn_0 [B,256,288,288], fpn_1 [B,256,144,144],
    fpn_2 [B,256,72,72], pos_0, pos_1, pos_2 (sine position codes, same shapes as the fpn levels)."""

    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, image):
        out = self.model.backbone.forward_image(image)
        f, p = out["backbone_fpn"], out["vision_pos_enc"]
        return f[0], f[1], f[2], p[0], p[1], p[2]


class TextEncoder(nn.Module):
    """tokens int64 [B,16] (CLIP BPE, 0 = padding) -> language_features [16,B,256],
    language_padding float32 [B,16] (1 = padding), language_embeds [16,B,512]."""

    def __init__(self, model):
        super().__init__()
        self.te = model.backbone.language_backbone

    def forward(self, tokens):
        emb = self.te.encoder.forward_embedding(tokens)
        mem = self.te.encoder(emb, return_all_tokens=True, input_is_embeddings=True)
        mem = self.te.projector(mem)
        padding = (tokens == 0).to(torch.float32)
        return mem.transpose(0, 1), padding, emb.transpose(0, 1)


class Decoder(nn.Module):
    """Everything after the two encoders: exemplar (geometry) encoder, the text/image fusion
    encoder, the query decoder, the scoring and box heads and the mask head.

    fpn_0/1/2, pos_2 as from ImageEncoder; language_features [16,B,256]; language_padding [B,16]
    (1 = padding); exemplar_boxes float32 [8,B,4] (cx,cy,w,h in 0..1); exemplar_labels int64 [8,B]
    (1 = positive); exemplar_mask float32 [B,8] (1 = slot unused; the app passes all ones).
    -> pred_logits [B,200,1], pred_boxes [B,200,4] (cx,cy,w,h in 0..1), pred_masks [B,200,288,288]
    (logits), presence_logit [B,1]. Score of a query = sigmoid(pred_logits) * sigmoid(presence_logit).

    This is Sam3Image.forward_grounding without the training-time matcher.
    """

    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, fpn_0, fpn_1, fpn_2, pos_2, language_features, language_padding,
                exemplar_boxes, exemplar_labels, exemplar_mask):
        from sam3.model.data_misc import FindStage
        from sam3.model.geometry_encoders import Prompt

        m = self.model
        B = int(fpn_2.shape[0])
        ids = torch.tensor(list(range(B)), dtype=torch.long, device=fpn_2.device)
        backbone_out = {
            "backbone_fpn": [fpn_0, fpn_1, fpn_2],
            "vision_pos_enc": [pos_2],  # only the last level's position code is used
            "language_features": language_features,
            "language_mask": language_padding > 0.5,
        }
        find = FindStage(img_ids=ids, text_ids=ids, input_boxes=None, input_boxes_mask=None,
                         input_boxes_label=None, input_points=None, input_points_mask=None)
        geo = Prompt(box_embeddings=exemplar_boxes, box_mask=exemplar_mask > 0.5,
                     box_labels=exemplar_labels.long())

        prompt, prompt_mask, backbone_out = m._encode_prompt(backbone_out, find, geo)
        backbone_out, enc, _ = m._run_encoder(backbone_out, find, prompt, prompt_mask)
        out = {"encoder_hidden_states": enc["encoder_hidden_states"]}
        out, hs = m._run_decoder(
            memory=out["encoder_hidden_states"], pos_embed=enc["pos_embed"],
            src_mask=enc["padding_mask"], out=out, prompt=prompt, prompt_mask=prompt_mask,
            encoder_out=enc)
        m._run_segmentation_heads(
            out=out, backbone_out=backbone_out, img_ids=find.img_ids,
            vis_feat_sizes=enc["vis_feat_sizes"], encoder_hidden_states=out["encoder_hidden_states"],
            prompt=prompt, prompt_mask=prompt_mask, hs=hs)
        return out["pred_logits"], out["pred_boxes"], out["pred_masks"], out["presence_logit_dec"]


class Esam3(nn.Module):
    """The whole model plus the three callables that mirror the ONNX graphs. They share weights
    with .model, so training .decoder trains .model's decoder parts."""

    def __init__(self, model):
        super().__init__()
        self.model = model
        # the wrappers hold the same Sam3Image; keep them out of the module tree so every
        # parameter is listed once (under .model)
        object.__setattr__(self, "image_encoder", ImageEncoder(model))
        object.__setattr__(self, "text_encoder", TextEncoder(model))
        object.__setattr__(self, "decoder", Decoder(model))
        for w in (self.image_encoder, self.text_encoder, self.decoder):
            w.training = model.training  # the wrappers have no state; set modes on .model

    def forward(self, image, tokens, exemplar_boxes=None, exemplar_labels=None, exemplar_mask=None):
        B, dev = image.shape[0], image.device
        fpn_0, fpn_1, fpn_2, _, _, pos_2 = self.image_encoder(image)
        lf, lp, _ = self.text_encoder(tokens)
        if exemplar_boxes is None:
            exemplar_boxes, exemplar_labels, exemplar_mask = no_exemplars(B, dev)
        return self.decoder(fpn_0, fpn_1, fpn_2, pos_2, lf, lp, exemplar_boxes, exemplar_labels, exemplar_mask)


def no_exemplars(batch=1, device="cpu"):
    """What the app feeds the decoder: no example boxes (all 8 slots marked unused)."""
    return (torch.zeros(SLOTS, batch, 4, device=device),
            torch.ones(SLOTS, batch, dtype=torch.long, device=device),
            torch.ones(batch, SLOTS, device=device))


def clear_position_cache(model):
    """The sine position codes are cached per feature size on first use (on that device). Clear
    before an ONNX export (so they are traced as ops, as in the app's files) or after .to()."""
    for mod in model.modules():
        if hasattr(mod, "cache") and isinstance(mod.cache, dict):
            mod.cache.clear()


def read_checkpoint(path=CKPT):
    """State dict of the checkpoint, with the source's key clean-up. weights_only=True: the file
    is plain tensors and containers, nothing is unpickled as code."""
    ck = torch.load(str(path), map_location="cpu", weights_only=True)
    if isinstance(ck, dict) and isinstance(ck.get("model"), dict):
        ck = ck["model"]
    sd = OrderedDict()
    for k, v in ck.items():
        if k.startswith("detector."):
            k = k[len("detector."):]
        sd[k.replace("student_trunk.", "")] = v
    return sd


def build_esam3(device="cpu"):
    """The bare architecture (random weights), eval mode."""
    mb = _import_source()
    model = mb.build_efficientsam3_image_model(
        checkpoint_path=None, load_from_HF=False, device="cpu", eval_mode=True,
        backbone_type="efficientvit", model_name="b1",
        text_encoder_type="MobileCLIP-S0", text_encoder_context_length=CTX,
        enable_segmentation=True, enable_inst_interactivity=False)
    return model.to(device)


def load_esam3(checkpoint=CKPT, decoder_state=None, device=None, verbose=True):
    """Build, load the checkpoint (must match key for key), optionally lay a fine-tuned decoder
    state dict over it (see decoder_state_dict), and return an Esam3 in eval mode."""
    if device is None:
        device = "cuda" if torch.cuda.is_available() else "cpu"
    model = build_esam3("cpu")
    sd = read_checkpoint(checkpoint)
    res = model.load_state_dict(sd, strict=False)
    if verbose:
        print(f"[esam3] {Path(checkpoint).name}: {len(sd)} tensors, "
              f"{len(res.missing_keys)} missing, {len(res.unexpected_keys)} unexpected")
    if res.missing_keys or res.unexpected_keys:
        raise RuntimeError(f"checkpoint does not match the model: missing {res.missing_keys[:5]}, "
                           f"unexpected {res.unexpected_keys[:5]}")
    if decoder_state is not None:
        load_decoder_state(model, decoder_state, verbose=verbose)
    model = model.to(device).eval()
    clear_position_cache(model)
    return Esam3(model)


# ---- parameter groups --------------------------------------------------------------------------

# group -> prefixes in Sam3Image's state dict. The first two are the encoder graphs; the rest
# live inside the decoder graph.
GROUPS = OrderedDict([
    ("image_encoder", ["backbone.vision_backbone."]),
    ("text_encoder", ["backbone.language_backbone."]),
    ("geometry_encoder", ["geometry_encoder."]),
    ("fusion_encoder", ["transformer.encoder."]),
    ("box_head", ["transformer.decoder.bbox_embed."]),
    ("presence_head", ["transformer.decoder.presence_token_head.",
                       "transformer.decoder.presence_token_out_norm."]),
    ("query_decoder", ["transformer.decoder."]),  # what is left of transformer.decoder
    ("scoring_head", ["dot_prod_scoring."]),
    ("mask_head", ["segmentation_head."]),
])
ENCODER_GROUPS = ("image_encoder", "text_encoder")
DECODER_GROUPS = tuple(g for g in GROUPS if g not in ENCODER_GROUPS)


def group_of(name):
    for g, prefixes in GROUPS.items():
        if any(name.startswith(p) for p in prefixes):
            return g
    raise KeyError(name)


def param_groups(model):
    """{group: [(name, parameter), ...]} over every parameter of the Sam3Image (or Esam3)."""
    model = getattr(model, "model", model) if isinstance(model, Esam3) else model
    out = OrderedDict((g, []) for g in GROUPS)
    for n, p in model.named_parameters():
        out[group_of(n)].append((n, p))
    return out


def decoder_parameters(model, groups=DECODER_GROUPS):
    """The parameters inside the decoder graph (or just the named groups), for an optimiser."""
    pg = param_groups(model)
    return [p for g in groups for _, p in pg[g]]


def freeze_encoders(model, train_groups=DECODER_GROUPS):
    """requires_grad only on the given decoder groups; everything else (both encoders) frozen."""
    for g, items in param_groups(model).items():
        for _, p in items:
            p.requires_grad_(g in train_groups)


def decoder_state_dict(model):
    """Just the decoder graph's tensors (what a fine-tune changes), for torch.save."""
    model = getattr(model, "model", model) if isinstance(model, Esam3) else model
    return OrderedDict((k, v.detach().cpu().clone()) for k, v in model.state_dict().items()
                       if group_of(k) in DECODER_GROUPS)


def load_decoder_state(model, state, verbose=True):
    """Lay a decoder state dict (path or dict, as from decoder_state_dict; a {"model": ...} wrap and
    a "model." key prefix are accepted) over the model. Encoder tensors in it are refused."""
    model = getattr(model, "model", model) if isinstance(model, Esam3) else model
    if isinstance(state, (str, os.PathLike)):
        state = torch.load(str(state), map_location="cpu", weights_only=True)
    if isinstance(state.get("model"), dict):
        state = state["model"]
    state = OrderedDict((k[len("model."):] if k.startswith("model.") else k, v) for k, v in state.items())
    own = model.state_dict()
    unknown = [k for k in state if k not in own]
    enc = [k for k in state if k in own and group_of(k) in ENCODER_GROUPS]
    if unknown or enc:
        raise RuntimeError(f"decoder state has {len(unknown)} unknown keys {unknown[:3]} and "
                           f"{len(enc)} encoder keys {enc[:3]}")
    model.load_state_dict(state, strict=False)
    if verbose:
        want = sum(1 for k in own if group_of(k) in DECODER_GROUPS)
        print(f"[esam3] decoder state: {len(state)} of {want} decoder tensors replaced")


def count_parameters(model):
    """{group: (parameter count, tensor count)}"""
    return OrderedDict((g, (sum(p.numel() for _, p in items), len(items)))
                       for g, items in param_groups(model).items())


if __name__ == "__main__":
    m = load_esam3(device="cpu")
    counts = count_parameters(m.model)
    total = sum(n for n, _ in counts.values())
    dec = sum(counts[g][0] for g in DECODER_GROUPS)
    for g, (n, t) in counts.items():
        where = "encoder graph" if g in ENCODER_GROUPS else "decoder graph"
        print(f"{g:18s} {n:12,d} parameters in {t:4d} tensors   ({where})")
    print(f"{'decoder graph':18s} {dec:12,d}")
    print(f"{'whole model':18s} {total:12,d}")
