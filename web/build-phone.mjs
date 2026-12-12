// Builds the photo painter as plain files that run with no server: the wall finder (EfficientSAM3)
// runs on the phone itself, in a worker. Output goes to tmp/phone/ (not committed), ready to put
// on any static host.
//   node web/build-phone.mjs
// Needs models/esam3/ (see docs/wall-training-plan.md, "Not in git").
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(root, "tmp", "phone"), PART = 22 * 1024 * 1024; // as base64 text: under the 32 MiB a page file may hold
fs.rmSync(OUT, { recursive: true, force: true });
const put = (rel, data) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
// module scripts are named .js: some hosts serve .mjs with a type browsers refuse for modules
const js = (src) => src.replace(/(["'][^"'\n]+)\.mjs(["'])/g, "$1.js$2");

// ---- the page and its scripts, in the layout web/serve.mjs serves ----
let html = fs.readFileSync(path.join(root, "web/index.html"), "utf8");
html = html.replace('<script type="module" src="app.js"></script>', '<script type="module" src="local-api.js"></script>\n<script type="module" src="app.js"></script>');
if (!/claude:search/.test(html)) html = html.replace(/(<title>[^<]*<\/title>)/, '$1\n<meta name="claude:search" content="Paint My Photo: choose a photo of a room, tap a wall and see it repainted in any of thousands of real paint colors, with the light and shadows kept. A wall finder runs on the phone itself. Also called a room visualizer or wall color preview.">');
put("index.html", html);
for (const [from, to] of [["web/app.js", "app.js"], ["web/local-api.mjs", "local-api.js"], ["web/brain.mjs", "brain.js"]]) put(to, js(fs.readFileSync(path.join(root, from), "utf8")));
for (const f of ["recolor-gl", "recolor", "color", "esam3", "clip-tokenize", "walls", "select", "straighten"]) put(`engine/${f}.js`, js(fs.readFileSync(path.join(root, `engine/${f}.mjs`), "utf8")));
for (const f of ["color-math", "oklch"]) put(`scripts/paint/${f}.js`, js(fs.readFileSync(path.join(root, `scripts/paint/${f}.mjs`), "utf8")));
fs.copyFileSync(path.join(root, "mockup/brand/prizmio-icon.jpg"), path.join(OUT, "icon.jpg"));

// ---- every interior paint color, as /api/colors gives them ----
const BRANDS = ["sherwin-williams", "benjamin-moore", "behr", "farrow-ball"], brands = [], list = [];
BRANDS.forEach((k, b) => {
  const d = JSON.parse(fs.readFileSync(path.join(root, "data", "paint", k + ".json"), "utf8"));
  brands.push({ key: k, name: d.brand });
  for (const c of d.colors) if (c.hex && c.interior !== false) list.push([b, c.name, c.code || "", c.hex, c.lrv ?? null]);
});
put("colors.json", JSON.stringify({ brands, colors: list }));

// ---- ONNX Runtime: the build with WebGPU and wasm both (the page hands it the .wasm itself) ----
const ORT = path.join(root, "node_modules/onnxruntime-web/dist");
put("ort/ort.js", fs.readFileSync(path.join(ORT, "ort.bundle.min.mjs")));
const wasm = fs.readFileSync(path.join(ORT, "ort-wasm-simd-threaded.jsep.wasm"));
put("ort/ort-wasm.wasm", wasm);

// ---- the model, in parts ----
const M = path.join(root, "models/esam3");
const files = [["encoder", "efficientsam3_ev_m_image_encoder.onnx"], ["decoder", "efficientsam3_ev_m_decoder.onnx"], ["words", "words.bin"]];
const hash = crypto.createHash("sha256"), manifest = { version: "", runtimeBytes: wasm.length, files: [] };
for (const [name, file] of files) {
  const buf = fs.readFileSync(path.join(M, file)), parts = [];
  hash.update(buf);
  // base64 text: page hosts serve text and a few known file types, not raw binary
  for (let o = 0, i = 0; o < buf.length; o += PART, i++) { const p = `${name}.${i}.txt`, t = buf.subarray(o, o + PART).toString("base64"); put("models/" + p, t); parts.push(p); manifest.textBytes = (manifest.textBytes || 0) + t.length; }
  manifest.files.push({ name, bytes: buf.length, parts });
}
manifest.version = hash.digest("hex").slice(0, 12);
put("models/manifest.json", JSON.stringify(manifest));
fs.copyFileSync(path.join(M, "LICENSE"), path.join(OUT, "models/LICENSE.txt"));

let total = 0;
for (const f of fs.readdirSync(OUT, { recursive: true })) { const s = fs.statSync(path.join(OUT, f)); if (s.isFile()) total += s.size; }
console.log(`built ${OUT}: ${Math.round(total / 1048576)} MB`);
