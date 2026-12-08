// Screenshots of the web export at phone size, with headless Chrome.
//   npx expo export --platform web && node scripts/shots.mjs
// Chrome will not open a window narrower than 500px, so each screen is shown inside a 390px frame
// (the same approach as site/scripts/shot.mjs; the frame page is served from the same origin). Saved and Compare are filled through a seed page
// on the same origin, which writes the app's storage and then opens the screen.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, "..", "dist"), dir = path.join(here, "..", "shots");
const PORT = 3020, W = 390, H = 844;
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".ttf": "font/ttf", ".png": "image/png", ".ico": "image/x-icon" };
const fwd = (s) => s.split(path.sep).join("/");

const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/__seed") {
    const state = JSON.stringify({ saved: (u.searchParams.get("saved") || "").split(",").filter(Boolean), compare: (u.searchParams.get("compare") || "").split(",").filter(Boolean) });
    res.writeHead(200, { "content-type": "text/html" });
    return res.end(`<script>localStorage.setItem("prizmio.v1", ${JSON.stringify(state)}); location.replace(${JSON.stringify(u.searchParams.get("to") || "/")});</script>`);
  }
  if (u.pathname === "/__wrap") {
    res.writeHead(200, { "content-type": "text/html" });
    return res.end(`<!doctype html><body style="margin:0;background:#888"><iframe src="${u.searchParams.get("src")}" style="width:${W}px;height:${u.searchParams.get("h")}px;border:0;display:block"></iframe>`);
  }
  let f = path.join(dist, decodeURIComponent(u.pathname));
  if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, "index.html");
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});

async function shot(name, p, { h = H, dark = false } = {}) {
  const target = `http://localhost:${PORT}/__wrap?` + new URLSearchParams({ src: p, h });
  const out = fwd(path.join(dir, `${name}.png`));
  const prof = fwd(path.join(process.env.TEMP || "/tmp", "prizmio-app-shot-" + Date.now()));
  const args = ["--headless=new", "--hide-scrollbars", "--force-device-scale-factor=2", `--user-data-dir=${prof}`, `--window-size=500,${h}`, "--virtual-time-budget=9000", `--screenshot=${out}`];
  if (dark) args.push("--force-dark-mode");
  await run(CHROME, [...args, target], { timeout: 60000 });
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
  console.log(out, fs.statSync(out).size);
}

fs.mkdirSync(dir, { recursive: true });
await new Promise((r) => server.listen(PORT, r));
const seed = (to, o = {}) => "/__seed?" + new URLSearchParams({ to, ...o });
const A = "agreeable-gray-sw-7029", B = "revere-pewter-hc-172", C = "hale-navy-hc-154", D = "swiss-coffee-12";
const only = process.argv[2];
const all = [
  ["colors", "/"],
  ["profile", `/color/${A}`],
  ["profile-full", `/color/${A}`, { h: 2500 }],
  ["profile-dark-color", `/color/${C}`],
  ["compare-empty", "/compare"],
  ["compare-two", seed("/compare", { compare: `${A},${B}` }), { h: 1100 }],
  ["compare-four", seed("/compare", { compare: `${A},${B},${C},${D}` }), { h: 1200 }],
  ["pick", "/pick?slot=0"],
  ["paint", "/paint"],
  ["saved-empty", "/saved"],
  ["saved", seed("/saved", { saved: `${A},${B},${C},${D}` })],
  ["photo", "/photo"],
  ["colors-dark", "/", { dark: true }],
  ["profile-dark", `/color/${A}`, { dark: true, h: 2500 }],
];
try { for (const [name, p, o] of all) if (!only || name.startsWith(only)) await shot(name, p, o); }
finally { server.close(); }
