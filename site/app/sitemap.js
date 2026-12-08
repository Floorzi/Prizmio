import { SITE } from "../lib/site.js";
import { db, familyLists, popular, colorBySlug, pairSlug } from "../lib/db.js";
import { BRANDS } from "../lib/ids.js";
import { PAIRS } from "./compare/pairs.js";

// Every Color Profile, list and tool page, plus tool answers for the most searched colors only.
export default function sitemap() {
  const u = (p) => ({ url: SITE + p });
  return [
    u("/"), u("/compare"), u("/match"), u("/palette"), u("/pick"), u("/colors"),
    ...BRANDS.map((b) => u("/" + b.key)),
    ...familyLists().map((f) => u(`/${f.slug}-paint-colors`)),
    ...PAIRS.map((p) => u("/compare/" + pairSlug(p.map(([b, s]) => colorBySlug(b, s))))),
    ...popular().flatMap((c) => [u("/match/" + c.id), u("/palette/" + c.id)]),
    ...db().all.map((c) => u(`/${c.brandKey}/${c.slug}`)),
  ];
}
