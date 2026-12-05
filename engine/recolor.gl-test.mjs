// Proves the WebGL shader gives the same pixels as the reference recolorPixel().
// Renders a test image through RECOLOR_GLSL in headless Chrome and compares every pixel.
// Skips (exit 0) when Chrome is not installed, so the other tests still run anywhere.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { recolorImage, RECOLOR_GLSL } from "./recolor.mjs";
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
const CASES = [["#d1cbc1", "#2f3d4c"], ["#2f3d4c", "#edeae0"], ["#edeae0", "#2f2f30"], ["#95978a", "#ed7b6c"], ["#2f2f30", "#d1cbc1"]];
const cases = CASES.map(([base, target]) => ({ base: hexToLinear(base), target: hexToLinear(target), name: `${base} -> ${target}`, want: [...recolorImage(rgba, mask, { base, target })] }));

const html = `<!doctype html><meta charset="utf-8"><body><script>
const W=${W},H=${H},rgba=new Uint8Array(${JSON.stringify([...rgba])}),mask=new Uint8Array(${JSON.stringify([...mask])}),cases=${JSON.stringify(cases)};
const out=[];
try{
const cv=document.createElement("canvas");cv.width=W;cv.height=H;
const gl=cv.getContext("webgl",{premultipliedAlpha:false,preserveDrawingBuffer:true,antialias:false});
if(!gl) throw new Error("no webgl");
const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o};
const p=gl.createProgram();
gl.attachShader(p,sh(gl.VERTEX_SHADER,"attribute vec2 a;varying vec2 vUv;void main(){vUv=a*0.5+0.5;gl_Position=vec4(a,0.0,1.0);}"));
gl.attachShader(p,sh(gl.FRAGMENT_SHADER,${JSON.stringify(RECOLOR_GLSL)}));
gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));gl.useProgram(p);
gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
const loc=gl.getAttribLocation(p,"a");gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
const tex=(unit,fmt,data)=>{gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());gl.texImage2D(gl.TEXTURE_2D,0,fmt,W,H,0,fmt,gl.UNSIGNED_BYTE,data);for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE)};
tex(0,gl.RGBA,rgba);tex(1,gl.LUMINANCE,mask);
gl.uniform1i(gl.getUniformLocation(p,"uImage"),0);gl.uniform1i(gl.getUniformLocation(p,"uMask"),1);gl.viewport(0,0,W,H);
for(const c of cases){
  gl.uniform3fv(gl.getUniformLocation(p,"uBase"),c.base);gl.uniform3fv(gl.getUniformLocation(p,"uTarget"),c.target);
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  const got=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,got);
  let worst=0,over=0;for(let i=0;i<got.length;i++){const d=Math.abs(got[i]-c.want[i]);if(d>worst)worst=d;if(d>1)over++}
  out.push({name:c.name,worst,over});
}
}catch(e){out.push({error:String(e)})}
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
