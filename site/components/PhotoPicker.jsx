"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { loadIndex } from "../lib/index-client.js";
import { hexToLab, deltaE2000, matchLabel, toLinear, toSrgb } from "../../engine/color.mjs";
import { BRANDS, ink } from "../lib/ids.js";

const hex2 = (rgb) => "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
// Average a small patch in linear light, so the result is the color a camera actually recorded there.
function sample(ctx, x, y, r) {
  const w = ctx.canvas.width, h = ctx.canvas.height, x0 = Math.max(0, Math.round(x - r)), y0 = Math.max(0, Math.round(y - r));
  const d = ctx.getImageData(x0, y0, Math.min(w - x0, 2 * r + 1), Math.min(h - y0, 2 * r + 1)).data;
  let R = 0, G = 0, B = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { R += toLinear(d[i] / 255); G += toLinear(d[i + 1] / 255); B += toLinear(d[i + 2] / 255); n++; }
  return [R / n, G / n, B / n];
}

// Pick a color from a photo and find the paints closest to it. The photo never leaves the device.
export default function PhotoPicker() {
  const cv = useRef(null), file = useRef(null), raw = useRef(null);
  const [has, setHas] = useState(false), [over, setOver] = useState(false), [mode, setMode] = useState("pick");
  const [pt, setPt] = useState(null), [lin, setLin] = useState(null), [white, setWhite] = useState(null), [list, setList] = useState(null), [brand, setBrand] = useState("all");
  useEffect(() => { loadIndex().then((ix) => setList(ix.list.map((c) => ({ ...c, lab: hexToLab(c.hex) })))); }, []);

  const load = (f) => {
    if (!f || !f.type.startsWith("image/")) return;
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = cv.current;
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0, c.width, c.height);
      raw.current = true; setHas(true); setPt(null); setLin(null); setWhite(null); setMode("pick");
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(f);
  };
  const tap = (e) => {
    const c = cv.current, r = c.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * c.width, y = ((e.clientY - r.top) / r.height) * c.height;
    const v = sample(c.getContext("2d", { willReadFrequently: true }), x, y, Math.max(3, Math.round(c.width / 160)));
    if (mode === "white") { setWhite(v); setMode("pick"); } else { setLin(v); setPt({ x: (x / c.width) * 100, y: (y / c.height) * 100 }); }
  };
  const drag = (e) => { if (e.buttons || e.pointerType === "touch") tap(e); };

  // White balance: scale each channel so the thing you marked as white comes out neutral.
  let hex = null;
  if (lin) {
    let v = lin;
    if (white) { const m = (white[0] + white[1] + white[2]) / 3; v = lin.map((x, i) => x * (m / Math.max(white[i], 1e-4))); }
    hex = hex2(v.map((x) => toSrgb(Math.max(0, Math.min(1, x))) * 255));
  }
  let groups = [];
  if (hex && list) {
    const L = hexToLab(hex);
    const scored = list.map((c) => ({ c, d: deltaE2000(L, c.lab) })).sort((a, b) => a.d - b.d);
    groups = (brand === "all" ? [["all", "Closest in any brand"]] : [[brand, BRANDS.find((b) => b.key === brand).name]]).map(([k, t]) => ({ t, list: scored.filter((s) => k === "all" || s.c.brandKey === k).slice(0, 8) }));
  }
  return (
    <div className="pick">
      <div>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => load(e.target.files[0])} />
        {!has && (
          <div className={"drop" + (over ? " over" : "")} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); load(e.dataTransfer.files[0]); }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 16, alignItems: "center" }}>
              <p className="lead">Drop a photo here</p>
              <button type="button" className="btn" onClick={() => file.current.click()}>Choose a photo</button>
              <p className="mut small">Your photo stays on this device. Nothing is uploaded.</p>
            </div>
          </div>
        )}
        <div className="photo" style={{ display: has ? "block" : "none" }}>
          <canvas ref={cv} onPointerDown={tap} onPointerMove={drag} aria-label="Your photo. Tap a spot to read its color." />
          {pt && hex && <i className="loupe" style={{ left: pt.x + "%", top: pt.y + "%", background: hex }} />}
        </div>
        {has && (
          <div className="cta" style={{ marginTop: 14, alignItems: "center" }}>
            <button type="button" className="btn sm o" onClick={() => file.current.click()}>Use another photo</button>
            <button type="button" className={"btn sm" + (mode === "white" ? "" : " o")} onClick={() => setMode(mode === "white" ? "pick" : "white")}>{mode === "white" ? "Now tap something white" : white ? "Change the white point" : "Correct the light"}</button>
            {white && <button type="button" className="btn sm o" onClick={() => setWhite(null)}>Undo correction</button>}
          </div>
        )}
        {has && <p className="mut small" style={{ marginTop: 10, maxWidth: "46em" }}>Room light tints a photo. If something in the shot is truly white (a sheet of paper, white trim), choose Correct the light and tap it. A photo is still only a starting point: check a real sample.</p>}
      </div>
      <div aria-live="polite">
        {!hex && <p className="lead mut">{has ? "Tap or drag anywhere on the photo." : "Pick a photo of a room, a fabric, a tile or anything else. Tap a spot and you get the paint colors closest to it."}</p>}
        {hex && (
          <>
            <div style={{ background: hex, color: ink(hex), borderRadius: 3, padding: 18, minHeight: 150, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
              <span className="small" style={{ fontWeight: 600, opacity: 0.8 }}>{white ? "Color in the photo, light corrected" : "Color in the photo"}</span>
              <b className="disp" style={{ fontSize: 44 }}>{hex.toUpperCase()}</b>
            </div>
            <div className="segscroll" style={{ margin: "18px 0 6px" }}><div className="seg">{[["all", "Any brand"], ...BRANDS.map((b) => [b.key, b.name])].map(([k, t]) => <button key={k} type="button" aria-pressed={brand === k} onClick={() => setBrand(k)}>{t}</button>)}</div></div>
            {groups.map((g) => (
              <div key={g.t}>
                {g.list.map(({ c, d }) => (
                  <Link key={c.id} href={c.href} className="mt" style={{ textDecoration: "none", gridTemplateColumns: "46px minmax(0,1fr) auto" }}>
                    <i className="sw" style={{ background: c.hex }} />
                    <span><b>{c.n}</b><small>{c.brand} · {c.code}{c.lrv == null ? "" : " · LRV " + c.lrv}</small></span>
                    <small>{matchLabel(d)}</small>
                  </Link>
                ))}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
