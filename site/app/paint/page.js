import { notFound } from "next/navigation";
import PaintFrame from "../../components/PaintFrame.jsx";

export const metadata = { title: "Paint My Photo", description: "Tap a wall in your own photo and see it in any paint color.", alternates: { canonical: "/paint" }, robots: { index: false } };

// Only where the wall-finding model has a home (see next.config.mjs).
export default function Page() {
  if (process.env.NEXT_PUBLIC_PAINT !== "1") notFound();
  return <PaintFrame />;
}
