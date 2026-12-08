// Screenshot a page of the running site with headless Chrome.
//   node scripts/shot.mjs <path> <name> [width] [height]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const [p = "/", name = "home", w = "1440", h = "900"] = process.argv.slice(2);
const fwd = (s) => s.split(path.sep).join("/");
const dir = path.resolve("shots");
fs.mkdirSync(dir, { recursive: true });
// Chrome will not open a window narrower than 500px, so phone widths are shown inside a frame.
const url = "http://localhost:3010/" + (p === "." ? "" : p);
let target = url, win = w;
if (+w < 500) { const wrap = path.join(dir, `wrap-${name}.html`); fs.writeFileSync(wrap, `<!doctype html><body style="margin:0;background:#888"><iframe src="${url}" style="width:${w}px;height:${h}px;border:0;display:block"></iframe>`); target = "file:///" + fwd(wrap); win = 500; }
const out = fwd(path.join(dir, `${name}.png`));
const prof = fwd(path.join(process.env.TEMP || "/tmp", "prizmio-shot-" + Date.now()));
execFileSync("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--hide-scrollbars", "--force-device-scale-factor=1", `--user-data-dir=${prof}`, `--window-size=${win},${h}`, "--virtual-time-budget=8000", `--screenshot=${out}`, target], { stdio: "ignore" });
try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
console.log(out, fs.statSync(out).size);
