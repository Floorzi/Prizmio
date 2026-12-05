// Mockup server: renders a Color Profile for any loaded color.
//   /                         index of sample colors
//   /paint/<brand>/<slug>     profile page (new, data-driven template)
//   /original                 the first hand-built Agreeable Gray prototype
import http from "node:http";import fs from "node:fs";import path from "node:path";import { fileURLToPath, pathToFileURL } from "node:url";
const dir = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(dir, ".."), port = 3004;
process.chdir(root);
const esc = (s) => String(s).replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
const shell = (body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>body{margin:0}</style></head><body>${body}</body></html>`;
const SAMPLES = { "sherwin-williams": ["agreeable-gray", "alabaster", "naval", "evergreen-fog", "tricorn-black", "coral-rose", "plum-dandy", "kingdom-gold", "sea-salt", "urbane-bronze"], behr: ["swiss-coffee", "cracked-pepper", "back-to-nature"], "benjamin-moore": ["white-dove", "hale-navy", "revere-pewter", "october-mist"], "farrow-ball": ["hague-blue", "setting-plaster"] };
http.createServer(async (q, r) => {
  const u = new URL(q.url, "http://x"), m = u.pathname.match(/^\/paint\/([a-z-]+)\/([a-z0-9-]+)\/?$/);
  const send = (code, html) => { r.writeHead(code, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); r.end(html); };
  try {
    // re-import on every request so data and code edits show without a restart
    const mod = await import(pathToFileURL(path.join(root, "scripts", "paint", "page-data.mjs")).href + "?t=" + fs.statSync(path.join(root, "scripts", "paint", "page-data.mjs")).mtimeMs);
    if (u.pathname === "/original") return send(200, fs.readFileSync(path.join(dir, "index.html"), "utf8"));
    if (m) {
      const d = mod.pageData(m[1], m[2]);
      if (!d) return send(404, shell(`<p style="font:16px sans-serif;padding:24px">No color "${esc(m[2])}" in ${esc(m[1])}. <a href="/">Back</a></p>`));
      const tpl = fs.readFileSync(path.join(dir, "src", "profile2.tpl.html"), "utf8");
      return send(200, shell(tpl.replace("__DATA__", () => JSON.stringify(d).replace(/</g, "\\u003c"))));
    }
    const db = mod.load();
    const list = Object.entries(db).map(([k, v]) => `<h2>${esc(v.brand)} <small>${v.count} colors</small></h2><p>${(SAMPLES[k] || []).filter((s) => v.bySlug.has(s)).map((s) => `<a href="/paint/${k}/${s}">${esc(v.bySlug.get(s).name)}</a>`).join(" · ")}</p>`).join("");
    send(200, shell(`<div style="font:16px/1.6 system-ui,sans-serif;padding:24px;max-width:760px"><h1>Color Profile mockup</h1><p>Any color works at /paint/&lt;brand&gt;/&lt;color-name&gt;. <a href="/original">Original Agreeable Gray prototype</a></p>${list}</div>`));
  } catch (e) { send(500, shell(`<pre style="padding:24px;white-space:pre-wrap">${esc(e.stack || e)}</pre>`)); }
}).listen(port, () => console.log("paint mockup on http://localhost:" + port));
