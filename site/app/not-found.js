import Link from "next/link";
export default function NotFound() {
  return (
    <div className="wrap tool">
      <h1 className="title" style={{ fontSize: "clamp(48px, 9vw, 150px)" }}>No such color</h1>
      <p className="lead mut">That page does not exist. Search for a color by name or number from the top of any page.</p>
      <div className="cta"><Link className="btn" href="/">Go to the home page</Link><Link className="btn o" href="/colors">Browse colors</Link></div>
    </div>
  );
}
