// Writes public/paint/: the photo painter (web/), its color engine and the colors it offers.
// The painter is a page of its own, shown inside /paint. Its paths are moved under /paint, its
// AI requests go to /paint-api (sent on to the model's computer, see next.config.mjs) and it
// offers only the colors the site lists.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..", ".."), out = path.join(here, "..", "public", "paint");
const put = (rel, text) => { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
for (const f of ["engine/recolor-gl.mjs", "engine/recolor.mjs", "engine/color.mjs", "scripts/paint/color-math.mjs", "scripts/paint/oklch.mjs"]) put(f, read(f));
put("index.html", read("web/index.html").replace('src="/app.js"', 'src="/paint/app.js"'));
put("app.js", read("web/app.js").replaceAll('"/engine/', '"/paint/engine/').replaceAll('"/api/photo"', '"/paint-api/photo"').replaceAll('"/api/tap"', '"/paint-api/tap"').replace('"/api/colors"', '"/paint/colors.json"')
  + "\n// the site hands over the photo chosen from its camera menu\nwindow.prizmioOpen = openFile;\nif (parent !== window) parent.postMessage('prizmio:paint-ready', location.origin);\n");
const j = JSON.parse(fs.readFileSync(path.join(here, "..", "public", "colors.json"), "utf8"));
put("colors.json", JSON.stringify({ brands: j.brands.map((b) => ({ key: b.key, name: b.name })), colors: j.c.map((r) => [r[5], r[0], r[1] || "", "#" + r[2], r[3]]) }));
console.log("paint/", fs.readdirSync(out).length, "files");
