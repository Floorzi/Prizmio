import assert from "node:assert/strict";
import { wallAt } from "./walls.mjs";
import { tapSelect3 } from "./select.mjs";

// Decoder fixtures isolate selection decisions from ONNX and the image scorer.
const width = 64, height = 64, n = width * height;
const mask = (inside, strength = 2) => ({
  score: 0.8, width, height,
  logits: Float32Array.from({ length: n }, (_, i) => inside(i % width, Math.floor(i / width)) ? strength : -5),
});
const scene = (...walls) => ({ width, height, walls, exclude: null, rgb: new Uint8Array(n * 3).fill(150) });
const left = mask(x => x < 32);
const right = mask(x => x >= 32);
const both = mask(() => true, 4);
const a = { x: .2, y: .5 }, b = { x: .8, y: .5 };
for (const room of [scene(both, left, right), scene(right, left, both), scene(both, left)]) {
  const first = wallAt(room, a), second = wallAt(room, b);
  assert(first[10] > 0 && first[50] <= 0, "left tap stays on its own plane");
  assert(second[50] > 0 && second[10] <= 0, "right tap stays on its own plane");
  assert(both.logits.every(v => v === 4), "shared detection unchanged");
}
const weakBorder = scene(both, mask((x, y) => x < 32 && y >= 2));
weakBorder.walls[0] = mask((x, y) => y >= 1, 4);
const border = wallAt(weakBorder, { x: 0, y: 0 });
assert(border[201] > 0 && border[245] <= 0, "inset tap resolves a weak photo border");
assert.equal(wallAt(scene(), a), null);

// A faint patch directly under a fingertip must not beat a confident
// wall just two cells away, or pull paint over a real gap.
const small = { ...mask((x, y) => x === 32 && y === 32), score: .15 };
const partial = mask(x => x < 31);
const center = { x: .5, y: .5 };
assert(wallAt(scene(partial, small), center)[5] < 0);
partial.logits[32 * width + 32] = -.2;
assert(wallAt(scene(partial, small), center)[5] > 0);

const upper = mask((x, y) => y < 20);
const lower = mask((x, y) => y >= 22);
const rail = scene(upper, lower);
assert(wallAt(rail, b)[4] < 0, "a same-color ceiling stays separate");
rail.rgb.fill(25, 20 * width * 3, 22 * width * 3);
for (const y of [.1, .8]) {
  const result = wallAt(rail, { x: .5, y });
  assert(result[4] > 0 && result[n-4] > 0, "matching paint reconnects across the rail");
  assert(result[21 * width] < 0, "the rail stays clean");
}
rail.rgb.fill(200, 0, 20 * width * 3);
assert(wallAt(rail, b)[4] < 0, "different paint stays separate");

const room = scene(both, left, right);
const preview = taps => tapSelect3({ room, taps, width, height, preview: true, rgba: new Uint8ClampedArray(n * 4).fill(150) }).coverage;
assert(preview([a, b])[50] > 127, "explicitly adding the other wall works");
assert(preview([a, b, { ...b, add: false }])[50] < 128, "explicit subtraction works");
console.log("Wall selection tests passed");
