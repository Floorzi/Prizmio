"use client";
import { useEffect, useRef } from "react";

// Lets an object on a wall lean toward the pointer. Sets --rx, --ry and --sweep on the nearest hero.
export default function Tilt({ rx = 6, ry = -10, range = 12 }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current?.closest("[data-hero]");
    if (!el || !matchMedia("(hover: hover)").matches) return;
    const move = (e) => {
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      el.style.setProperty("--ry", (ry + x * range).toFixed(2) + "deg");
      el.style.setProperty("--rx", (rx - y * range).toFixed(2) + "deg");
      el.style.setProperty("--sweep", (x * 70).toFixed(1) + "deg");
    };
    el.addEventListener("pointermove", move);
    return () => el.removeEventListener("pointermove", move);
  }, [rx, ry, range]);
  return <span ref={ref} hidden />;
}
