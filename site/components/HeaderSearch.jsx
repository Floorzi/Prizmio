"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Search from "./Search.jsx";

// The magnifying glass in the header: opens the site's search box under the header.
// Picking a color opens its page.
export default function HeaderSearch() {
  const [open, setOpen] = useState(false), box = useRef(null), path = usePathname();
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const out = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div className="hsrch" ref={box}>
      <button type="button" className="iconbtn cambtn" aria-label="Search colors" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" /></svg>
      </button>
      {open && <div className="srchmenu"><Search autoFocus /></div>}
    </div>
  );
}
