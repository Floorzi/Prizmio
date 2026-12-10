// Tells the IndexNow search engines (Bing, and the engines that use Bing's index: Yahoo, DuckDuckGo,
// Ecosia; also Yandex, Seznam and Naver) about every page in the sitemaps, so they crawl them now
// instead of whenever they next come by. Run after a deploy that adds or changes pages:
//   node scripts/indexnow.mjs            every address in the sitemaps
//   node scripts/indexnow.mjs /path ...  only these
// The key file public/556d1c158b5f20eddcc4d83820bf6f07.txt must already be live on prizmio.com.
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
process.env.PRIZMIO_DATA_DIR ||= path.join(here, "..", "..", "data", "paint");
process.chdir(path.join(here, ".."));
const KEY = "556d1c158b5f20eddcc4d83820bf6f07", HOST = "www.prizmio.com", SITE = "https://" + HOST;
const { KINDS, seoUrls } = await import("../lib/seo-urls.js");
const only = process.argv.slice(2);
const urls = only.length ? only.map((p) => SITE + p) : KINDS.flatMap((k) => seoUrls()[k]).map((p) => SITE + p);
const live = await fetch(`${SITE}/${KEY}.txt`).then((r) => (r.ok ? r.text() : "")).catch(() => "");
if (live.trim() !== KEY) { console.error("The key file is not live yet at", `${SITE}/${KEY}.txt`); process.exit(1); }
for (let i = 0; i < urls.length; i += 10000) {
  const batch = urls.slice(i, i + 10000);
  const r = await fetch("https://api.indexnow.org/indexnow", { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: batch }) });
  console.log(`${i + batch.length} of ${urls.length}: ${r.status} ${r.statusText}`);
  if (r.status >= 400 && r.status !== 429) process.exit(1);
}
