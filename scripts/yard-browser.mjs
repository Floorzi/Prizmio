import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Exercise the same browser decode, canvas resampling and JPEG encoder as web/app.js.
// Write a separate input manifest, retaining the original outlines and coordinates.
const chrome = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const set = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const out = "tmp/yard/browser";
fs.mkdirSync(out, { recursive: true });
const dir = fs.mkdtempSync(path.resolve(out, "run-"));
const uploads = new Map();
const code = fs.readFileSync("web/app.js", "utf8");
const max = Number(code.match(/const MAX = (\d+)/)?.[1]);
const quality = Number(code.match(/toBlob\(ok, "image\/jpeg", ([\d.]+)/)?.[1]);
if (!max || !quality) throw new Error("Check browser upload settings in web/app.js");
for (const wall of set) {
  if (!uploads.has(wall.photo)) {
    const file = path.join(dir, "upload.html");
    const src = fs.readFileSync(wall.photo).toString("base64");
    fs.writeFileSync(file, `<!doctype html><body><img src="data:image/jpeg;base64,${src}">
    <script>
    window.onload = () => {
      const img = document.images[0], c = document.createElement('canvas');
      const s = Math.min(1, ${max}/Math.max(img.naturalWidth,img.naturalHeight));
      c.width = Math.round(img.naturalWidth*s);
      c.height = Math.round(img.naturalHeight*s);
      c.getContext('2d',{willReadFrequently:true}).drawImage(img,0,0,c.width,c.height);
      document.body.textContent = c.toDataURL('image/jpeg', ${quality});
    };
    </script>`);
    const dom = execFileSync(chrome, ["--headless=new", "--disable-background-networking",
      "--user-data-dir=" + path.join(dir, "profile"), "--dump-dom", pathToFileURL(file).href],
      { encoding: "utf8", maxBuffer: 16*1024*1024, timeout: 60000, windowsHide: true });
    const jpg = dom.match(/<body>data:image\/jpeg;base64,([^<]+)/)?.[1];
    if (!jpg) throw new Error("Browser encoding failed: " + wall.photo);
    const dest = path.join(dir, uploads.size + ".jpg");
    fs.writeFileSync(dest, Buffer.from(jpg, "base64"));
    uploads.set(wall.photo, dest);
  }
  wall.photo = uploads.get(wall.photo);
}
fs.writeFileSync(path.join(out, "set.json"), JSON.stringify(set, null, 2));
console.log(uploads.size, "browser uploads prepared in", dir);
