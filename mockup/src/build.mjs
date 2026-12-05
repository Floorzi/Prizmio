import fs from "node:fs";
const t=fs.readFileSync("profile.tpl.html","utf8"),d=fs.readFileSync("profile-data.json","utf8");
const out=t.replace("__DATA__",()=>d);fs.writeFileSync("agreeable-gray-profile.html",out);
fs.writeFileSync("chk2.js",out.match(/<script>([\s\S]*)<\/script>/)[1]);
fs.writeFileSync("local-preview.html",'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style></head><body>'+out+"</body></html>");
console.log(out.length);
