import { notFound } from "next/navigation";
import PaletteView, { paletteMeta } from "../../../components/PaletteView.jsx";
import { colorById, popular } from "../../../lib/db.js";
import { defaultScheme } from "../../../lib/schemes.js";

export const revalidate = 86400;
export const generateStaticParams = () => popular().slice(0, 12).map((c) => ({ id: c.id }));
export async function generateMetadata({ params }) { const c = colorById((await params).id); return c ? paletteMeta(c) : {}; }
export default async function Page({ params }) {
  const c = colorById((await params).id);
  if (!c) notFound();
  return <PaletteView c={c} scheme={defaultScheme(c.family)} />;
}
