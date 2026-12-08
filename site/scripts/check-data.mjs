// Quick look at the data layer: list sizes and a few samples. node scripts/check-data.mjs
const { familyLists, popular, db } = await import("../lib/db.js");
console.log(familyLists().map((f) => f.slug + ":" + f.colors.length).join(" "));
console.log("popular", popular().length, [...new Set(db().all.map((c) => c.family))].join(","), "|", [...new Set(db().all.map((c) => c.undertone))].join(","));
for (const s of process.argv.slice(2)) {
  const f = familyLists().find((x) => x.slug === s);
  console.log(s, "->", f.colors.filter((c) => c.brandKey !== "behr").slice(0, 14).map((c) => c.name).join(", "));
}
