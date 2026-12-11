import Link from "next/link";
export const metadata = { title: "Page not found", robots: { index: false } };
export default function NotFound() {
  return (
    <div className="wrap tool">
      <h1 className="title" style={{ fontSize: "clamp(48px, 9vw, 150px)" }}>Page not found</h1>
      <p className="lead mut">That link does not lead anywhere on Prizmio.</p>
      <div className="cta"><Link className="btn" href="/">Select A Swatch</Link><Link className="btn o" href="/colors">All Colors</Link></div>
    </div>
  );
}
