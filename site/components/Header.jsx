"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import PhotoMenu from "./PhotoMenu.jsx";

// Compare is not a menu item: every color page compares, and A-vs-B pages are reached from there and from Google.
const LINKS = [["/match", "Compare Colors"], ["/palette", "My Palette"]];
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

// ColorSphere's button: a small sphere striped round with the rainbow of the mark, the stripes
// narrowing toward its edges as they turn away, lit from the upper left.
const B = [2, 2.99, 5.77, 9.77, 14.23, 18.23, 21.01, 22], HUES = ["#c0392b", "#de6a25", "#e9a82c", "#8fa843", "#3f9486", "#4372b0", "#7a4c96"];
const SphereIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="sphicon">
    <defs>
      <clipPath id="sph-c"><circle cx="12" cy="12" r="10" /></clipPath>
      <radialGradient id="sph-l" cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#fff" stopOpacity=".7" /><stop offset=".35" stopColor="#fff" stopOpacity="0" /><stop offset=".8" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".4" /></radialGradient>
    </defs>
    <g clipPath="url(#sph-c)">
      {HUES.map((c, k) => <rect key={c} x={B[k]} y="2" width={B[k + 1] - B[k] + 0.05} height="20" fill={c} />)}
      <circle cx="12" cy="12" r="10" fill="url(#sph-l)" />
    </g>
  </svg>
);

// Logo and links only. The bar slides away on the way down and returns the moment you scroll up,
// except on pages with their own sticky section bar (.subnav: color pages, palette pages): once that
// bar is pinned to the top it is the page's navigation, and the header stays away until you are back
// above it.
export default function Header() {
  const path = usePathname();
  const [solid, setSolid] = useState(false), [away, setAway] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY, hero = document.querySelector("[data-hero]"), sub = document.querySelector(".subnav");
      setSolid(y > (hero ? hero.offsetHeight - 70 : 8));
      if (sub && sub.getBoundingClientRect().top <= 1) { setAway(true); last = y; return; }
      if (Math.abs(y - last) > 6) { setAway(y > last && y > 140); last = y; }
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [path]);
  return (
    <header className={"hdr" + (solid ? " solid" : "") + (away ? " away" : "")}>
        <div className="wrap">
          {path !== "/" && (
            // every page but the home page: one tap back to the fan, which is as it was left
            <Link href="/" className="iconbtn backbtn" aria-label="Back to SwatchSelect">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7" /></svg>
            </Link>
          )}
          <Link href="/" className="logo" aria-label="Prizmio home"><Mark />Prizmio</Link>
          <nav aria-label="Main">{LINKS.map(([h, t]) => <Link key={h} href={h} aria-current={path.startsWith(h) ? "page" : undefined}>{t}</Link>)}</nav>
          <Link href="/sphere" className="iconbtn sbtn" aria-label="ColorSphere" aria-current={path === "/sphere" ? "page" : undefined}><SphereIcon /></Link>
          <PhotoMenu />
        </div>
    </header>
  );
}
