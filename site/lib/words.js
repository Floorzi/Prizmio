// Plain-English sentences about two colors. Pure, so the server and the browser say the same thing.
import { hexToLab, deltaE2000, saturation, matchLabel, matchScore, paintLab } from "../../engine/color.mjs";

// the Match Score label for a difference (engine: scripts/paint/color-math.mjs)
export const closeness = matchLabel;
const PLAIN = ["Neutral", "White", "Black"];

// How b differs from a: ["slightly lighter", "warmer"]
export function differences(a, b) {
  const A = paintLab(a), B = paintLab(b);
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
  return `${b.n} ${parts.length ? "is " + joinWords(parts) + " than " + a.n : "matches " + a.n + " in lightness and color"}. The two are ${closeness(dE)}, a Match Score of ${matchScore(dE)}.`;
}
export const satPct = (hex) => saturation(hex).pct;
export const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// The one difference a person would notice first, in a word or two, for the match lists:
// Lighter / Darker, Warmer / Cooler, More Green (the color it is) / More Neutral. Each is weighted the way
// CIE94 weighs lightness, chroma and hue (a chroma or hue step counts for less in a strong color).
export function mainDifference(a, b) {
  const A = paintLab(a), B = paintLab(b), C = Math.hypot(A.a, A.b), da = B.a - A.a, db = B.b - A.b;
  const dl = B.L - A.L;
  let dc, warm;
  if (C < 6) { dc = Math.hypot(B.a, B.b) - C; warm = db; } // near-neutral: warmth is yellow against blue
  else {
    const ua = A.a / C, ub = A.b / C, dh = -da * ub + db * ua, h = (Math.atan2(A.b, A.a) * 180 / Math.PI + 360) % 360;
    dc = da * ua + db * ub; warm = (h >= 70 && h < 250 ? -1 : 1) * dh; // turning toward orange is warmer
  }
  const s = [["L", Math.abs(dl)], ["C", Math.abs(dc) / (1 + 0.045 * C)], ["W", Math.abs(warm) / (1 + 0.015 * C)]].sort((p, q) => q[1] - p[1])[0];
  if (s[1] < 0.5) return "Nearly Identical";
  return s[0] === "L" ? (dl > 0 ? "Lighter" : "Darker") : s[0] === "C" ? (dc > 0 ? "More " + hueWord(B) : "More Neutral") : warm > 0 ? "Warmer" : "Cooler";
}

// The plain color word for a Lab color's hue, used for "More Green" / "Less Green".
function hueWord({ L, a, b }) {
  const h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
  if (h >= 345 || h < 40) return L > 65 ? "Pink" : "Red";
  if (h < 70) return "Orange";
  if (h < 100) return "Yellow";
  if (h < 190) return "Green";
  if (h < 295) return "Blue";
  return L > 70 ? "Pink" : "Purple";
}
