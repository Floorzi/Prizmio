// Tap-to-select surfaces with SAM 2.1 (Apache 2.0). Runs wherever ONNX Runtime runs: pass in the
// runtime (onnxruntime-web in the browser, onnxruntime-node in tests, the native runtime in the apps).
// The photo is analysed once (about a second); after that every tap is answered in milliseconds.
const SIZE = 1024, MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

// rgba: 8-bit RGBA of the photo already resized to exactly 1024x1024 (stretched, not cropped).
export function toModelInput(rgba1024) {
  const n = SIZE * SIZE, out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (rgba1024[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  return out;
}

export async function createSegmenter(ort, encoderSession, decoderSession) {
  let emb = null;
  return {
    // Analyse a photo. rgba1024: see toModelInput.
    async setImage(rgba1024) {
      const r = await encoderSession.run({ pixel_values: new ort.Tensor("float32", toModelInput(rgba1024), [1, 3, SIZE, SIZE]) });
      emb = { "image_embeddings.0": r["image_embeddings.0"], "image_embeddings.1": r["image_embeddings.1"], "image_embeddings.2": r["image_embeddings.2"] };
    },
    // points: [{ x, y, add }] with x and y as 0..1 across the photo; add=false removes an area.
    // Returns the model's three candidate masks as 256x256 logits (positive = selected), best first
    // by the model's own confidence, plus that confidence.
    async select(points) {
      if (!emb) throw new Error("setImage first");
      const P = points.length, xy = new Float32Array(P * 2), lab = new BigInt64Array(P);
      points.forEach((p, i) => { xy[i * 2] = p.x * SIZE; xy[i * 2 + 1] = p.y * SIZE; lab[i] = p.add === false ? 0n : 1n; });
      const r = await decoderSession.run({
        input_points: new ort.Tensor("float32", xy, [1, 1, P, 2]),
        input_labels: new ort.Tensor("int64", lab, [1, 1, P]),
        input_boxes: new ort.Tensor("float32", new Float32Array(0), [1, 0, 4]),
        ...emb,
      });
      const m = r.pred_masks, [, , k, h, w] = m.dims, scores = Array.from(r.iou_scores.data);
      return Array.from({ length: k }, (_, i) => ({ logits: m.data.subarray(i * h * w, (i + 1) * h * w), width: w, height: h, score: scores[i] }))
        .sort((a, b) => b.score - a.score);
    },
  };
}

// Stretch a low-resolution logit mask over the photo and turn it into soft 0..255 coverage.
// The edge is a smooth ramp kept narrow; refineCoverage then fits it to the photo.
export function maskToCoverage(mask, width, height, softness = 0.35) {
  const out = new Uint8Array(width * height), { logits, width: mw, height: mh } = mask;
  for (let y = 0; y < height; y++) {
    const fy = Math.max(0, Math.min(mh - 1, ((y + 0.5) * mh) / height - 0.5)), y0 = Math.floor(fy), y1 = Math.min(mh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.max(0, Math.min(mw - 1, ((x + 0.5) * mw) / width - 0.5)), x0 = Math.floor(fx), x1 = Math.min(mw - 1, x0 + 1), tx = fx - x0;
      const v = (logits[y0 * mw + x0] * (1 - tx) + logits[y0 * mw + x1] * tx) * (1 - ty) + (logits[y1 * mw + x0] * (1 - tx) + logits[y1 * mw + x1] * tx) * ty;
      out[y * width + x] = Math.round(255 / (1 + Math.exp(-v / softness)));
    }
  }
  return out;
}

// ---- Edge refinement ----
// The model's mask is 256 pixels wide, so on a phone photo its edge is several pixels off and
// slightly grainy. refineCoverage snaps that edge onto the real edges in the photo (a guided
// filter: He, Sun, Tang 2010), so paint stops exactly at trim, frames and furniture.
// coverage: Uint8 0..255 per pixel. rgba: the photo. Returns Uint8 0..255.
function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let acc = 0; const row = y * w;
    for (let x = -r; x <= r; x++) acc += src[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) { tmp[row + x] = acc / (2 * r + 1); acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)]; }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) { out[y * w + x] = acc / (2 * r + 1); acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; }
  }
  return out;
}
export function refineCoverage(coverage, rgba, width, height, { scale = 4, radius = 4, eps = 0.0008 } = {}) {
  const w = Math.ceil(width / scale), h = Math.ceil(height / scale), n = w * h;
  const I = new Float32Array(n), P = new Float32Array(n), cnt = new Float32Array(n);
  const lum = (i) => (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, j = Math.floor(y / scale) * w + Math.floor(x / scale);
    I[j] += lum(i); P[j] += coverage[i] > 127 ? 1 : 0; cnt[j]++;
  }
  for (let j = 0; j < n; j++) { I[j] /= cnt[j]; P[j] /= cnt[j]; }
  const mI = boxBlur(I, w, h, radius), mP = boxBlur(P, w, h, radius);
  const II = new Float32Array(n), IP = new Float32Array(n);
  for (let j = 0; j < n; j++) { II[j] = I[j] * I[j]; IP[j] = I[j] * P[j]; }
  const mII = boxBlur(II, w, h, radius), mIP = boxBlur(IP, w, h, radius);
  const A = new Float32Array(n), B = new Float32Array(n);
  for (let j = 0; j < n; j++) { A[j] = (mIP[j] - mI[j] * mP[j]) / (mII[j] - mI[j] * mI[j] + eps); B[j] = mP[j] - A[j] * mI[j]; }
  const mA = boxBlur(A, w, h, radius), mB = boxBlur(B, w, h, radius);
  const out = new Uint8Array(width * height);
  const at = (arr, fx, fy) => {
    const x0 = Math.max(0, Math.min(w - 1, Math.floor(fx))), y0 = Math.max(0, Math.min(h - 1, Math.floor(fy))), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
    const tx = Math.max(0, Math.min(1, fx - x0)), ty = Math.max(0, Math.min(1, fy - y0));
    return (arr[y0 * w + x0] * (1 - tx) + arr[y0 * w + x1] * tx) * (1 - ty) + (arr[y1 * w + x0] * (1 - tx) + arr[y1 * w + x1] * tx) * ty;
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, fx = (x + 0.5) / scale - 0.5, fy = (y + 0.5) / scale - 0.5;
    let q = at(mA, fx, fy) * lum(i) + at(mB, fx, fy);
    q = Math.max(0, Math.min(1, (q - 0.25) / 0.5)); q = q * q * (3 - 2 * q); // firm up the middle, keep a soft edge
    out[i] = Math.round(q * 255);
  }
  return out;
}
