import { colorById, compareSuggest } from "../../../lib/db.js";

// The "Most Compared" list beside the first color on the Compare page.
//   GET /compare/suggest?id=agreeable-gray-sw-7029  ->  [{ n, brand, code, hex, id, ... }]
export async function GET(request) {
  const c = colorById(request.nextUrl.searchParams.get("id") || "");
  if (!c) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(compareSuggest(c), { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
}
