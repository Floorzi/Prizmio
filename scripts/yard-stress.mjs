// Derive a separate stress set from real wall outlines. Never reads predictions.
// Keep the historical set intact so previous benchmark reports stay comparable.
import fs from "node:fs";
import sharp from "sharp";

const out = "tmp/yard/stress";
fs.mkdirSync(out, { recursive: true });
const walls = JSON.parse(fs.readFileSync("test-photos/dev/set.json"));
for (const wall of walls) {
  const { data: mask, info } = await sharp(wall.outline).greyscale().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const gray = await sharp(wall.photo).rotate().resize(W, H, { fit: "fill" }).greyscale().raw().toBuffer();
  // Hand-checked against the original 1024px photos. The bedroom turns at
  // the projection beside the lamp. The fireplace has a return beside the TV.
  const cut = {
    "c025.t0": (x,y) => x < 365 + y * 13 / 480,
    "c068.t0": (x,y) => x >= 810 - y * 24 / 550,
    "c019.t0": (x,y) => x < 20 && y >= 530, // upholstered bed at the left border
  }[wall.id];
  if (cut) {
    if (W !== 1024 || H !== (wall.id === "c019.t0" ? 680 : 768)) throw new Error(wall.id + " outline dimensions changed");
    for (let i = 0; i < mask.length; i++) if (cut(i % W, Math.floor(i / W))) mask[i] = 0;
    wall.outline = out + "/" + wall.id + ".png";
    await sharp(mask, { raw: { width: W, height: H, channels: 1 } }).png().toFile(wall.outline);
  }

  // Manhattan distance to anything other than wall, including the photo
  // border. Without the border, a 'middle' tap often lands at (0,0).
  const d = new Uint16Array(mask.length);
  for (let i = 0; i < d.length; i++) {
    if (mask[i] !== 255) continue;
    d[i] = 1 + Math.min(i % W ? d[i-1] : 0, i >= W ? d[i-W] : 0);
  }
  const candidates = [];
  for (let i = d.length - 1; i >= 0; i--) {
    const x = i % W, y = Math.floor(i / W);
    d[i] = Math.min(d[i], 1 + Math.min(x < W-1 ? d[i+1] : 0, y < H-1 ? d[i+W] : 0));
    if (d[i] >= 8 && x % 4 === 0 && y % 4 === 0) candidates.push(i);
  }
  wall.taps = [wall.taps[0]];
  function add(where, rank) {
    let best = -Infinity, point;
    for (const i of candidates) {
      const x = i % W, y = Math.floor(i / W);
      let distance = Infinity;
      for (const { tap } of wall.taps) distance = Math.min(distance, (x-tap[0]*W)**2 + (y-tap[1]*H)**2);
      if (distance < 20**2) continue;
      const value = rank(i, distance);
      if (value > best) { best = value; point = [(x+.5)/W, (y+.5)/H]; }
    }
    if (!point) throw new Error("Insufficient separated taps for " + wall.id);
    wall.taps.push({ tap: point, where });
  }
  add("interior", i => d[i]);
  add("shadow", i => -gray[i]);
  add("bright", i => gray[i]);
  add("edge", (i, distance) => distance / d[i]**2);
  for (let k = 0; k < 4; k++) add("spread", (i, distance) => distance);
}
fs.writeFileSync(out + "/set.json", JSON.stringify(walls, null, 2));
console.log(walls.length, "walls,", walls.reduce((n, w) => n + w.taps.length, 0), "taps");
