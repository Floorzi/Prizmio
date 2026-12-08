"use client";
import { useEffect, useRef } from "react";
import { takePhoto } from "../lib/photo.js";

// Paint My Photo: the wall painter, filling the screen under the header.
export default function PaintFrame() {
  const frame = useRef(null);
  useEffect(() => {
    let ready = false;
    const give = () => { if (!ready) return; const open = frame.current?.contentWindow?.prizmioOpen; if (!open) return; const f = takePhoto("paint"); if (f) open(f); };
    const on = (e) => { if (e.origin === location.origin && e.data === "prizmio:paint-ready") { ready = true; give(); } };
    window.addEventListener("message", on); window.addEventListener("prizmio:photo", give);
    if (frame.current?.contentWindow?.prizmioOpen) { ready = true; give(); }
    return () => { window.removeEventListener("message", on); window.removeEventListener("prizmio:photo", give); };
  }, []);
  return <iframe ref={frame} className="paintframe" src="/paint/index.html" title="Paint My Photo" allow="camera" />;
}
