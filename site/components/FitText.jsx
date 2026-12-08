"use client";
import { useEffect, useRef } from "react";

// A headline set edge to edge: every line is scaled so the longest one spans the container.
// The server sends a close estimate, so nothing jumps when the measured size lands.
export default function FitText({ as: Tag = "h1", lines, narrow, className = "", maxVh = 30, id }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const fit = () => {
      const set = [...el.querySelectorAll(".ftset")].find((s) => getComputedStyle(s).display !== "none");
      if (!set) return;
      el.style.fontSize = "100px";
      const widest = Math.max(...[...set.children].map((l) => l.getBoundingClientRect().width));
      const cap = Math.min(window.innerHeight, 1100) * maxVh / 100 / (set.children.length * 0.84);
      el.style.fontSize = Math.min((el.clientWidth / widest) * 100, cap) + "px";
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [lines, narrow, maxVh]);
  const est = (ls) => `min(${(100 / (Math.max(...ls.map((l) => l.length)) * 0.47)).toFixed(2)}cqw, ${(maxVh / (ls.length * 0.84)).toFixed(1)}svh)`;
  const set = (ls, cls) => <span className={"ftset " + cls} style={{ fontSize: "1em" }}>{ls.map((l, i) => <span key={i} style={{ display: "table", whiteSpace: "nowrap" }}>{l}</span>)}</span>;
  return (
    <div className="fit" style={{ containerType: "inline-size" }}>
      <style>{`.ftset{display:block}.ftset.n{display:none}@media (max-width:760px){.ftset.w.hasn{display:none}.ftset.n{display:block}}`}</style>
      <Tag ref={ref} id={id} className={"disp " + className} style={{ fontSize: est(lines), margin: 0 }} aria-label={lines.join(" ")}>
        {set(lines, "w" + (narrow ? " hasn" : ""))}
        {narrow && set(narrow, "n")}
      </Tag>
    </div>
  );
}

