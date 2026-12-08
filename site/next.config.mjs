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
};
