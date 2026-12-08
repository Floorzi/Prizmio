"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Search from "./Search.jsx";

const LINKS = [["/compare", "Compare"], ["/match", "Match"], ["/palette", "Palette"], ["/pick", "From a photo"]];
export const Mark = () => (
  // The Prizmio mark: a house outline with color fanning from its wall.
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M3 11 12 3l9 8v10H3z" /><path d="M3 21 12 12" strokeLinecap="round" /><path d="M3 21h9.5" strokeLinecap="round" /><path d="M3 21 8.5 14" strokeLinecap="round" opacity=".55" /></svg>
);

// Logo and links only. The bar slides away on the way down and returns the moment you scroll up.
export default function Header() {
  const path = usePathname();
  const [solid, setSolid] = useState(false), [away, setAway] = useState(false), [sheet, setSheet] = useState(null);
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY, hero = document.querySelector("[data-hero]");
      setSolid(y > (hero ? hero.offsetHeight - 70 : 8));
      if (Math.abs(y - last) > 6) { setAway(y > last && y > 140); last = y; }
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [path]);
  useEffect(() => { setSheet(null); }, [path]);
  useEffect(() => { document.body.style.overflow = sheet ? "hidden" : ""; }, [sheet]);
  return (
    <>
      <header className={"hdr" + (solid ? " solid" : "") + (away && !sheet ? " away" : "")}>
        <div className="wrap">
          {path !== "/" && (
            // every page but the home page: one tap back to the fan, which is as it was left
            <Link href="/" className="iconbtn backbtn" aria-label="Back to Choose Your Color">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7" /></svg>
            </Link>
          )}
          <Link href="/" className="logo" aria-label="Prizmio home"><Mark />Prizmio</Link>
          <nav aria-label="Main">{LINKS.map(([h, t]) => <Link key={h} href={h} aria-current={path.startsWith(h) ? "page" : undefined}>{t}</Link>)}</nav>
          <button className="iconbtn sbtn" aria-label="Search colors" onClick={() => setSheet("search")}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" /></svg></button>
          <button className="iconbtn menubtn" aria-label="Menu" onClick={() => setSheet("menu")}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 8h16M4 16h16" /></svg></button>
        </div>
      </header>
      {sheet && (
        <div className="sheet" role="dialog" aria-modal="true" aria-label={sheet === "search" ? "Search colors" : "Menu"} onKeyDown={(e) => e.key === "Escape" && setSheet(null)}>
          <div className="top">
            <Link href="/" className="logo"><Mark />Prizmio</Link>
            <button className="iconbtn" aria-label="Close" onClick={() => setSheet(null)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
          </div>
          <Search autoFocus={sheet === "search"} />
          {sheet === "menu" && <nav className="big disp" aria-label="Main" style={{ marginTop: 28 }}>{LINKS.map(([h, t]) => <Link key={h} href={h}>{t}</Link>)}</nav>}
        </div>
      )}
    </>
  );
}
