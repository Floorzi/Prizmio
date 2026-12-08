// Collect candidate room photos (Creative Commons, commercial-use OK) from Openverse into
// tmp/stock/cand/, plus credits.json and contact sheets to pick from.
//   node scripts/stock/stock-fetch.mjs
import fs from "node:fs"; import path from "node:path"; import sharp from "sharp";
const OUT = "tmp/stock/cand"; fs.mkdirSync(OUT, { recursive: true });
const Q = ["living room", "bedroom wall", "kitchen", "dining room", "home office", "nursery room", "apartment living room", "hallway house", "bathroom wall", "family room", "guest bedroom", "studio apartment"];
const credits = fs.existsSync("tmp/stock/credits.json") ? JSON.parse(fs.readFileSync("tmp/stock/credits.json", "utf8")) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const q of Q) {
  for (const page of [1, 2]) {
    const u = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license_type=commercial&page_size=20&page=${page}&source=flickr`;
    let r = null; for (let a = 0; a < 8 && !r; a++) { try { r = await (await fetch(u, { headers: { "user-agent": "prizmio-test/0.1" } })).json(); } catch { await sleep(8000); } } if (!r) { console.log("fail", q, page); continue; }
    for (const it of r.results || []) {
      if (credits[it.id] || (it.width && it.width < 900)) continue;
      try {
        const res = await fetch(it.url, { headers: { "user-agent": "prizmio-test/0.1" } }); if (!res.ok) continue;
        const buf = Buffer.from(await res.arrayBuffer()), m = await sharp(buf).metadata();
        if (m.width < 900 && m.height < 900) continue;
        const name = `c${Object.keys(credits).length.toString().padStart(3, "0")}`;
        fs.writeFileSync(path.join(OUT, name + ".jpg"), buf);
        credits[it.id] = { name, q, title: it.title, attribution: it.attribution, url: it.foreign_landing_url, license: it.license, w: m.width, h: m.height };
      } catch {}
    }
    console.log(q, page, Object.keys(credits).length);
    fs.writeFileSync("tmp/stock/credits.json", JSON.stringify(credits, null, 1));
    await sleep(1500);
  }
}
// contact sheets of 24, numbered
const list = Object.values(credits).sort((a, b) => a.name.localeCompare(b.name)), TW = 300, TH = 225;
for (let s = 0; s * 24 < list.length; s++) {
  const parts = [];
  for (const [k, c] of list.slice(s * 24, s * 24 + 24).entries()) {
    const t = await sharp(path.join(OUT, c.name + ".jpg")).rotate().resize(TW, TH, { fit: "contain", background: "#000" }).png().toBuffer();
    const lab = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="70" height="26"><rect width="70" height="26" fill="#000"/><text x="5" y="19" fill="#ff0" font-size="18" font-family="sans-serif">${c.name}</text></svg>`);
    parts.push({ input: t, left: (k % 6) * (TW + 4), top: Math.floor(k / 6) * (TH + 4) }, { input: lab, left: (k % 6) * (TW + 4), top: Math.floor(k / 6) * (TH + 4) });
  }
  await sharp({ create: { width: 6 * (TW + 4), height: 4 * (TH + 4), channels: 3, background: "#fff" } }).composite(parts).jpeg({ quality: 70 }).toFile(`tmp/stock/sheet${s}.jpg`);
}
console.log("done", list.length);
