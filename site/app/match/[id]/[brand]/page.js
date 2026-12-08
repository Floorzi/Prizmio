import { notFound } from "next/navigation";
import MatchView, { matchMeta } from "../../../../components/MatchView.jsx";
import { colorById } from "../../../../lib/db.js";
import { brandName } from "../../../../lib/ids.js";

export const revalidate = 86400;
const get = async (params) => { const { id, brand } = await params, c = colorById(id); return c && brandName(brand) && brand !== c.brandKey ? { c, brand } : null; };
export async function generateMetadata({ params }) { const x = await get(params); return x ? matchMeta(x.c, x.brand) : {}; }
export default async function Page({ params }) {
  const x = await get(params);
  if (!x) notFound();
  return <MatchView c={x.c} brandKey={x.brand} />;
}
