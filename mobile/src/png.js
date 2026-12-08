// Reads the pixels of a small PNG given as base64. Used to sample a color from a photo without a
// native pixel-reading module: the photo is cropped to a tiny patch, saved as PNG, and decoded here.
// Supports 8 and 16 bit, gray / RGB / palette / with alpha, non-interlaced.

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function base64ToBytes(s) {
  s = s.replace(/^data:[^,]*,/, "").replace(/[^A-Za-z0-9+/]/g, "");
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const a = B64.indexOf(s[i]), b = B64.indexOf(s[i + 1]), c = i + 2 < s.length ? B64.indexOf(s[i + 2]) : -1, d = i + 3 < s.length ? B64.indexOf(s[i + 3]) : -1;
    out[o++] = (a << 2) | (b >> 4);
    if (c >= 0) out[o++] = ((b & 15) << 4) | (c >> 2);
    if (d >= 0) out[o++] = ((c & 3) << 6) | d;
  }
  return out.subarray(0, o);
}

// ---- inflate (RFC 1951) ----
const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function huffman(lengths) {
  const count = new Uint16Array(16), offs = new Uint16Array(16), symbol = new Uint16Array(lengths.length);
  for (const l of lengths) count[l]++;
  count[0] = 0;
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
  lengths.forEach((l, s) => { if (l) symbol[offs[l]++] = s; });
  return { count, symbol };
}

export function inflate(src) {
  let pos = 0, bit = 0, nbits = 0;
  const out = [];
  const bits = (n) => { while (nbits < n) { if (pos >= src.length) throw new Error("PNG data ends early"); bit |= src[pos++] << nbits; nbits += 8; } const v = bit & ((1 << n) - 1); bit >>>= n; nbits -= n; return v; };
  const decode = (h) => { let code = 0, first = 0, index = 0; for (let len = 1; len < 16; len++) { code |= bits(1); const c = h.count[len]; if (code - c < first) return h.symbol[index + (code - first)]; index += c; first = (first + c) << 1; code <<= 1; } throw new Error("Bad PNG data"); };
  let last = 0;
  while (!last) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bit = 0; nbits = 0;
      const len = src[pos] | (src[pos + 1] << 8); pos += 4;
      for (let i = 0; i < len; i++) out.push(src[pos++]);
      continue;
    }
    if (type === 3) throw new Error("Bad PNG data");
    let lit, dist;
    if (type === 1) {
      const l = []; for (let i = 0; i < 288; i++) l.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8);
      lit = huffman(l); dist = huffman(new Array(30).fill(5));
    } else {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = new Array(19).fill(0);
      for (let i = 0; i < nc; i++) cl[ORDER[i]] = bits(3);
      const ch = huffman(cl), l = [];
      while (l.length < nl + nd) {
        const s = decode(ch);
        if (s < 16) l.push(s);
        else { const prev = s === 16 ? l[l.length - 1] : 0, rep = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); for (let i = 0; i < rep; i++) l.push(prev); }
      }
      lit = huffman(l.slice(0, nl)); dist = huffman(l.slice(nl, nl + nd));
    }
    for (;;) {
      const s = decode(lit);
      if (s < 256) { out.push(s); continue; }
      if (s === 256) break;
      const len = LEN_BASE[s - 257] + bits(LEN_EXTRA[s - 257]), ds = decode(dist), d = DIST_BASE[ds] + bits(DIST_EXTRA[ds]);
      for (let i = 0; i < len; i++) out.push(out[out.length - d]);
    }
  }
  return Uint8Array.from(out);
}

// -> { width, height, pixels: [[r, g, b, a], ...] } with channels 0..255
export function decodePng(bytes) {
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50) throw new Error("Not a PNG");
  const u32 = (p) => ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
  let p = 8, width = 0, height = 0, depth = 8, type = 6, interlace = 0, palette = null;
  const idat = [];
  while (p < bytes.length) {
    const len = u32(p), name = String.fromCharCode(bytes[p + 4], bytes[p + 5], bytes[p + 6], bytes[p + 7]), d = p + 8;
    if (name === "IHDR") { width = u32(d); height = u32(d + 4); depth = bytes[d + 8]; type = bytes[d + 9]; interlace = bytes[d + 12]; }
    else if (name === "PLTE") palette = bytes.subarray(d, d + len);
    else if (name === "IDAT") idat.push(bytes.subarray(d, d + len));
    else if (name === "IEND") break;
    p = d + len + 4;
  }
  if (interlace || depth < 8) throw new Error("Unsupported PNG");
  const z = new Uint8Array(idat.reduce((s, c) => s + c.length, 0));
  let o = 0; for (const c of idat) { z.set(c, o); o += c.length; }
  const raw = inflate(z.subarray(2)); // skip the zlib header
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], bps = depth / 8, bpp = ch * bps, stride = width * bpp;
  const img = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], line = y * (stride + 1) + 1, row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? img[row + x - bpp] : 0, b = y ? img[row - stride + x] : 0, c = y && x >= bpp ? img[row - stride + x - bpp] : 0;
      let v = raw[line + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      img[row + x] = v & 255;
    }
  }
  const pixels = [];
  for (let i = 0; i < width * height; i++) {
    const at = (k) => img[i * bpp + k * bps]; // the high byte of a 16-bit channel
    if (type === 3) { const k = at(0) * 3; pixels.push([palette[k], palette[k + 1], palette[k + 2], 255]); }
    else if (type === 0 || type === 4) pixels.push([at(0), at(0), at(0), type === 4 ? at(1) : 255]);
    else pixels.push([at(0), at(1), at(2), type === 6 ? at(3) : 255]);
  }
  return { width, height, pixels };
}
