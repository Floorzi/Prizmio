// More candidate room photos from Wikimedia Commons (free licences) into tmp/stock/cand/ (names w###).
//   node scripts/stock/stock-commons.mjs
import fs from "node:fs"; import path from "node:path"; import sharp from "sharp";
const OUT = "tmp/stock/cand", CR = "tmp/stock/credits-commons.json", UA = { "user-agent": "prizmio-test/0.1 (photo test set)" };
const credits = fs.existsSync(CR) ? JSON.parse(fs.readFileSync(CR, "utf8")) : {};
const Q = ["living room interior home", "bedroom interior house", "apartment living room", "kitchen interior home", "dining room interior house", "home office room", "child bedroom", "painted wall living room", "bathroom interior home", "accent wall"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const q of Q) {
  const u = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q + " filetype:bitmap")}&gsrnamespace=6&gsrlimit=40&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1400&format=json`;
  let r; try { r = await (await fetch(u, { headers: UA })).json(); } catch (e) { console.log("fail", q, e.message); continue; }
  for (const p of Object.values(r.query?.pages || {})) {
    const ii = p.imageinfo?.[0]; if (!ii || credits[p.pageid] || ii.width < 1000 || !/jpe?g$/i.test(ii.url)) continue;
    const md = ii.extmetadata || {}, lic = md.LicenseShortName?.value || "";
    if (!/CC|Public domain|PD/i.test(lic) || /NC|ND/.test(lic)) continue;
    try {
      const res = await fetch(ii.thumburl || ii.url, { headers: UA }); if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer()), m = await sharp(buf).metadata();
      const name = `w${Object.keys(credits).length.toString().padStart(3, "0")}`;
      fs.writeFileSync(path.join(OUT, name + ".jpg"), buf);
      credits[p.pageid] = { name, q, title: p.title, url: ii.descriptionurl, license: lic, artist: (md.Artist?.value || "").replace(/<[^>]+>/g, "").trim(), camera: null, w: m.width, h: m.height };
    } catch {}
    await sleep(300);
  }
  console.log(q, Object.keys(credits).length);
  fs.writeFileSync(CR, JSON.stringify(credits, null, 1));
}
