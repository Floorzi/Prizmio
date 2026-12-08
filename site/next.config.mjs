import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
// The color engine and the paint data live one folder up and are shared with the phone app.
const root = path.join(here, "..");
export default {
  turbopack: { root },
  outputFileTracingRoot: root,
  outputFileTracingIncludes: { "/**": ["../data/paint/*.json"] },
  poweredByHeader: false,
  // The live site has one address. Anyone who reaches the production build through one of the
  // host's own .vercel.app names is sent on to prizmio.com: affiliate links are registered to
  // that address only, so they must never be shown anywhere else.
  async redirects() {
    if (process.env.VERCEL_ENV !== "production") return [];
    return [{ source: "/:path*", has: [{ type: "host", value: ".+\\.vercel\\.app" }], destination: "https://www.prizmio.com/:path*", permanent: false }];
  },
};
