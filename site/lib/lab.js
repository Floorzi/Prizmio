// CIELAB (D65) back to a screen hex, clamped to what a screen can show.
const Wn = [0.95047, 1, 1.08883];
const fi = (t) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
const unl = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
export function labToHex(L, a, b) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const X = Wn[0] * fi(fx), Y = Wn[1] * fi(fy), Z = Wn[2] * fi(fz);
  const rgb = [3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z, -0.969266 * X + 1.8760108 * Y + 0.041556 * Z, 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z];
  return "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(unl(Math.max(0, Math.min(1, v)))))).toString(16).padStart(2, "0")).join("");
}
