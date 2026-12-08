// Room photos taken on phones, from Wikimedia Commons (free licences), into tmp/stock/phone/ (names p####).
//   node scripts/stock/stock-phone.mjs
// Commons keeps each file's camera details. Only photos whose details name a phone maker are kept;
// photos with no camera details are skipped rather than guessed (docs/wall-training-plan.md, step 1).
// Licence kept: CC0, CC BY, CC BY-SA, public domain. NC and ND are skipped.
import fs from "node:fs"; import path from "node:path"; import sharp from "sharp";
const OUT = "tmp/stock/phone", CR = "tmp/stock/credits-phone.json", UA = { "user-agent": "room-photo-testset/0.1" };
fs.mkdirSync(OUT, { recursive: true });
const credits = fs.existsSync(CR) ? JSON.parse(fs.readFileSync(CR, "utf8")) : {};
const seen = new Set(fs.existsSync(OUT + "/seen.json") ? JSON.parse(fs.readFileSync(OUT + "/seen.json", "utf8")) : []);
const PHONE = /apple|iphone|samsung|google|pixel|huawei|xiaomi|redmi|oneplus|oppo|vivo|motorola|moto |lg electronics|lge|htc|nokia|sony ?ericsson|realme|honor|zte|asus.*(zenfone|rog phone)|fairphone|nothing/i;
const NOTPHONE = /canon|nikon|olympus|fujifilm|panasonic|pentax|leica|ricoh|sigma|hasselblad|kodak|casio|gopro|dji|scanner|epson|hp |minolta|\bNX\d|\bEK-|galaxy camera|sony (?!ericsson)|\bILCE|\bDSC|\bSLT|\bNEX/i;
const Q = [
  "living room", "bedroom", "my bedroom", "my living room", "apartment interior", "home interior", "dining room home", "kitchen home interior", "home office desk room", "hallway home interior",
  "nursery room", "children's room interior", "guest room interior", "hotel room interior", "airbnb room", "student room dormitory", "flat interior room", "house interior wall", "painted wall room", "accent wall",
  "bathroom home interior", "attic room", "basement room home", "staircase home interior", "wallpaper room interior", "empty room apartment", "room renovation painting walls", "freshly painted room", "wohnzimmer", "schlafzimmer",
  "salon appartement", "chambre à coucher", "sala de estar", "dormitorio", "soggiorno casa", "camera da letto", "woonkamer", "slaapkamer", "pokój mieszkanie", "гостиная комната", "спальня", "リビング 部屋", "寝室",
  "kinderzimmer", "arbeitszimmer", "esszimmer", "flur wohnung", "küche wohnung", "obývací pokoj", "ložnice", "vardagsrum", "sovrum", "olohuone", "makuuhuone", "quarto casa", "sala apartamento", "oturma odası", "yatak odası",
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (u) => { for (let a = 0; a < 5; a++) { try { const r = await fetch(u, { headers: UA }); if (r.status === 429) { await sleep(20000); continue; } return await r.json(); } catch { await sleep(4000); } } return null; };
let nextId = Object.keys(credits).length;
for (const q of Q) {
  let cont = "", kept = 0, looked = 0;
  for (let page = 0; page < 6; page++) {
    const u = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q + " filetype:bitmap filemime:image/jpeg")}&gsrnamespace=6&gsrlimit=50${cont}&prop=imageinfo&iiprop=url|size|extmetadata|metadata&iiurlwidth=1600&format=json`;
    const r = await get(u); if (!r?.query) break;
    for (const p of Object.values(r.query.pages)) {
      if (seen.has(p.pageid)) continue; seen.add(p.pageid); looked++;
      const ii = p.imageinfo?.[0]; if (!ii || Math.max(ii.width, ii.height) < 1500 || !/jpe?g$/i.test(ii.url)) continue;
      const md = ii.extmetadata || {}, lic = md.LicenseShortName?.value || "";
      if (!/^(CC0|CC BY(-SA)? [\d.]+|Public domain)/i.test(lic) || /NC|ND/.test(lic)) continue;
      const ex = Object.fromEntries((ii.metadata || []).map((m) => [m.name, m.value]));
      const make = String(ex.Make || "").trim(), model = String(ex.Model || "").trim(), cam = (make + " " + model).trim();
      if (!cam || !PHONE.test(cam) || NOTPHONE.test(cam)) continue;
      try {
        const res = await fetch(ii.thumburl || ii.url, { headers: UA }); if (!res.ok) continue;
        const buf = Buffer.from(await res.arrayBuffer()), m = await sharp(buf).metadata();
        const name = `p${String(nextId++).padStart(4, "0")}`;
        fs.writeFileSync(path.join(OUT, name + ".jpg"), buf);
        credits[p.pageid] = { name, q, title: p.title, url: ii.descriptionurl, license: lic, artist: (md.Artist?.value || "").replace(/<[^>]+>/g, "").trim(), credit: (md.Credit?.value || "").replace(/<[^>]+>/g, "").trim().slice(0, 200), camera: cam, taken: ex.DateTimeOriginal || ex.DateTime || null, ow: ii.width, oh: ii.height, w: m.width, h: m.height };
        kept++;
      } catch {}
      await sleep(250);
    }
    if (!r.continue?.gsroffset) break; cont = `&gsroffset=${r.continue.gsroffset}`;
    await sleep(600);
  }
  console.log(q, "looked", looked, "kept", kept, "total", Object.keys(credits).length);
  fs.writeFileSync(CR, JSON.stringify(credits, null, 1)); fs.writeFileSync(OUT + "/seen.json", JSON.stringify([...seen]));
}
// contact sheets of 24, named
const list = Object.values(credits).sort((a, b) => a.name.localeCompare(b.name)), TW = 300, TH = 225;
for (let s = 0; s * 24 < list.length; s++) {
  const parts = [];
  for (const [k, c] of list.slice(s * 24, s * 24 + 24).entries()) {
    const t = await sharp(path.join(OUT, c.name + ".jpg")).rotate().resize(TW, TH, { fit: "contain", background: "#000" }).png().toBuffer();
    const lab = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="26"><rect width="80" height="26" fill="#000"/><text x="5" y="19" fill="#ff0" font-size="18" font-family="sans-serif">${c.name}</text></svg>`);
    parts.push({ input: t, left: (k % 6) * (TW + 4), top: Math.floor(k / 6) * (TH + 4) }, { input: lab, left: (k % 6) * (TW + 4), top: Math.floor(k / 6) * (TH + 4) });
  }
  await sharp({ create: { width: 6 * (TW + 4), height: 4 * (TH + 4), channels: 3, background: "#fff" } }).composite(parts).jpeg({ quality: 70 }).toFile(`${OUT}/sheet${String(s).padStart(2, "0")}.jpg`);
}
console.log("done", list.length);
