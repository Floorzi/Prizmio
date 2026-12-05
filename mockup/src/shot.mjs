// usage: node shot.mjs <light|dark> <outPrefix> ; renders the page in a true 390px viewport (iframe) and slices it
import fs from "node:fs";import {execFileSync} from "node:child_process";import path from "node:path";
const mode=process.argv[2]||"light",out=process.argv[3]||"m",W=390,H=11000;
let h=fs.readFileSync("local-preview.html","utf8");
const dbg=`<script>setTimeout(()=>{${mode==="dark"?'document.body.dataset.gallery="dark";gallery="Dark";map();wheel();':''}
const iw=document.documentElement.clientWidth,bad=[];document.querySelectorAll("body *").forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.right>iw+1&&!e.closest(".ch")&&getComputedStyle(e).position!=="fixed")bad.push((e.id?"#"+e.id:e.className||e.tagName)+" "+Math.round(r.right))});
const d=document.createElement("div");d.style.cssText="position:absolute;top:0;left:0;z-index:99;background:#c00;color:#fff;font:11px monospace;padding:2px 4px";d.textContent="vw "+iw+" scrollW "+document.documentElement.scrollWidth+" docH "+document.documentElement.scrollHeight+" over:"+[...new Set(bad)].slice(0,8).join(", ");document.body.appendChild(d)},1500)</script>`;
fs.writeFileSync("local-m.html",h.replace("</body>",dbg+"</body>"));
fs.writeFileSync("wrap.html",`<!doctype html><html><body style="margin:0;background:#888"><iframe src="local-m.html" style="width:${W}px;height:${H}px;border:0;display:block"></iframe></body></html>`);
const dir=process.cwd().replace(/\\/g,"/");
execFileSync("C:/Program Files/Google/Chrome/Application/chrome.exe",["--headless=new","--disable-gpu","--hide-scrollbars",`--user-data-dir=${dir}/crm-${Date.now()}`,`--window-size=${W+10},${H}`,"--virtual-time-budget=9000","--allow-file-access-from-files",`--screenshot=${dir}/${out}-full.png`,`file:///${dir}/wrap.html`],{stdio:"ignore"});
console.log("shot",fs.statSync(`${out}-full.png`).size);
