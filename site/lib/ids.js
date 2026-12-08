// One address-safe id per color, the same on the website and in the app: "agreeable-gray-sw-7029".
export const codeSlug = (code) => String(code).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const idOf = (c) => `${c.slug}-${codeSlug(c.code)}`;
export const BRANDS = [
  { key: "sherwin-williams", name: "Sherwin-Williams" },
  { key: "benjamin-moore", name: "Benjamin Moore" },
  { key: "behr", name: "Behr" },
  { key: "farrow-ball", name: "Farrow & Ball" },
];
export const brandName = (key) => BRANDS.find((b) => b.key === key)?.name;
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const lum = (hex) => { const n = parseInt(hex.replace("#", ""), 16); return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); };
// Text color that reads on a paint color.
export const ink = (hex) => (lum(hex) > 0.36 ? "#0b0b0b" : "#ffffff");
export const fl = (v) => (v == null ? "n/a" : v);
