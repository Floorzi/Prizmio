import { notFound } from "next/navigation";
import MatchView, { matchMeta } from "../../../components/MatchView.jsx";
import { colorById, popular } from "../../../lib/db.js";

export const revalidate = 86400;
export const generateStaticParams = () => popular().slice(0, 12).map((c) => ({ id: c.id }));
export async function generateMetadata({ params }) { const c = colorById((await params).id); return c ? matchMeta(c) : {}; }
export default async function Page({ params }) {
  const c = colorById((await params).id);
  if (!c) notFound();
  return <MatchView c={c} />;
}
