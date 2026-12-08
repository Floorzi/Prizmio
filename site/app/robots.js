import { SITE, LIVE } from "../lib/site.js";
// Closed to search until launch (PRIZMIO_LIVE=1).
export default function robots() {
  return LIVE ? { rules: { userAgent: "*", allow: "/" }, sitemap: SITE + "/sitemap.xml" } : { rules: { userAgent: "*", disallow: "/" } };
}
