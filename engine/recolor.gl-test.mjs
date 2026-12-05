// Proves the WebGL shader gives the same pixels as the reference recolorPixel().
// Renders a test image through RECOLOR_GLSL in headless Chrome and compares every pixel.
// Skips (exit 0) when Chrome is not installed, so the other tests still run anywhere.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { recolorLayers, RECOLOR_GLSL } from "./recolor.mjs";
import { hexToLinear } from "./color.mjs";

const CHROME = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"].find((p) => p && fs.existsSync(p));
if (!CHROME) { console.log("skip: Chrome not found (set CHROME to its path)"); process.exit(0); }

const W = 48, H = 32, N = W * H;
// every kind of pixel: shadows to blown highlights, tinted light, a soft-edged mask
let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const rgba = new Uint8ClampedArray(N * 4), mask = new Uint8Array(N);
for (let i = 0; i < N; i++) {
  const x = i % W, v = Math.round((x / (W - 1)) * 255);
  rgba[i * 4] = Math.min(255, Math.round(v * (0.8 + 0.4 * rnd()))); rgba[i * 4 + 1] = Math.min(255, Math.round(v * (0.8 + 0.4 * rnd()))); rgba[i * 4 + 2] = Math.min(255, Math.round(v * (0.8 + 0.4 * rnd()))); rgba[i * 4 + 3] = 255;
  mask[i] = (i / W) % 4 < 1 ? Math.round(rnd() * 255) : 255;
}
const masks = new Uint8Array(N * 4);
for (let i = 0; i < N; i++) { masks[i * 4] = mask[i]; masks[i * 4 + 2] = i % W > W / 2 ? 255 - mask[i] : 0; }
const P = (base, target) => ({ base: hexToLinear(base), target: hexToLinear(target) });
const CASES = [
  ["#d1cbc1 -> #2f3d4c", [P("#d1cbc1", "#2f3d4c")]], ["#2f3d4c -> #edeae0", [P("#2f3d4c", "#edeae0")]], ["#edeae0 -> #2f2f30", [P("#edeae0", "#2f2f30")]],
  ["#95978a -> #ed7b6c", [P("#95978a", "#ed7b6c")]], ["#2f2f30 -> #d1cbc1", [P("#2f2f30", "#d1cbc1")]],
  ["two surfaces at once", [P("#d1cbc1", "#2f3d4c"), null, P("#edeae0", "#95978a")]],
  ["before/after slider at 40%", [P("#d1cbc1", "#2f3d4c")], 0.4],
];
const cases = CASES.map(([name, layers, split = 0]) => {
  const want = recolorLayers(rgba, masks, layers);
  // left of the slider the original shows through
  for (let i = 0; i < N; i++) if (((i % W) + 0.5) / W < split) for (let c = 0; c < 3; c++) want[i * 4 + c] = rgba[i * 4 + c];
  return { name, layers, split, want: [...want] };
});
const rendererSrc = fs.readFileSync(new URL("./recolor-gl.mjs", import.meta.url), "utf8").replace(/^import .*$/m, "").replace(/export function/g, "function").replace("glsl = RECOLOR_GLSL", "glsl");

const html = `<!doctype html><meta charset="utf-8"><body><script>
${rendererSrc}
const W=${W},H=${H},rgba=new Uint8Array(${JSON.stringify([...rgba])}),masks=new Uint8Array(${JSON.stringify([...masks])}),cases=${JSON.stringify(cases)};
const out=[];
try{
  const r=createRecolorRenderer(document.createElement("canvas"),${JSON.stringify(RECOLOR_GLSL)});
  for(const k of [r.gl.TEXTURE0,r.gl.TEXTURE1]){r.gl.activeTexture(k);r.gl.texParameteri(r.gl.TEXTURE_2D,r.gl.TEXTURE_MIN_FILTER,r.gl.NEAREST);r.gl.texParameteri(r.gl.TEXTURE_2D,r.gl.TEXTURE_MAG_FILTER,r.gl.NEAREST)}
  r.setImage(rgba,W,H);r.setMasks(masks,W,H);
  for(const c of cases){
    for(let n=0;n<4;n++){const L=c.layers[n];r.setLayer(n,L?L.base:null,L?L.target:null)}
    r.setSplit(c.split);r.render();
    const got=r.readPixels();
    let worst=0,over=0;for(let i=0;i<got.length;i++){const d=Math.abs(got[i]-c.want[i]);if(d>worst)worst=d;if(d>1)over++}
    out.push({name:c.name,worst,over});
  }
}catch(e){out.push({error:String(e&&e.stack||e)})}
document.body.textContent="PZRESULT"+JSON.stringify(out)+"PZEND";
</script>`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pz-gl-"));
const file = path.join(dir, "t.html");
fs.writeFileSync(file, html);
let dom = "";
try {
  dom = execFileSync(CHROME, ["--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", `--user-data-dir=${path.join(dir, "profile")}`, "--virtual-time-budget=5000", "--dump-dom", "file:///" + file.replace(/\\/g, "/")], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60000 });
} finally {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}
const m = /PZRESULT(.*?)PZEND/s.exec(dom);
if (!m) { console.log("FAIL no result from Chrome"); process.exit(1); }
const res = JSON.parse(m[1].replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&"));
let fail = 0;
for (const r of res) {
  if (r.error) { fail++; console.log("FAIL", r.error); continue; }
  const ok = r.worst <= 1;
  if (!ok) fail++;
  console.log(`${ok ? "ok  " : "FAIL"} shader matches reference: ${r.name}  worst difference ${r.worst} of 255 steps${r.over ? `, ${r.over} values over 1` : ""}`);
}
console.log(fail ? `\n${fail} FAILED` : "\nAll passed");
process.exit(fail ? 1 : 0);
