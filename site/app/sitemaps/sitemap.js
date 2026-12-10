import { SITE } from "../../lib/site.js";
import { KINDS, seoUrls, seoImages } from "../../lib/seo-urls.js";

// One sitemap per kind of page (lib/seo-urls.js), at /sitemaps/sitemap/<n>.xml, all listed in the
// index at /sitemap.xml and in robots.txt. Every color page lists its four room scenes as images
// (Google and Bing image search read them from here as well as from the page), and every address
// carries the date of the build that made it, which Bing uses to decide what to crawl again.
const BUILT = new Date();
export async function generateSitemaps() { return KINDS.map((_, id) => ({ id })); }
export default async function sitemap({ id }) {
  const kind = KINDS[Number(await id)], imgs = kind === "core" ? seoImages() : null;
  return (seoUrls()[kind] || []).map((p) => {
    const e = { url: SITE + p, lastModified: BUILT };
    const im = imgs?.get(p);
    if (im) e.images = im;
    return e;
  });
}
