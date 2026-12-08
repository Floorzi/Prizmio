"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import Search from "./Search.jsx";

const LINKS = [["/compare", "Compare"], ["/match", "Match"], ["/palette", "Palette"], ["/pick", "From a photo"]];
// The Prizmio mark: the rainbow house. A house outline with color fanning from its left wall,
// crossing the room and bending as it leaves through the roof and the right wall. It has no
// background, so it sits on whatever paint is behind it: the outline takes the header's text
// color and the rainbow keeps its own. Traced from mockup/brand/prizmio-icon.jpg.
export const Mark = () => (
  <svg viewBox="135 0 889 1024" aria-hidden="true">
    <path fill="#c0392b" d="M196 545L711 324L754 360Z" /><path fill="#de6a25" d="M196 545L766 371L818 415Z" /><path fill="#e9a82c" d="M196 545L833 428L838 490Z" /><path fill="#8fa843" d="M196 545L838 506L838 568Z" /><path fill="#3f9486" d="M196 545L838 584L838 647Z" /><path fill="#4372b0" d="M196 545L838 663L838 726Z" /><path fill="#7a4c96" d="M196 545L838 741L838 804Z" />
    <path fill="#c0392b" d="M711 324L1024 -5V113L754 360Z" /><path fill="#de6a25" d="M766 371L1024 143V261L818 415Z" /><path fill="#e9a82c" d="M833 428L1024 291V409L838 490Z" /><path fill="#8fa843" d="M838 506L1024 438V557L838 568Z" /><path fill="#3f9486" d="M838 584L1024 586V705L838 647Z" /><path fill="#4372b0" d="M838 663L1024 734V852L838 726Z" /><path fill="#7a4c96" d="M838 741L1024 882V1000L838 804Z" />
    <path d="M165 440V838Q165 898 225 898H778Q838 898 838 838V440Q838 415 818 398L545 165Q505 131 465 165L185 398Q165 415 165 440Z" fill="none" stroke="currentColor" strokeWidth="60" strokeLinejoin="round" />
  </svg>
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
