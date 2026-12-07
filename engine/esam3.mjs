// EfficientSAM3 (phone-sized SAM 3; SAM License, models/esam3/LICENSE): finds every instance of a
// named thing in a photo ("wall", "window", "shelf"). Runs wherever ONNX Runtime runs.
//   const s3 = await createEsam3(ort, { encoder, decoder, words, textEncoder?, merges? });
//   await s3.setImage(rgb1008)            // uint8 RGB, HWC, the photo stretched to 1008 x 1008
//   const found = await s3.find("wall")   // [{ score, box, logits, width, height }] best first
// The photo is studied once (encoder); each name after that is one decoder run. A name's text side
// does not depend on the photo: it is worked out once ahead of time (wordsToBuffer) so the phone
// never needs the text encoder.
import { createClipTokenizer } from "./clip-tokenize.mjs";

export const SIZE = 1008, CTX = 16, SLOTS = 8;
const sigmoid = (v) => 1 / (1 + Math.exp(-Math.max(-80, Math.min(80, v))));
// How the photo is fed in and which way the padding flags run. Set from what works (tmp/es-probe).
export const CONV = { norm: "pm1", padOne: true };

export async function createEsam3(ort, { encoder, decoder, textEncoder, merges, words: known }) {
  const tok = merges ? createClipTokenizer(merges) : null, words = new Map(known || []);
  let img = null;
  async function text(name) {
    if (!words.has(name)) {
      if (!textEncoder || !tok) throw new Error(`no text answer for "${name}"`);
      const r = await textEncoder.run({ tokens: new ort.Tensor("int64", tok.tokenize(name, CTX), [1, CTX]) });
      words.set(name, { language_features: r.language_features, language_padding: r.language_padding });
    }
    return words.get(name);
  }
  return {
    words, word: (name) => text(name),
    async setImage(rgb) {
      const n = SIZE * SIZE, x = new Float32Array(3 * n);
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const v = rgb[i * 3 + c] / 255; x[c * n + i] = CONV.norm === "pm1" ? v * 2 - 1 : v; }
      const r = await encoder.run({ image: new ort.Tensor("float32", x, [1, 3, SIZE, SIZE]) });
      img = { fpn_0: r.fpn_0, fpn_1: r.fpn_1, fpn_2: r.fpn_2, pos_2: r.pos_2 };
    },
    // Every candidate above minScore, best first; logits are the mask (positive = inside) at 288 x 288.
    async find(name, { minScore = 0.3 } = {}) {
      if (!img) throw new Error("setImage first");
      const L = await text(name);
      const r = await decoder.run({
        ...img, ...L,
        exemplar_boxes: new ort.Tensor("float32", new Float32Array(SLOTS * 4), [SLOTS, 1, 4]),
        exemplar_labels: new ort.Tensor("int64", new BigInt64Array(SLOTS).fill(1n), [SLOTS, 1]),
        exemplar_mask: new ort.Tensor("float32", new Float32Array(SLOTS).fill(CONV.padOne ? 1 : 0), [1, SLOTS]),
      });
      const presence = sigmoid(r.presence_logit.data[0]), logits = r.pred_logits.data, boxes = r.pred_boxes.data;
      const [, Q, mh, mw] = r.pred_masks.dims, out = [];
      for (let q = 0; q < Q; q++) {
        const score = sigmoid(logits[q]) * presence; if (!(score > minScore)) continue;
        const [cx, cy, w, h] = boxes.subarray(q * 4, q * 4 + 4);
        out.push({ score, box: [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], logits: r.pred_masks.data.slice(q * mh * mw, (q + 1) * mh * mw), width: mw, height: mh });
      }
      out.sort((a, b) => b.score - a.score);
      // the same thing found twice: keep the better one
      const keep = [];
      for (const f of out) if (!keep.some((k) => iou(k, f) > 0.7)) keep.push(f);
      return keep;
    },
  };
}
function iou(a, b) {
  let i = 0, u = 0; const A = a.logits, B = b.logits;
  for (let k = 0; k < A.length; k += 3) { const x = A[k] > 0, y = B[k] > 0; if (x && y) i++; if (x || y) u++; }
  return u ? i / u : 0;
}

// Text answers for a list of names as one file: JSON header (name, tensor shapes) + raw float32 data.
export function wordsToBuffer(words) {
  const head = [], parts = [];
  for (const [name, t] of words) {
    const e = {}; for (const [k, v] of Object.entries(t)) { const b = Buffer.from(v.data.buffer, v.data.byteOffset, v.data.byteLength); e[k] = { type: v.type, dims: v.dims, bytes: b.length }; parts.push(b); }
    head.push([name, e]);
  }
  const h = Buffer.from(JSON.stringify(head)), len = Buffer.alloc(4); len.writeUInt32LE(h.length);
  return Buffer.concat([len, h, ...parts]);
}
export function wordsFromBuffer(ort, buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const hl = dv.getUint32(0, true), head = JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl))), out = new Map(); let o = 4 + hl;
  for (const [name, e] of head) {
    const t = {};
    for (const [k, v] of Object.entries(e)) { const copy = Uint8Array.prototype.slice.call(u8, o, o + v.bytes); o += v.bytes; t[k] = new ort.Tensor(v.type, new Float32Array(copy.buffer), v.dims); }
    out.set(name, t);
  }
  return out;
}
