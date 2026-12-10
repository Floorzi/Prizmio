import { colorById, links } from "../../../lib/db.js";

// The Sample and Buy links for one paint, for ColorSphere: the paint on its chip changes as the
// sphere turns, so its links are fetched when it settles instead of shipping every paint's links.
//   GET /sphere/links?id=agreeable-gray-sw-7029  ->  { sample, shop, store }
export async function GET(request) {
  const c = colorById(request.nextUrl.searchParams.get("id") || "");
  if (!c) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(links(c.brandKey, c), { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
}
