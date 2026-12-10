import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
// The color engine and the paint data live one folder up and are shared with the phone app.
const root = path.join(here, "..");
const PAINT = process.env.PRIZMIO_PAINT_API || (process.env.VERCEL ? "" : "http://localhost:3005");
export default {
  turbopack: { root },
  outputFileTracingRoot: root,
  // the room scenes are read from disk by app/room/[file]/route.js, so they ship with it
  outputFileTracingIncludes: { "/**": ["../data/paint/*.json"], "/room/[file]": ["./assets/rooms/*.webp"] },
  poweredByHeader: false,
  // Titles, descriptions and share images always arrive in the page's <head>, for every visitor.
  // Next otherwise streams them in later for crawlers it does not list as needing them, which
  // leaves out Pinterest and the AI search crawlers (ChatGPT search, Perplexity). The pages' metadata
  // is quick to work out, so waiting for it costs nothing noticeable.
  htmlLimitedBots: /.*/,
  // Paint My Photo needs the wall-finding model, which runs on its own computer. Its address is
  // PRIZMIO_PAINT_API; off Vercel it defaults to the local test server (node web/serve.mjs).
  // Without one the camera menu leaves Paint My Photo out.
  env: { NEXT_PUBLIC_PAINT: PAINT ? "1" : "0" },
  async rewrites() { return PAINT ? [{ source: "/paint-api/:path*", destination: PAINT + "/api/:path*" }] : []; },
  // The live site has one address. Anyone who reaches the production build through one of the
  // host's own .vercel.app names is sent on to prizmio.com: affiliate links are registered to
  // that address only, so they must never be shown anywhere else.
  async redirects() {
    if (process.env.VERCEL_ENV !== "production") return [];
    return [{ source: "/:path*", has: [{ type: "host", value: ".+\\.vercel\\.app" }], destination: "https://www.prizmio.com/:path*", permanent: false }];
  },
};
