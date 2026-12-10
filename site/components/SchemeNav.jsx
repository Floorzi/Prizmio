"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

// The palette pages' color-scheme bar. A wide screen shows every scheme in a row. A phone has no
// room for five names without scrolling or cutting them, so it gets the brand filter's phone
// control (BrandPicker): one button naming the scheme shown, opening a panel of all five.
export default function SchemeNav({ id, schemes, current }) {
  const [open, setOpen] = useState(false), box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const out = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, [open]);
  const on = schemes.find((s) => s.key === current) || schemes[0];
  return (
    <nav className="subnav schemenav" aria-label="Palettes">
      <div className="wrap">
        <i />
        <div className="schemerow">
          {schemes.map((s) => <Link key={s.key} href={`/palette/${id}/${s.key}`} aria-current={s.key === on.key ? "page" : undefined}>{s.name}</Link>)}
        </div>
        <div className="brandmenu" ref={box}>
          <button type="button" className="acchead" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((v) => !v)}><span>{on.name}</span><i /></button>
          <div className={"accpanel" + (open ? " on" : "")}>
            {schemes.map((s) => <Link key={s.key} href={`/palette/${id}/${s.key}`} aria-current={s.key === on.key ? "page" : undefined} tabIndex={open ? 0 : -1} onClick={() => setOpen(false)}><span>{s.name}</span><i /></Link>)}
          </div>
        </div>
      </div>
    </nav>
  );
}
