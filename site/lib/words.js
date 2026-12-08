// Plain-English sentences about two colors. Pure, so the server and the browser say the same thing.
import { hexToLab, deltaE2000, saturation } from "../../engine/color.mjs";

export const closeness = (d) => (d < 1 ? "nearly indistinguishable" : d < 2 ? "very close" : d < 3.5 ? "close" : d < 6 ? "similar" : "clearly different");
const PLAIN = ["Neutral", "White", "Black"];

// How b differs from a: ["slightly lighter", "warmer"]
export function differences(a, b) {
  const A = hexToLab(a.hex), B = hexToLab(b.hex);
  const dl = B.L - A.L, db = B.b - A.b, da = B.a - A.a, bits = [];
  const amt = (v, s, m) => (Math.abs(v) < s ? "slightly " : Math.abs(v) > m ? "much " : "");
  if (Math.abs(dl) >= 0.3) bits.push([amt(dl, 4, 12), dl > 0 ? "lighter" : "darker"]);
  if (PLAIN.includes(a.family)) {
    if (Math.abs(db) >= 0.3) bits.push([amt(db, 3, 10), db > 0 ? "warmer" : "cooler"]);
    if (Math.abs(da) >= 1.5) bits.push([amt(da, 3, 10), da > 0 ? "pinker" : "greener"]);
  } else {
    const dc = Math.hypot(B.a, B.b) - Math.hypot(A.a, A.b);
    if (Math.abs(dc) >= 3) bits.push([Math.abs(dc) < 8 ? "slightly " : "", dc > 0 ? "more vivid" : "more muted"]);
  }
  const parts = bits.map((b2, k) => (k && b2[0] === bits[k - 1][0] ? "" : b2[0]) + b2[1]);
  return { parts, dE: deltaE2000(A, B) };
}
export const joinWords = (p) => (p.length > 2 ? p.slice(0, -1).join(", ") + " and " + p[p.length - 1] : p.join(" and "));

export function verdict(a, b) {
  const { parts, dE } = differences(a, b);
  return `${b.n} ${parts.length ? "is " + joinWords(parts) + " than " + a.n : "matches " + a.n + " in lightness and color"}. The two are ${closeness(dE)}.`;
}
export const satPct = (hex) => saturation(hex).pct;
export const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
