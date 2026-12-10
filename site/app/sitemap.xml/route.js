import { SITE } from "../../lib/site.js";
import { KINDS } from "../../lib/seo-urls.js";

// The sitemap index: points search engines at each kind's own sitemap (app/sitemaps/sitemap.js).
export const dynamic = "force-static";
const BUILT = new Date().toISOString();
export function GET() {
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${KINDS.map((_, i) => `  <sitemap><loc>${SITE}/sitemaps/sitemap/${i}.xml</loc><lastmod>${BUILT}</lastmod></sitemap>`).join("\n")}\n</sitemapindex>\n`;
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
