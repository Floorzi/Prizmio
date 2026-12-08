import { notFound } from "next/navigation";
import PaletteView, { paletteMeta } from "../../../../components/PaletteView.jsx";
import { colorById } from "../../../../lib/db.js";
import { SCHEMES } from "../../../../lib/schemes.js";

export const revalidate = 86400;
const get = async (params) => { const { id, scheme } = await params, c = colorById(id); return c && SCHEMES[scheme] ? { c, scheme } : null; };
export async function generateMetadata({ params }) { const x = await get(params); return x ? paletteMeta(x.c, x.scheme) : {}; }
export default async function Page({ params }) {
  const x = await get(params);
  if (!x) notFound();
  return <PaletteView c={x.c} scheme={x.scheme} explicit />;
}
