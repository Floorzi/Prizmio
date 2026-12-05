// Depth for a photo, from Depth Anything V2 Small (Apache 2.0). Returns "disparity": larger = nearer.
// A flat surface (a wall, a ceiling) shows up as a flat ramp in this map, which is what lets
// engine/select.mjs tell one wall from the next and a wall from the ceiling when they share a color.
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

// The size the model wants for a photo: long side about 518, both sides multiples of 14.
export function depthSize(width, height, long = 518) {
  const s = long / Math.max(width, height), r = (v) => Math.max(14, Math.round((v * s) / 14) * 14);
  return { width: r(width), height: r(height) };
}

// rgba: the photo already resized to depthSize(). Returns { data: Float32Array, width, height }.
export async function estimateDepth(ort, session, rgba, width, height) {
  const n = width * height, x = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (rgba[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  const r = await session.run({ pixel_values: new ort.Tensor("float32", x, [1, 3, height, width]) });
  const t = r.predicted_depth, [, h, w] = t.dims;
  return { data: Float32Array.from(t.data), width: w, height: h };
}
