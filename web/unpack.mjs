// Widens weights packed by web/pack-model.py (float32 tensors stored as float16) back to the
// model's external data file, byte for byte in its layout.
let F16 = null;
function table() {
  const t = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023;
    t[h] = e === 0 ? s * f * 2 ** -24 : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * 2 ** (e - 15);
  }
  return t;
}
export function unpack(pack, info) {
  F16 ??= table();
  const out = new Uint8Array(info.size); let p = 0;
  for (const [off, n, f32] of info.tensors) {
    if (f32) {
      const k = n / 4, src = new Uint16Array(pack.buffer.slice(pack.byteOffset + p, pack.byteOffset + p + k * 2)), dst = new Float32Array(out.buffer, off, k);
      for (let i = 0; i < k; i++) dst[i] = F16[src[i]];
      p += k * 2;
    } else { out.set(pack.subarray(p, p + n), off); p += n; }
  }
  return out;
}
