// SAM 3 (Meta, SAM License; models/dl-sam3/LICENSE): finds every instance of a named thing in a
// photo ("wall", "window", "shelf"). Runs wherever ONNX Runtime runs; pass the runtime in.
//   const s3 = await createSam3(ort, { encoder, language, decoder, merges });
//   await s3.setImage(rgb1008)            // uint8, CHW [3,1008,1008], the photo stretched to square
//   const found = await s3.find("wall")   // [{ score, box, logits: Float32Array, width, height }]
// The image is studied once; each named thing after that costs one decoder run. The text side of a
// name does not depend on the photo, so it is worked out once and kept.
import { createClipTokenizer } from "./clip-tokenize.mjs";

export const SIZE = 1008;
const sigmoid = (v) => 1 / (1 + Math.exp(-Math.max(-80, Math.min(80, v))));

// words: optional answers for names worked out ahead of time (see wordsToBuffer), so the language
// encoder (1.6 GB) need not be loaded at all. language + merges are needed only for other names.
export async function createSam3(ort, { encoder, language, decoder, merges, words: known }) {
  const tok = merges ? createClipTokenizer(merges) : null, words = new Map(known || []);
  const decInputs = new Set(decoder.inputNames), capacity = (() => {
    const m = decoder.inputMetadata?.find?.((x) => x.name === "box_coords"); const d = m?.shape?.[0];
    return typeof d === "number" && d > 0 ? d : 1;
  })();
  let img = null;
  async function text(name) {
    if (!words.has(name)) {
      if (!language) throw new Error(`no text answer for "${name}" and no language encoder loaded`);
      const r = await language.run({ tokens: new ort.Tensor("int64", tok.tokenize(name, 32), [1, 32]) });
      const [mask, memory, embeds] = language.outputNames.map((k) => r[k]);
      words.set(name, { language_mask: mask, language_features: memory, language_embeds: embeds });
    }
    return words.get(name);
  }
  return {
    capacity, words, word: (name) => text(name),
    async setImage(rgb1008) {
      const r = await encoder.run({ [encoder.inputNames[0]]: new ort.Tensor("uint8", rgb1008, [3, SIZE, SIZE]) });
      const o = encoder.outputNames.map((k) => r[k]);
      img = { vision_pos_enc_0: o[0], vision_pos_enc_1: o[1], vision_pos_enc_2: o[2], backbone_fpn_0: o[3], backbone_fpn_1: o[4], backbone_fpn_2: o[5] };
    },
    // name: what to look for. points: optional [{x, y, add}] 0..1, to steer toward one instance.
    // Returns every candidate the model scored above minScore, best first, with its mask as logits
    // (positive = inside) at the model's own mask resolution.
    async find(name, { points = [], minScore = 0.3, outW = 288, outH = 288 } = {}) {
      if (!img) throw new Error("setImage first");
      const L = await text(name), n = Math.max(capacity, points.length, 1);
      const coords = new Float32Array(n * 4), labels = new BigInt64Array(n).fill(1n), masks = new Uint8Array(n).fill(1);
      points.forEach((p, i) => { coords.set([p.x, p.y, 0.01, 0.01], i * 4); labels[i] = p.add === false ? 0n : 1n; masks[i] = 0; });
      const feeds = {
        original_height: new ort.Tensor("int64", BigInt64Array.from([BigInt(outH)]), []),
        original_width: new ort.Tensor("int64", BigInt64Array.from([BigInt(outW)]), []),
        ...img, ...L,
        box_coords: new ort.Tensor("float32", coords, [n, 1, 4]),
        box_labels: new ort.Tensor("int64", labels, [n, 1]),
        box_masks: new ort.Tensor("bool", masks, [1, n]),
      };
      for (const k of Object.keys(feeds)) if (!decInputs.has(k)) delete feeds[k];
      const r = await decoder.run(feeds), out = [];
      if (r.pred_logits) {
        // raw outputs: one score per query (times "is it in the picture at all"), boxes as cx,cy,w,h
        const logits = r.pred_logits.data, presence = sigmoid(r.presence_logit_dec.data[0]);
        const pm = r.pred_masks, [, Q, mh, mw] = pm.dims, boxes = r.pred_boxes.data;
        for (let q = 0; q < Q; q++) {
          const score = sigmoid(logits[q]) * presence; if (!(score > minScore)) continue;
          const [cx, cy, w, h] = boxes.subarray(q * 4, q * 4 + 4);
          out.push({ score, box: [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], logits: pm.data.slice(q * mh * mw, (q + 1) * mh * mw), width: mw, height: mh });
        }
      } else {
        // processed outputs: boxes in pixels of (outW, outH), masks already thresholded
        const masksT = r[decoder.outputNames[2]], scores = r[decoder.outputNames[1]].data, boxes = r[decoder.outputNames[0]].data;
        const [N, , mh, mw] = masksT.dims;
        for (let q = 0; q < N; q++) {
          if (!(scores[q] > minScore)) continue;
          const lg = new Float32Array(mh * mw); for (let i = 0; i < lg.length; i++) lg[i] = masksT.data[q * mh * mw + i] ? 4 : -4;
          out.push({ score: scores[q], box: [boxes[q * 4] / outW, boxes[q * 4 + 1] / outH, boxes[q * 4 + 2] / outW, boxes[q * 4 + 3] / outH], logits: lg, width: mw, height: mh });
        }
      }
      return out.sort((a, b) => b.score - a.score);
    },
  };
}

// Text answers for a list of names, as one file: JSON header (name, tensor shapes) + raw tensors.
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
  const hl = buf.readUInt32LE(0), head = JSON.parse(buf.subarray(4, 4 + hl).toString()), out = new Map(); let o = 4 + hl;
  const ARR = { float32: Float32Array, bool: Uint8Array };
  for (const [name, e] of head) {
    const t = {};
    for (const [k, v] of Object.entries(e)) { const copy = new Uint8Array(buf.subarray(o, o + v.bytes)); o += v.bytes; t[k] = new ort.Tensor(v.type, new ARR[v.type](copy.buffer), v.dims); }
    out.set(name, t);
  }
  return out;
}
