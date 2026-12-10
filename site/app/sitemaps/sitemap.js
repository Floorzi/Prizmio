import { SITE } from "../../lib/site.js";
import { KINDS, seoUrls } from "../../lib/seo-urls.js";

// One sitemap per kind of page (lib/seo-urls.js), at /sitemaps/sitemap/<n>.xml, all listed in the
// index at /sitemap.xml and in robots.txt.
export async function generateSitemaps() { return KINDS.map((_, id) => ({ id })); }
export default async function sitemap({ id }) {
  const kind = KINDS[Number(await id)];
  return (seoUrls()[kind] || []).map((p) => ({ url: SITE + p }));
}
