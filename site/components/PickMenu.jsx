"use client";
import { useEffect, useRef, useState } from "react";

// A single-choice filter in the brand filter's design (BrandPicker), for lists too long for one
// row on a phone: every option in a row on a wide screen; on a phone one button naming the choice,
// opening a panel of all the options with a tick on the one picked. Never scrolls, never cut short.
//   options: [[key, label], ...]   value: the picked key   onChange(key)
export default function PickMenu({ options, value, onChange, label }) {
  const [open, setOpen] = useState(false), box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const out = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, [open]);
  const pick = (k) => { onChange(k); setOpen(false); };
  const on = options.find(([k]) => k === value) || options[0];
  return (
    <div className="bar brand bare brandpick">
      <div className="brandseg" role="group" aria-label={label}>
        {options.map(([k, t]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => pick(k)}>{t}</button>)}
      </div>
      <div className="brandmenu" ref={box}>
        <button type="button" className="acchead" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)}><span>{on[1]}</span><i /></button>
        <div className={"accpanel" + (open ? " on" : "")} role="listbox" aria-label={label}>
          {options.map(([k, t]) => <button key={k} type="button" role="option" aria-selected={value === k} tabIndex={open ? 0 : -1} onClick={() => pick(k)}><span>{t}</span><i /></button>)}
        </div>
      </div>
    </div>
  );
}
