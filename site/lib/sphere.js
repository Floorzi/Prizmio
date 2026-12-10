// ColorSphere: three turns of a sphere stand for three specs. Turning it left or right goes round
// the color wheel, tipping it up or down raises or lowers LRV, and twisting it like a knob raises
// or lowers saturation. Pure, so the server and the browser pick the same paint.
import { oklch, saturation } from "../../engine/color.mjs";
import { lum } from "./ids.js";

export const SPHERE_START = { hue: 255, lrv: 22, sat: 46 };

// Each paint as a point in a cylinder: saturation is the distance from the gray core, hue the
// angle round it, LRV the height. In that space a hue difference counts for a lot on a vivid
// color and for nothing on a gray, which is how a paint deck reads.
const K = 0.85;
export function spherePoints(list) {
  return list.map((c) => {
    const h = oklch(c.hex).h, s = saturation(c.hex).pct / 100, l = (c.lrv ?? lum(c.hex) * 100) / 100, r = (h * Math.PI) / 180;
    return { c, s, x: K * s * Math.cos(r), y: K * s * Math.sin(r), z: l };
  });
}

// How far the sphere can turn: from the darkest paint to the lightest, and from gray up to the
// most saturated paint. Past those ends nothing new would come up, so the sphere stops there.
export function sphereLimits(points) {
  let l0 = 100, l1 = 0, s1 = 0;
  for (const p of points) { l0 = Math.min(l0, p.z * 100); l1 = Math.max(l1, p.z * 100); s1 = Math.max(s1, p.s * 100); }
  return { l0: Math.floor(l0), l1: Math.ceil(l1), s1: Math.ceil(s1) };
}

// The paint nearest a position.
export function nearestPaint(points, hue, lrv, sat) {
  const r = (hue * Math.PI) / 180, s = sat / 100, x = K * s * Math.cos(r), y = K * s * Math.sin(r), z = lrv / 100;
  let best = null, bd = Infinity;
  for (const p of points) {
    const dx = p.x - x, dy = p.y - y, dz = p.z - z, d = dx * dx + dy * dy + dz * dz;
    if (d < bd) { bd = d; best = p; }
  }
  return best?.c || null;
}

