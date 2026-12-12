// Compare identical point suites and show one image pair per changed tap.
// Usage: node scripts/wall-compare.mjs before after
import fs from "node:fs";
import sharp from "sharp";

const tags = process.argv.slice(2);
if (tags.length !== 2 || tags.some(tag => !/^[a-z0-9_-]+$/i.test(tag))) {
  throw new Error("Expected two suite tags");
}
const [before, after] = tags.map(tag => JSON.parse(fs.readFileSync("tmp/suite/" + tag + ".json", "utf8")));
if (Object.keys(before.photos).sort().join() !== Object.keys(after.photos).sort().join()) {
  throw new Error("Different photo sets");
}
const rows = [];
let gains = 0, losses = 0;
for (const [photo, { res }] of Object.entries(after.photos)) {
  const baseline = before.photos[photo].res;
  if (baseline.length !== res.length) throw new Error("Different taps on " + photo);
  for (const [k, tap] of res.entries()) {
    const changes = [];
    for (const kind of ["paint", "keep", "other"]) {
      const prev = baseline[k][kind];
      if (prev.length !== tap[kind].length) throw new Error("Different points on " + photo);
      for (const [i, value] of tap[kind].entries()) {
        if ((value >= .5) === (prev[i] >= .5)) continue;
        const improved = (value >= .5) === (kind === "paint");
        if (improved) gains++;
        else losses++;
        changes.push((improved ? "+" : "-") + kind + "[" + i + "]");
      }
    }
    if (changes.length) {
      rows.push(photo + "-" + k);
      console.log(photo, k, changes.join(" "));
    }
  }
}
console.log(gains, "points fixed,", losses, "regressed");
if (rows.length) {
  const background = "#14191e", items = [];
  for (const [i, row] of rows.entries()) {
    for (const [j, tag] of tags.entries()) {
      const input = await sharp("tmp/suite/" + tag + "-" + row + ".jpg")
        .resize(550, 360, { fit: "contain", background }).png().toBuffer();
      items.push({ input, left: j * 558, top: 50 + i * 368 });
    }
  }
  const header = '<svg width="1108" height="50" xmlns="http://www.w3.org/2000/svg"><g fill="white" font-family="Arial" font-size="22"><text x="18" y="32">Before</text><text x="576" y="32">Revised wall selection</text></g></svg>';
  items.push({ input: Buffer.from(header), left: 0, top: 0 });
  await sharp({ create: { width: 1108, height: 42 + 368 * rows.length, channels: 3, background } })
    .composite(items).jpeg({ quality: 92 }).toFile("tmp/suite/" + tags.join("-") + ".jpg");
}
