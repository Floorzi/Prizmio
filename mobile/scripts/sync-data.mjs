// Copies the website's color index into the app bundle: site/public/colors.json -> mobile/assets/colors.json.
// Rebuilds the index first, so the app always ships the same colors as the website.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.join(here, "..", "..", "site");
const src = path.join(site, "public", "colors.json");
const dst = path.join(here, "..", "assets", "colors.json");
try { execFileSync(process.execPath, [path.join(site, "scripts", "build-index.mjs")], { stdio: "inherit" }); }
catch (e) { if (!fs.existsSync(src)) throw e; console.warn("build-index failed, using the existing colors.json"); }
fs.copyFileSync(src, dst);
const j = JSON.parse(fs.readFileSync(dst, "utf8"));
console.log("assets/colors.json", j.c.length, "colors,", Math.round(fs.statSync(dst).size / 1024), "KB");
