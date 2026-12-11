import { SITE, DESCRIPTION } from "../../lib/site.js";
import { db, familyLists, popular } from "../../lib/db.js";
import { BRANDS } from "../../lib/ids.js";

// /llms.txt: a plain summary of Prizmio for AI assistants and answer engines (the proposed llms.txt
// format: a title, a one-line summary, then sections of links). It says what the site holds, how to
// read its numbers and where each kind of answer lives, so an assistant can find and quote the
// right page. Built from the same data as the pages, so the counts stay true.
export const dynamic = "force-static";

export function GET() {
  const { raw, all } = db(), u = (p) => SITE + p;
  const brands = BRANDS.map((b) => `- [${raw[b.key].brand} paint colors](${u("/" + b.key)}): ${raw[b.key].colors.length.toLocaleString("en-US")} colors`);
  const fams = familyLists().filter((f) => f.colors.length >= 30).map((f) => `- [${f.name} paint colors](${u(`/${f.slug}-paint-colors`)})`);
  const pop = popular().map((c) => `- [${c.brand} ${c.n} ${c.code}](${u(`/${c.brandKey}/${c.slug}`)}): [closest matches](${u(`/match/${c.id}`)}), [what goes with it](${u(`/palette/${c.id}`)})`);
  const body = `# Prizmio

> ${DESCRIPTION} Prizmio covers ${all.length.toLocaleString("en-US")} paint colors from Sherwin-Williams, Benjamin Moore, Behr and Farrow & Ball, each with its LRV, undertone, color family, hex and RGB, its closest matches in every brand, and the colors that go with it.

## How to read Prizmio's numbers

- LRV (light reflectance value): the share of light a paint reflects, from 0 (black) to 100 (white), as the brand publishes it.
- Undertone: whether a color leans warm or cool. Each color page also shows the hue it leans toward, isolated.
- Match Score: how alike two paint colors look, from 0 to 100. It is the CIEDE2000 color difference, with lightness taken from each paint's LRV. 100 means identical values. 95 to 100 is "almost exact", 90 to 94 "very close", 83 to 89 "close", 75 to 82 "similar", 74 and under "clearly different".
- Screens vary, so a sample is the way to judge a color in a room. A match is the closest color by calculation, not the same formula.

## Where each answer lives

- Color page, for one paint's LRV, undertone, hex, RGB, color strip, trim whites, coordinating colors and closest matches: ${u("/{brand}/{color-name}")}, for example ${u("/sherwin-williams/agreeable-gray")}
- Closest matches in every brand, ranked by Match Score: ${u("/match/{color-id}")}, for example ${u("/match/agreeable-gray-sw-7029")}
- Closest matches in one brand: ${u("/match/{color-id}/{brand}")}, for example ${u("/match/agreeable-gray-sw-7029/benjamin-moore")}
- Two colors side by side, with the difference in words: ${u("/compare/{color-id}-vs-{color-id}")}, for example ${u("/compare/agreeable-gray-sw-7029-vs-repose-gray-sw-7015")}
- What goes with a color (trim whites, coordinating colors, accents): ${u("/palette/{color-id}")}
- Every page is listed in the sitemap: ${u("/sitemap.xml")}

## Brands

${brands.join("\n")}

## Colors by color

${fams.join("\n")}
- [All color lists](${u("/colors")})

## Most searched colors

${pop.join("\n")}

## Tools

- [Select A Swatch](${u("/")}): choose a color by lightness, strength and warmth
- [The Color Sphere](${u("/sphere")}): turn a sphere to move through every color
- [Match My Color](${u("/match")}): the closest match to any color in every brand
- [Compare Colors](${u("/compare")}): two colors side by side
- [Match My Photo](${u("/pick")}): tap a spot in a photo for the closest paint colors
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
