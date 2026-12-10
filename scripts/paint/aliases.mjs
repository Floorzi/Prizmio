// One paint, one entry. Some brands sell the same color under more than one number: Benjamin
// Moore files about 150 colors in two or three collections (White Dove is OC-17 and PM-19, Cloud
// White is OC-130, 967 and CC-40), each with the same color values, and Behr sells Ultra Pure
// White under three product codes. Listed separately they show up twice in every match list and
// count twice in the brand's total. This folds them into one color: the entry whose address is the
// plain name (the one Google already knows) stays, and the other numbers ride along on it as
// `alsoNumbered` so their old addresses still lead to it. Same name and the same color (hex within a
// hair) is the test; two different colors that happen to share a name stay apart.
const close = (a, b) => [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 2);
const plain = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function mergeAliases(colors) {
  const groups = new Map(), out = [];
  for (const c of colors) {
    const k = c.name.toLowerCase(), list = groups.get(k);
    const home = list?.find((g) => close(g[0].hex, c.hex));
    if (home) home.push(c); else if (list) list.push([c]); else groups.set(k, [[c]]);
  }
  const keep = new Set();
  for (const list of groups.values()) for (const g of list) {
    const main = g.find((c) => c.slug === plain(c.name)) || g[0];
    keep.add(main);
    if (g.length > 1) {
      main.alsoNumbered = g.filter((c) => c !== main).map((c) => ({ code: c.code, slug: c.slug }));
      main.collections = [...new Set(g.flatMap((c) => c.collections || []))];
    }
  }
  for (const c of colors) if (keep.has(c)) out.push(c);
  return out;
}
