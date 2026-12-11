"use client";
import { useEffect, useRef } from "react";
import { ballGL, rotate } from "../lib/sphere-gl.js";
import { readBall } from "../lib/current.js";

// The Color Sphere's button: the same painted ball as the full sphere, small and always turning
// slowly, painted the color the visitor is on (the chip in front on Select A Swatch, the Sphere's
// paint, the color page being read). It eases to a new color when that changes; before any color
// has been seen it is a neutral white. Its paint texture is coarser than on the big ball so the
// turn shows at this size. Still when the visitor asks for reduced motion, paused while the tab is
// hidden.
const WHITE = "#f0eee9", TURN_MS = 14000, TS = 0.15, BUMP = 1.5, EASE_MS = 260;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
export default function MiniSphere() {
  const cv = useRef(null);
  useEffect(() => {
    const c = cv.current, ctx = ballGL(c);
    if (!ctx) { c.dataset.nogl = "1"; return; }
    const { gl, U } = ctx;
    gl.uniform1f(U.ts, TS); gl.uniform1f(U.bump, BUMP); gl.uniform1f(U.press, 0);
    const tilt = rotate([1, 0, 0, 0, 1, 0, 0, 0, 1], "tip", 0.35); // its axis leans back a little, like a globe
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let base = rgb(readBall() || WHITE), to = base, size = 0, raf = 0, last = 0;
    const fit = () => {
      const d = Math.min(3, window.devicePixelRatio || 1), w = Math.round(c.clientWidth * d);
      if (w && w !== size) { size = w; c.width = c.height = w; gl.viewport(0, 0, w, w); gl.uniform1f(U.px, 2 / w); }
    };
    const draw = (t) => {
      fit();
      const dt = last ? Math.min(48, t - last) : 0; last = t;
      base = still ? to : base.map((v, k) => v + (to[k] - v) * Math.min(1, (dt * 3) / EASE_MS));
      gl.uniform3fv(U.base, base);
      gl.uniformMatrix3fv(U.rot, false, rotate(tilt, "spin", (t / TURN_MS) * 2 * Math.PI));
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const loop = (t) => { draw(t); raf = requestAnimationFrame(loop); };
    const vis = () => { cancelAnimationFrame(raf); last = 0; if (!document.hidden && !still) raf = requestAnimationFrame(loop); };
    const recolor = (e) => { if (/^#[0-9a-f]{6}$/i.test(e.detail || "")) { to = rgb(e.detail); if (still) draw(0); } };
    draw(0);
    vis();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("prizmio:ball", recolor);
    return () => { cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", vis); window.removeEventListener("prizmio:ball", recolor); gl.getExtension("WEBGL_lose_context")?.loseContext(); };
  }, []);
  return <canvas ref={cv} className="sphicon minisph" aria-hidden="true" />;
}
