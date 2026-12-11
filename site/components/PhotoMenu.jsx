"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { putPhoto } from "../lib/photo.js";

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
const Cam = () => <svg viewBox="0 0 24 24" {...S} strokeWidth="2"><path d="M3.5 8.5h3.2l1.8-2.7h7l1.8 2.7h3.2v10.7h-17z" /><circle cx="12" cy="13.4" r="3.6" /></svg>;
const ICON = {
  paint: <svg viewBox="0 0 24 24" {...S}><rect x="3.5" y="4" width="14" height="6" rx="1.5" /><path d="M17.5 7h3v5H12v3" /><rect x="10.5" y="15" width="3" height="5.5" rx="1" /></svg>,
  match: <svg viewBox="0 0 24 24" {...S}><circle cx="12" cy="12" r="3.2" /><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /></svg>,
  upload: <svg viewBox="0 0 24 24" {...S}><path d="M12 15.5v-11M7.5 9 12 4.5 16.5 9M5 19.5h14" /></svg>,
  camera: <Cam />,
};
// Paint My Photo is for the phone apps only (owner, 2026-12-10), so the website offers Match My Photo.
// With one tool the menu skips the tool step and goes straight to where the photo comes from.
const TOOLS = [["match", "Match My Photo", "/pick"]];

// The camera in the header. Pick what to do with a photo, then where the photo comes from.
export default function PhotoMenu() {
  const [open, setOpen] = useState(false), [tool, setTool] = useState(null);
  const box = useRef(null), up = useRef(null), cam = useRef(null), router = useRouter(), path = usePathname();
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) { setTool(null); return; }
    if (TOOLS.length === 1) setTool(TOOLS[0][0]);
    const out = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", key); };
  }, [open]);
  const chosen = (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f || !tool) return;
    const href = TOOLS.find(([k]) => k === tool)[2];
    setOpen(false); putPhoto(tool, f);
    if (path !== href) router.push(href);
  };
  const row = (k, t, on) => <button key={k} type="button" role="menuitem" onClick={on}>{ICON[k]}<b>{t}</b><svg className="go" viewBox="0 0 24 24" {...S} strokeWidth="2"><path d="m9.5 6 6 6-6 6" /></svg></button>;
  return (
    <div className="cam" ref={box}>
      <button type="button" className="iconbtn cambtn" aria-label="Use a photo" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Cam /></button>
      <input ref={up} type="file" accept="image/*" hidden onChange={chosen} />
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={chosen} />
      {open && (
        <div className="cammenu" role="menu" key={tool || "tools"}>
          {!tool ? TOOLS.map(([k, t]) => row(k, t, () => setTool(k))) : (
            <>
              {TOOLS.length > 1
                ? <button type="button" className="camback" onClick={() => setTool(null)}><svg viewBox="0 0 24 24" {...S} strokeWidth="2.2"><path d="M14.5 5 7.5 12l7 7" /></svg>{TOOLS.find(([k]) => k === tool)[1]}</button>
                : <p className="camback camtitle">{TOOLS[0][1]}</p>}
              {row("upload", "Upload from Device", () => up.current.click())}
              {row("camera", "Use Camera", () => cam.current.click())}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// "Match from Photo" under the Match My Color search: the phone offers its camera or its photos,
// then Match My Photo opens with the picture, as from the header's camera.
export function PhotoButton() {
  const up = useRef(null), router = useRouter();
  const chosen = (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; putPhoto("match", f); router.push("/pick"); };
  return (
    <>
      <button type="button" className="photobtn" onClick={() => up.current.click()}><Cam />Match from Photo</button>
      <input ref={up} type="file" accept="image/*" hidden onChange={chosen} />
    </>
  );
}
