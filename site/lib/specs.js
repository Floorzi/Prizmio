// The featured specs: the one short set of numbers shown wherever a color is summarized
// (the hold preview, the drag comparison, and any new feature that needs "the specs").
//
//   LRV · Saturation · RGB · Hex     always these four, always in this order.
//
// Not the model number (color code): that belongs on the color's own page, not in a summary.
// To change what counts as featured, change it here and every feature follows.
import { saturation } from "../../engine/color.mjs";

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// c: any color with { hex, lrv } -> [[label, value], ...]
export const featuredSpecs = (c) => [
  ["LRV", c.lrv == null ? "n/a" : String(c.lrv)],
  ["Saturation", saturation(c.hex).pct + "%"],
  ["RGB", rgbOf(c.hex).join(", ")],
  ["Hex", c.hex.toUpperCase()],
];
