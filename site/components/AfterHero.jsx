"use client";
import { useEffect, useState } from "react";

// Shows its children only once the hero has scrolled away (the hero has its own buttons).
export default function AfterHero({ children }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const f = () => { const h = document.querySelector("[data-hero]"); setOn(window.scrollY > (h ? h.offsetHeight - 160 : 300)); };
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  return <div className={"after" + (on ? " on" : "")}>{children}</div>;
}
