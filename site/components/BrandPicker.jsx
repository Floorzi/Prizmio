"use client";
import { useEffect, useRef, useState } from "react";
import { BRANDS } from "../lib/ids.js";

// The brand filter, one design everywhere (the home page's): a "Brand" row with every brand in
// full on a wide screen; on a phone one button that says what is picked and opens a panel of the
// full names, each with a tick. Any number can be on; none, or all of them, means every brand.
//   value: the picked brand keys ([] = all). onChange(next keys). label: the "Brand" word in front,
//   only where it lines up with other labelled rows (the home page); elsewhere it is left off.
export default function BrandPicker({ value, onChange, className = "", children, label = true }) {
  const [open, setOpen] = useState(false), acc = useRef(null);
  useEffect(() => {
    if (!open) return;
    const out = (e) => { if (!acc.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, [open]);
  const toggle = (key) => {
    if (!key) return onChange([]);
    const next = value.includes(key) ? value.filter((k) => k !== key) : BRANDS.filter((b) => value.includes(b.key) || b.key === key).map((b) => b.key);
    onChange(next.length === BRANDS.length ? [] : next);
  };
  const isOn = (key) => (key ? value.includes(key) : !value.length);
  const chosen = !value.length ? "All brands" : value.length > 2 ? `${value.length} brands` : BRANDS.filter((b) => value.includes(b.key)).map((b) => b.name).join(", ");
  return (
    <div className={"bar brand" + (label ? "" : " bare") + (className ? " " + className : "")}>{label && <span>Brand</span>}
      <div className="brandseg">
        {[{ key: null, name: "All" }, ...BRANDS].map((o) => <button key={o.key || "all"} type="button" aria-pressed={isOn(o.key)} onClick={() => toggle(o.key)}>{o.name}</button>)}
      </div>
      <div className="brandmenu" ref={acc}>
        <button type="button" className="acchead" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span>{chosen}</span><i />
        </button>
        <div className={"accpanel" + (open ? " on" : "")} role="listbox" aria-multiselectable="true" aria-label="Brand">
          {[{ key: null, name: "All brands" }, ...BRANDS].map((o) => (
            <button key={o.key || "all"} type="button" role="option" aria-selected={isOn(o.key)} tabIndex={open ? 0 : -1} onClick={() => toggle(o.key)}>
              <span>{o.name}</span><i />
            </button>
          ))}
        </div>
      </div>
      {children}
    </div>
  );
}
