// Color-word lists ("sage green paint colors"). Our own classification from each color's measured
// lightness (L, 0 to 1), strength (C) and hue angle (h) in OKLCH, the same rule for every brand.
const hue = (lo, hi) => (o) => (lo <= hi ? o.h >= lo && o.h < hi : o.h >= lo || o.h < hi);
const all = (...fs) => (c, o) => fs.every((f) => f(o, c));
const L = (lo, hi) => (o) => o.L >= lo && o.L < hi;
const C = (lo, hi) => (o) => o.C >= lo && o.C < hi;
const fam = (...names) => (o, c) => names.includes(c.family);
export const FAMILIES = [
  { slug: "white", name: "White", test: all(fam("White")) },
  { slug: "off-white", name: "Off-white", test: all(L(0.9, 0.965), C(0.008, 0.03), hue(50, 115)) },
  { slug: "cream", name: "Cream", test: all(L(0.9, 0.97), C(0.025, 0.06), hue(75, 105)) },
  { slug: "beige", name: "Beige", test: all(L(0.74, 0.89), C(0.022, 0.055), hue(60, 95)) },
  { slug: "greige", name: "Greige", test: all(L(0.62, 0.86), C(0.008, 0.024), hue(55, 105)) },
  { slug: "taupe", name: "Taupe", test: all(L(0.45, 0.7), C(0.012, 0.04), hue(25, 80)) },
  { slug: "neutral", name: "Neutral", test: all(fam("Neutral")) },
  { slug: "light-gray", name: "Light gray", test: all(L(0.78, 0.9), C(0, 0.012)) },
  { slug: "gray", name: "Gray", test: all(L(0.4, 0.9), C(0, 0.014)) },
  { slug: "charcoal", name: "Charcoal", test: all(L(0.27, 0.42), C(0, 0.02)) },
  { slug: "black", name: "Black", test: all(fam("Black")) },
  { slug: "sage-green", name: "Sage green", test: all(L(0.58, 0.8), C(0.022, 0.06), hue(118, 160)) },
  { slug: "olive-green", name: "Olive green", test: all(L(0.38, 0.62), C(0.04, 0.1), hue(100, 126)) },
  { slug: "forest-green", name: "Forest green", test: all(L(0.25, 0.5), C(0.03, 0.12), hue(130, 176)) },
  { slug: "dark-green", name: "Dark green", test: all(L(0.2, 0.42), C(0.025, 0.14), hue(115, 180)) },
  { slug: "light-green", name: "Light green", test: all(L(0.82, 0.95), C(0.02, 0.09), hue(115, 165)) },
  { slug: "mint-green", name: "Mint green", test: all(L(0.82, 0.94), C(0.03, 0.09), hue(150, 180)) },
  { slug: "green", name: "Green", test: all(fam("Green")) },
  { slug: "teal", name: "Teal", test: all(L(0.35, 0.68), C(0.045, 0.16), hue(180, 216)) },
  { slug: "aqua", name: "Aqua", test: all(L(0.72, 0.92), C(0.03, 0.12), hue(180, 215)) },
  { slug: "light-blue", name: "Light blue", test: all(L(0.8, 0.94), C(0.018, 0.07), hue(216, 265)) },
  { slug: "blue-gray", name: "Blue gray", test: all(L(0.45, 0.78), C(0.012, 0.04), hue(216, 265)) },
  { slug: "navy-blue", name: "Navy blue", test: all(L(0.2, 0.4), C(0.02, 0.13), hue(232, 280)) },
  { slug: "dark-blue", name: "Dark blue", test: all(L(0.2, 0.42), C(0.03, 0.16), hue(225, 280)) },
  { slug: "blue", name: "Blue", test: all(fam("Blue")) },
  { slug: "lavender", name: "Lavender", test: all(L(0.7, 0.9), C(0.025, 0.09), hue(285, 320)) },
  { slug: "purple", name: "Purple", test: all(fam("Purple")) },
  { slug: "mauve", name: "Mauve", test: all(L(0.5, 0.75), C(0.025, 0.07), hue(320, 360)) },
  { slug: "blush-pink", name: "Blush pink", test: all(L(0.82, 0.93), C(0.02, 0.055), hue(0, 45)) },
  { slug: "pink", name: "Pink", test: all(fam("Pink")) },
  { slug: "burgundy", name: "Burgundy", test: all(L(0.25, 0.42), C(0.06, 0.16), hue(0, 26)) },
  { slug: "red", name: "Red", test: all(fam("Red")) },
  { slug: "terracotta", name: "Terracotta", test: all(L(0.48, 0.66), C(0.06, 0.115), hue(30, 50)) },
  { slug: "orange", name: "Orange", test: all(fam("Orange")) },
  { slug: "mustard-yellow", name: "Mustard yellow", test: all(L(0.62, 0.8), C(0.1, 0.17), hue(78, 98)) },
  { slug: "pale-yellow", name: "Pale yellow", test: all(L(0.9, 0.98), C(0.04, 0.1), hue(90, 110)) },
  { slug: "yellow", name: "Yellow", test: all(fam("Yellow")) },
  { slug: "tan", name: "Tan", test: all(L(0.62, 0.78), C(0.035, 0.075), hue(60, 88)) },
  { slug: "brown", name: "Brown", test: all(fam("Brown")) },
  { slug: "dark-brown", name: "Dark brown", test: all(L(0.22, 0.4), C(0.02, 0.07), hue(30, 80)) },
];
export const familySlug = (f) => `${f.slug}-paint-colors`;
