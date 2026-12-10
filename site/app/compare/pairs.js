// Comparisons people search for most. Each is [brand, slug] per color.
const SW = "sherwin-williams", BM = "benjamin-moore", BE = "behr";
export const PAIRS = [
  [[SW, "agreeable-gray"], [SW, "repose-gray"]],
  [[SW, "alabaster"], [BM, "white-dove"]],
  [[SW, "accessible-beige"], [SW, "agreeable-gray"]],
  [[BM, "hale-navy"], [SW, "naval"]],
  [[BE, "swiss-coffee"], [SW, "alabaster"]],
  [[BM, "pale-oak"], [BM, "edgecomb-gray"]],
  [[BM, "revere-pewter"], [SW, "agreeable-gray"]],
  [[SW, "iron-ore"], [SW, "tricorn-black"]],
  [[BM, "simply-white"], [BM, "chantilly-lace"]],
  [[SW, "pure-white"], [SW, "alabaster"]],
  [[SW, "greek-villa"], [SW, "alabaster"]],
  [[SW, "evergreen-fog"], [BM, "october-mist"]],
];

// One address per pair, so search engines see one page, not two ("a-vs-b" and "b-vs-a"): a pair
// listed above keeps its order; any other two-color pair is ordered by color id. Three or four
// colors keep the order they were picked in.
const listed = new Map(PAIRS.map((p) => [p.map(([b, s]) => b + "/" + s).sort().join("|"), p.map(([b, s]) => b + "/" + s)]));
export function canonicalOrder(cs) {
  if (cs.length !== 2) return cs;
  const key = cs.map((c) => c.brandKey + "/" + c.slug), hit = listed.get([...key].sort().join("|"));
  if (hit) return hit[0] === key[0] ? cs : [cs[1], cs[0]];
  return cs[0].id <= cs[1].id ? cs : [cs[1], cs[0]];
}
