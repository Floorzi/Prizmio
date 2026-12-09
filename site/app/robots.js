import { SITE, LIVE } from "../lib/site.js";
// Open to search unless PRIZMIO_LIVE=0.
export default function robots() {
  return LIVE ? { rules: { userAgent: "*", allow: "/" }, sitemap: SITE + "/sitemap.xml" } : { rules: { userAgent: "*", disallow: "/" } };
}
