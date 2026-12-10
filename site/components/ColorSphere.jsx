"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import SaveButton from "./SaveButton.jsx";
import BuyBar from "./BuyBar.jsx";
import { ink } from "../lib/ids.js";
import { loadIndex } from "../lib/index-client.js";
import { featuredSpecs } from "../lib/specs.js";
import { Code } from "./Code.jsx";
import { spherePoints, sphereLimits, nearestPaint, SPHERE_START } from "../lib/sphere.js";

// ColorSphere: a clean, lit sphere on the left two thirds of the screen, the nearest paint on the
// right. The sphere turns on three axes only. Drag across it and it spins round the color wheel,
// which never ends. Drag up or down and it tips, raising or lowering LRV between its stops.
// Twist it like a knob (drag round its rim, twist two fingers, or Shift and the wheel) and
// saturation rises clockwise and falls counterclockwise. A drag picks its axis in its first few
// pixels and keeps it, so the sphere never moves freely. Let go mid-swipe and it coasts.
// The sphere, the wall behind it and the chip are all the nearest real paint: the wall and the chip
// flat, exactly as published, the sphere in light and shade. The sphere never moves or grows:
// a press only presses into it, with a small shade and, on phones that have it, a tick.
const KEY = "prizmio:sphere", TIP_KEY = "prizmio:sphere-tip";
const LRV_PER_RAD = 100 / 2.1;             // a drag of about one sphere's width covers the LRV scale
const SAT_PER_RAD = 100 / (2 * Math.PI);   // one full turn covers saturation, gray to vivid
const LIM = { l0: 0, l1: 100, s1: 100 };   // until the paints load
const RIM = 0.7;                           // a press beyond this share of the radius twists
const BALL = 0.85;                         // the sphere's share of its element; the rest is grab room for twisting

const VERT = `attribute vec2 p; varying vec2 v; void main(){ v = p; gl_Position = vec4(p, 0., 1.); }`;
// Satin paint over a ball, lit by one soft key light from the upper left, a faint studio window in
// the gloss, and a little light bounced back from the wall, which is the paint. The lit side shows
// the paint exactly; nothing washes it lighter. `press` (0 to 1) is a
// finger pressing in: the middle shades slightly and the gloss softens, as on a soft-touch ball.
// The paint is hand-applied: a faint, soft unevenness in its depth and a fine orange-peel in its
// gloss. Both belong to the ball (`rot` takes a point on the screen back to the ball's own
// surface), so they turn with it while the light stays put, which is what makes it read as turning.
const FRAG = `precision highp float;
varying vec2 v;
uniform vec3 base; uniform float px; uniform float press; uniform mat3 rot;
float hash(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1., 0., 0.)), f.x), mix(hash(i + vec3(0., 1., 0.)), hash(i + vec3(1., 1., 0.)), f.x), f.y),
             mix(mix(hash(i + vec3(0., 0., 1.)), hash(i + vec3(1., 0., 1.)), f.x), mix(hash(i + vec3(0., 1., 1.)), hash(i + vec3(1., 1., 1.)), f.x), f.y), f.z);
}
// 3D simplex noise (Ian McEwan, Ashima Arts / Stefan Gustavson, MIT License): organic, no grid.
vec3 m289(vec3 x){ return x - floor(x * (1. / 289.)) * 289.; }
vec4 m289(vec4 x){ return x - floor(x * (1. / 289.)) * 289.; }
vec4 perm(vec4 x){ return m289(((x * 34.) + 1.) * x); }
float snoise(vec3 v){
  const vec2 C = vec2(1. / 6., 1. / 3.); const vec4 D = vec4(0., .5, 1., 2.);
  vec3 i = floor(v + dot(v, C.yyy)), x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz), l = 1. - g, i1 = min(g.xyz, l.zxy), i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx, x2 = x0 - i2 + C.yyy, x3 = x0 - D.yyy;
  i = m289(i);
  vec4 p = perm(perm(perm(i.z + vec4(0., i1.z, i2.z, 1.)) + i.y + vec4(0., i1.y, i2.y, 1.)) + i.x + vec4(0., i1.x, i2.x, 1.));
  float n_ = .142857142857; vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49. * floor(p * ns.z * ns.z), x_ = floor(j * ns.z), y_ = floor(j - 7. * x_);
  vec4 x = x_ * ns.x + ns.yyyy, y = y_ * ns.x + ns.yyyy, h = 1. - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy), b1 = vec4(x.zw, y.zw), s0 = floor(b0) * 2. + 1., s1 = floor(b1) * 2. + 1., sh = -step(h, vec4(0.));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy, a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x), p1 = vec3(a0.zw, h.y), p2 = vec3(a1.xy, h.z), p3 = vec3(a1.zw, h.w);
  vec4 nm = 1.79284291400159 - .85373472095314 * vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3));
  p0 *= nm.x; p1 *= nm.y; p2 *= nm.z; p3 *= nm.w;
  vec4 m = max(.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.); m = m * m;
  return 42. * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
// painted drywall: a rolled stipple, soft bumps with finer grain in them
float peel(vec3 o){ return snoise(o * 26.) * .5 + snoise(o * 52. + 7.) * .3 + snoise(o * 104. + 3.) * .2; }
vec3 toLin(vec3 c){ return pow(c, vec3(2.2)); }
vec3 toSrgb(vec3 c){ return pow(clamp(c, 0., 1.), vec3(1./2.2)); }
void main(){
  float r2 = dot(v, v);
  float edge = 1. - smoothstep(1. - px * 1.5, 1. + px * .5, sqrt(r2));
  if (edge <= 0.) { gl_FragColor = vec4(0.); return; }
  vec3 n0 = vec3(v, sqrt(max(0., 1. - r2)));
  vec3 o = rot * n0;                                   // the same point on the ball's own surface
  float mott = vn(o * 2.8) * .55 + vn(o * 6.1 + 7.) * .3 + vn(o * 12.5 + 3.) * .15;
  float e = .004, p0 = peel(o);
  vec3 g = vec3(peel(o + vec3(e, 0., 0.)) - p0, peel(o + vec3(0., e, 0.)) - p0, peel(o + vec3(0., 0., e)) - p0) / e;
  g = g * rot;                                         // back to the screen's frame
  vec3 n = normalize(n0 - .0009 * (g - dot(g, n0) * n0)); // the stipple tilts the surface a little
  vec3 L = normalize(vec3(-.55, .6, .9)), V = vec3(0., 0., 1.), H = normalize(L + V);
  // True to the paint: where the light falls the ball shows the paint's own color exactly (factor
  // 1.0, never brighter); shading only darkens from there. The texture moves it by a few percent at
  // most, and the only white is one small, soft highlight, a faint window glint and a hairline rim.
  vec3 col = toLin(base) * mix(1.03, .96, mott);
  // the ball's shape sets the light (the face at the paint's own color); the stipple then adds tiny
  // highlights and shadows around it, as much lighter as darker, so the color stays true on average
  float wrap = max((dot(n0, L) + .35) / 1.35, 0.);
  float stip = 1. + 2.4 * (dot(n, L) - dot(n0, L));
  vec3 lit = col * (.42 + .58 * smoothstep(0., .78, wrap)) * stip;
  lit += col * col * .1 * pow(1. - n0.z, 2.) * smoothstep(-.2, .6, -n0.y + .2); // a little light back from the wall below
  lit *= 1. - press * .1 * smoothstep(.2, 1., n.z);                          // pressed in at the middle
  float fres = pow(1. - max(n.z, 0.), 3.);
  float spec = pow(max(dot(normalize(mix(n0, n, .6)), H), 0.), 90.) * .22 * (1. - press * .35); // matte paint: a soft, grainy sheen
  vec3 R = reflect(-V, n);
  float win = smoothstep(.55, .62, R.y + R.x * .25) * smoothstep(.98, .7, R.y) * smoothstep(-.5, -.2, R.x) * smoothstep(.2, -.05, R.x);
  lit *= mix(.62, 1., smoothstep(-1., .2, n.y * .7 + n.x * .3)); // the far side turns away from the light
  lit += vec3(1.) * (spec + win * .05 + fres * .03);
  gl_FragColor = vec4(toSrgb(lit) * edge, edge);
}`;

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const wrapHue = (h) => ((h % 360) + 360) % 360;
// Turns the ball's orientation (a 3x3 matrix, rows first) by `a` radians: spin about the screen's
// up axis, tip about its across axis, twist about the axis pointing out of the screen. Rows are
// kept square to each other so the turns never pile up into a skew.
function rotate(R, axis, a) {
  if (!a) return R;
  const c = Math.cos(a), s = Math.sin(a);
  const M = axis === "spin" ? [c, 0, s, 0, 1, 0, -s, 0, c] : axis === "tip" ? [1, 0, 0, 0, c, -s, 0, s, c] : [c, -s, 0, s, c, 0, 0, 0, 1];
  const o = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = M[i * 3] * R[j] + M[i * 3 + 1] * R[3 + j] + M[i * 3 + 2] * R[6 + j];
  const col = (j) => [o[j], o[3 + j], o[6 + j]], put = (j, v) => { o[j] = v[0]; o[3 + j] = v[1]; o[6 + j] = v[2]; };
  const nrm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const x = nrm(col(0)), y0 = col(1), y = nrm(y0.map((v, k) => v - dot(y0, x) * x[k]));
  put(0, x); put(1, y); put(2, [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]);
  return o;
}
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };

// Arrows shared by the how-to and the live cue, drawn on a 24-unit square.
const ARROW = {
  right: "M5 12h14M19 12l-5-5M19 12l-5 5", left: "M19 12H5M5 12l5-5M5 12l5 5",
  up: "M12 19V5M12 5l-5 5M12 5l5 5", down: "M12 5v14M12 19l-5-5M12 19l5-5",
  cw: "M12 5A7 7 0 1 1 5.94 8.5M6.44 12.83 5.94 8.5 1.94 10.23",
};
const Arrow = ({ d, className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    {d === "ccw" ? <g transform="matrix(-1 0 0 1 24 0)"><path d={ARROW.cw} /></g> : <path d={ARROW[d]} />}
  </svg>
);

// The how-to: a round ? under the header opens it over the whole screen. One row per turn, and
// each row plays its turn both ways: the arrow moves (or spins) one way and says what that does
// while the little sphere does it, then the other way. A tap anywhere, the close button or Escape
// puts it away. It is drawn into the page body so it covers the header too.
function HowTo({ open, setOpen, hue }) {
  const [host, setHost] = useState(null), close = useRef(null);
  useEffect(() => { setHost(document.body); }, []);
  useEffect(() => {
    if (!open) return;
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", esc);
    close.current?.focus({ preventScroll: true });
    return () => document.removeEventListener("keydown", esc);
  }, [open, setOpen]);
  const row = (key, a, b, ta, tb) => (
    <div className={"cshowrow r-" + key}>
      <i className={"cshowmini m-" + key} />
      <span className="cshowarw"><Arrow d={a} className="pa" /><Arrow d={b} className="pb" /></span>
      <span className="cshowtxt"><b className="pa">{ta}</b><b className="pb">{tb}</b></span>
    </div>
  );
  return (
    <div className="cshow">
      <button type="button" className="cshowbtn" aria-expanded={open} aria-haspopup="dialog" aria-label="How ColorSphere works" onClick={() => setOpen(true)}>?</button>
      {host && createPortal(
        <div className={"cshowfull" + (open ? " on" : "")} role="dialog" aria-modal="true" aria-label="How ColorSphere works" aria-hidden={!open} style={{ "--h": hue }} onClick={() => setOpen(false)}>
          <button type="button" ref={close} className="cshowx" aria-label="Close" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
          <div className="cshowrows">
            {row("hue", "right", "left", "Color", "Color")}
            {row("lrv", "up", "down", "Lighter", "Darker")}
            {row("sat", "cw", "ccw", "More Saturated", "Less Saturated")}
          </div>
        </div>, host)}
    </div>
  );
}

// While the sphere is being turned, a fine scale shows the spec being changed, shaped like the
// turn that changes it: LRV a straight scale up the right side (dark at the bottom, light at the
// top), the color wheel a straight strip under the sphere that slides with the spin, and
// saturation a full ring round the sphere, gray at the top running clockwise to vivid. A dot marks
// where the paint sits, and a small label under the sphere says which way it is going.
// The name of a hue on the color wheel (OKLCH degrees), for the label while spinning.
const HUE_NAMES = [[10, "Pink"], [45, "Red"], [75, "Orange"], [110, "Yellow"], [190, "Green"], [275, "Blue"], [330, "Purple"], [360, "Pink"]];
const hueName = (h) => HUE_NAMES.find(([top]) => h < top)[1];
const R_RING = 93, EDGE = 94, SPAN = 85; // in the element's 200-unit square; the sphere's radius is 85
function Cue({ cue, pos, lim }) {
  const fl = Math.max(0, Math.min(1, (pos.lrv - lim.l0) / (lim.l1 - lim.l0 || 1))), fs = Math.max(0, Math.min(1, pos.sat / (lim.s1 || 100)));
  const h = pos.hue, ta = fs * 2 * Math.PI;
  // the strip is the whole color wheel, left to right; the dot runs along it as the sphere spins
  // and, past the right end, starts again at the left, since the wheel never ends
  const hueStops = Array.from({ length: 13 }, (_, k) => `oklch(.68 .15 ${k * 30})`), hx = -SPAN + (h / 360) * 2 * SPAN;
  const ax = cue?.axis;
  const word = !cue ? "" : ax === "tip" ? (cue.dir > 0 ? "Lighter" : "Darker") : ax === "twist" ? (cue.dir > 0 ? "More Saturated" : "Less Saturated") : hueName(h);
  const icon = !cue ? null : ax === "tip" ? (cue.dir > 0 ? "up" : "down") : ax === "twist" ? (cue.dir > 0 ? "cw" : "ccw") : cue.dir > 0 ? "right" : "left";
  return (
    <>
      <div className={"csring" + (ax === "twist" ? " on" : "")} style={{ "--h": h.toFixed(1) }} aria-hidden="true" />
      <svg className="cscue" viewBox="-100 -100 200 200" aria-hidden="true">
        <defs>
          <linearGradient id="cs-g-lrv" gradientUnits="userSpaceOnUse" x1="0" y1={SPAN} x2="0" y2={-SPAN}><stop offset="0" stopColor="#141414" /><stop offset="1" stopColor="#fafafa" /></linearGradient>
          <linearGradient id="cs-g-hue" gradientUnits="userSpaceOnUse" x1={-SPAN} y1="0" x2={SPAN} y2="0">{hueStops.map((c, k) => <stop key={k} offset={k / 12} stopColor={c} />)}</linearGradient>
        </defs>
        <g className={"cg" + (ax === "tip" ? " on" : "")}>
          <path className="ctrack" d={`M${EDGE} ${SPAN}V${-SPAN}`} />
          <path className="cline" d={`M${EDGE} ${SPAN}V${-SPAN}`} stroke="url(#cs-g-lrv)" />
          <circle className="cdot" cx={EDGE} cy={SPAN - fl * 2 * SPAN} r="4.2" />
        </g>
        <g className={"cg" + (ax === "twist" ? " on" : "")}>
          <circle className="ctrack ring" r={R_RING} />
          <circle className="cdot" cx={R_RING * Math.sin(ta)} cy={-R_RING * Math.cos(ta)} r="4.2" />
        </g>
        <g className={"cg" + (ax === "spin" ? " on" : "")}>
          <path className="ctrack" d={`M${-SPAN} ${EDGE}H${SPAN}`} />
          <path className="cline" d={`M${-SPAN} ${EDGE}H${SPAN}`} stroke="url(#cs-g-hue)" />
          <circle className="cdot" cx={hx} cy={EDGE} r="4.2" />
        </g>
      </svg>
      <div className={"cscuepill" + (cue ? " on" : "")} aria-hidden="true">{icon && <Arrow d={icon} />}<span>{word}</span></div>
    </>
  );
}

export default function ColorSphere({ initial }) {
  const [pos, setPos] = useState(SPHERE_START);
  const [points, setPoints] = useState(null);
  const [help, setHelp] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [cue, setCue] = useState(null); // the turn under way: { axis, dir }, cleared soon after it stops
  const cueRef = useRef({ v: null, t: 0 });
  const showCue = (axis, a) => {
    if (!a) return;
    const c = cueRef.current, dir = a > 0 ? 1 : -1;
    if (!c.v || c.v.axis !== axis || c.v.dir !== dir) { c.v = { axis, dir }; setCue(c.v); }
    clearTimeout(c.t); c.t = setTimeout(() => { c.v = null; setCue(null); }, 700);
  };
  const canvas = useRef(null), ball = useRef(null), st = useRef({ pos: SPHERE_START, lim: LIM, base: null, press: 0, vel: null, dirty: true, rot: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
  useEffect(() => {
    loadIndex().then((ix) => {
      const pts = spherePoints(ix.list), lim = sphereLimits(pts), s = st.current;
      s.lim = lim;
      s.pos = { ...s.pos, lrv: Math.max(lim.l0, Math.min(lim.l1, s.pos.lrv)), sat: Math.min(lim.s1, s.pos.sat) };
      setPos(s.pos); setPoints(pts);
    }).catch(() => {});
  }, []);

  // Where the sphere was left is kept for the visit, as on the home page. The how-to opens by
  // itself on a first visit, until the sphere is first turned.
  useEffect(() => {
    try { const v = JSON.parse(sessionStorage.getItem(KEY) || "null"); if (v && isFinite(v.hue) && isFinite(v.lrv) && isFinite(v.sat)) { st.current.pos = v; st.current.dirty = true; setPos(v); } } catch {}
    try { if (!localStorage.getItem(TIP_KEY)) setHelp(true); } catch {}
  }, []);
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(pos)); } catch {} }, [pos]);
  const used = () => { if (help) setHelp(false); try { localStorage.setItem(TIP_KEY, "1"); } catch {} };

  const paint = useMemo(() => (points ? nearestPaint(points, pos.hue, pos.lrv, pos.sat) : null) || initial, [points, pos, initial]);
  const pink = ink(paint.hex);
  useEffect(() => { document.documentElement.style.setProperty("--hero-ink", pink); return () => document.documentElement.style.removeProperty("--hero-ink"); }, [pink]);
  // a light tick under the finger each time the nearest paint changes, like a dial's detent
  const last = useRef(paint.id);
  useEffect(() => { if (last.current !== paint.id) { last.current = paint.id; if (st.current.moving) buzz(4); } }, [paint.id]);
  // The paint's Sample and Buy links, fetched once it has settled for a moment and kept for the visit.
  const linkCache = useRef(new Map()), [buy, setBuy] = useState(null);
  useEffect(() => {
    const id = paint.id, have = linkCache.current.get(id);
    if (have) { setBuy(have); return; }
    setBuy(null);
    const t = setTimeout(() => {
      fetch(`/sphere/links?id=${encodeURIComponent(id)}`).then((r) => (r.ok ? r.json() : null)).then((v) => {
        if (!v?.sample) return;
        linkCache.current.set(id, v);
        if (last.current === id) setBuy(v);
      }).catch(() => {});
    }, 220);
    return () => clearTimeout(t);
  }, [paint.id]);
  const colors = useRef(paint.hex);
  colors.current = paint.hex;
  useEffect(() => { st.current.dirty = true; }, [paint.hex]);

  // ---- Drawing ----
  useEffect(() => {
    const cv = canvas.current, gl = cv.getContext("webgl", { premultipliedAlpha: true, antialias: true, alpha: true });
    const none = () => { cv.dataset.nogl = "1"; };
    if (!gl) return none();
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return none();
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = Object.fromEntries(["base", "px", "press", "rot"].map((k) => [k, gl.getUniformLocation(prog, k)]));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    let raf = 0, t0 = performance.now(), size = 0;
    const fit = () => {
      const d = Math.min(3, window.devicePixelRatio || 1), w = Math.round(cv.clientWidth * d);
      if (w && w !== size) { size = w; cv.width = cv.height = w; gl.viewport(0, 0, w, w); st.current.dirty = true; }
    };
    const ro = new ResizeObserver(fit); ro.observe(cv); fit();
    const frame = (t) => {
      const s = st.current, dt = Math.min(48, t - t0); t0 = t;
      // coasting after a flick, on the axis the drag was on
      if (s.vel && !s.down) {
        s.turn(s.vel.axis, s.vel.v * dt); // reaching an end stop ends the coast (s.vel is cleared)
        if (s.vel) s.vel.v *= Math.exp(-dt / 260);
        if (!s.vel || Math.abs(s.vel.v) < 0.00004) { s.vel = null; s.moving = false; }
      }
      // pressing in is quick, letting go a little slower
      const pt = s.down ? 1 : 0;
      if (Math.abs(s.press - pt) > 0.004) { s.press += (pt - s.press) * Math.min(1, dt / (s.down ? 45 : 110)); s.dirty = true; }
      // the sphere's color moves to the next paint quickly rather than jumping
      const to = hexRgb(colors.current);
      if (!s.base) s.base = to;
      else if (s.base.some((v, k) => Math.abs(v - to[k]) > 0.002)) { const f = Math.min(1, dt / 70); s.base = s.base.map((v, k) => v + (to[k] - v) * f); s.dirty = true; }
      if (s.dirty && size) {
        s.dirty = false;
        gl.uniform3fv(U.base, s.base); gl.uniform1f(U.px, 2 / size); gl.uniform1f(U.press, s.press); gl.uniformMatrix3fv(U.rot, false, s.rot);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  // ---- Turning ----
  // One step on one axis. `a` is radians of turn as the hand sees it. Spin is endless; tip and
  // twist stop at the ends of their scales.
  const turn = (axis, a) => {
    const s = st.current, p = { ...s.pos };
    let moved = a;
    if (axis === "spin") p.hue = wrapHue(p.hue + (a * 180) / Math.PI);
    else {
      const [k, per, lo, hi] = axis === "tip" ? ["lrv", LRV_PER_RAD, s.lim.l0, s.lim.l1] : ["sat", SAT_PER_RAD, 0, s.lim.s1];
      const want = p[k] + a * per;
      p[k] = Math.max(lo, Math.min(hi, want));
      moved = (p[k] - s.pos[k]) / per;
      if (p[k] !== want && s.vel) s.vel = null;
    }
    // the ball turns as far as the value moved, so at an end stop it stops too
    s.rot = rotate(s.rot, axis, axis === "spin" ? moved : -moved);
    s.pos = p; s.dirty = true;
    setPos(p); showCue(axis, a);
  };
  st.current.turn = turn;

  const geo = () => { const r = ball.current.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, R: (r.width / 2) * BALL }; };
  const pointers = useRef(new Map());
  const down = (e) => {
    if (e.button) return;
    e.preventDefault(); // no text selection, no image drag, no long-press menu
    const g = geo(), dx = e.clientX - g.cx, dy = e.clientY - g.cy, d = Math.hypot(dx, dy) / g.R;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    const s = st.current;
    if (!s.down) buzz(6);
    s.down = true; s.vel = null; s.moving = true; setPressed(true); used();
    if (pointers.current.size === 2) { // two fingers: twist
      const [a, b] = [...pointers.current.values()];
      s.drag = { axis: "twist", two: true, ang: Math.atan2(b.y - a.y, b.x - a.x), hist: [] };
      return;
    }
    s.drag = d > RIM ? { axis: "twist", ang: Math.atan2(dy, dx), hist: [] } : { axis: null, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, hist: [] };
  };
  const move = (e) => {
    const s = st.current;
    if (!pointers.current.has(e.pointerId) || !s.drag) return;
    const g = geo();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const dr = s.drag, now = performance.now();
    if (dr.axis === "twist") {
      let ang;
      if (dr.two) { if (pointers.current.size < 2) return; const [a, b] = [...pointers.current.values()]; ang = Math.atan2(b.y - a.y, b.x - a.x); }
      else ang = Math.atan2(e.clientY - g.cy, e.clientX - g.cx);
      let da = ang - dr.ang; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
      dr.ang = ang; turn("twist", da); dr.hist.push([now, da]);
    } else {
      if (!dr.axis) {
        const mx = e.clientX - dr.x0, my = e.clientY - dr.y0;
        if (Math.hypot(mx, my) < 6) return;
        dr.axis = Math.abs(mx) >= Math.abs(my) ? "spin" : "tip";
      }
      const a = dr.axis === "spin" ? (e.clientX - dr.x) / g.R : -(e.clientY - dr.y) / g.R;
      dr.x = e.clientX; dr.y = e.clientY;
      turn(dr.axis, a); dr.hist.push([now, a]);
    }
    while (dr.hist.length && now - dr.hist[0][0] > 90) dr.hist.shift();
  };
  const up = (e) => {
    // a lost capture after a normal release has nothing left to do (the coast must keep going)
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    const s = st.current, dr = s.drag;
    if (pointers.current.size) return;
    s.down = false; s.drag = null; setPressed(false);
    if (dr?.axis && dr.hist.length > 1 && e.type === "pointerup") {
      const span = Math.max(16, performance.now() - dr.hist[0][0]), sum = dr.hist.reduce((t, h) => t + h[1], 0);
      const v = sum / span;
      if (Math.abs(v) > 0.0004) { s.vel = { axis: dr.axis, v: Math.max(-0.012, Math.min(0.012, v)) }; return; }
    }
    s.moving = false;
  };
  // The wheel: up and down tips, sideways spins, and with Shift (or a trackpad's ctrl wheel) it twists.
  useEffect(() => {
    const el = ball.current;
    const wheel = (e) => {
      e.preventDefault(); used();
      const k = e.deltaMode === 1 ? 16 : 1, R = (el.clientWidth / 2) * BALL, t = st.current.turn;
      if (e.shiftKey || e.ctrlKey) t("twist", (-(e.deltaY || e.deltaX) * k) / (R * 1.2));
      else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) t("spin", (-e.deltaX * k) / R);
      else t("tip", (-e.deltaY * k) / R);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
  const key = (e) => {
    const big = e.shiftKey ? 3 : 1, step = { ArrowLeft: ["spin", -0.09], ArrowRight: ["spin", 0.09], ArrowUp: ["tip", 0.042], ArrowDown: ["tip", -0.042], "]": ["twist", 0.094], "[": ["twist", -0.094], PageUp: ["twist", 0.094], PageDown: ["twist", -0.094] }[e.key];
    if (!step) return;
    e.preventDefault(); used(); turn(step[0], step[1] * big);
  };

  return (
    <section className="cs wall" data-hero style={{ "--paint": paint.hex, "--pink": pink }}>
      <div className="csstage">
        <div className={"csball" + (pressed ? " on" : "")} ref={ball} tabIndex={0} role="slider"
          aria-label="ColorSphere" aria-valuemin={st.current.lim.l0} aria-valuemax={st.current.lim.l1} aria-valuenow={Math.round(pos.lrv)}
          aria-valuetext={`${paint.n}. LRV ${Math.round(pos.lrv)}, saturation ${Math.round(pos.sat)}%. Left and right arrows change hue, up and down change LRV, brackets change saturation.`}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onKeyDown={key}
          onContextMenu={(e) => e.preventDefault()} onDragStart={(e) => e.preventDefault()}>
          <i className="csshadow" aria-hidden="true" />
          <canvas ref={canvas} className="cscanvas" aria-hidden="true" />
          <Cue cue={cue} pos={pos} lim={st.current.lim} />
        </div>
      </div>
      <HowTo open={help} setOpen={setHelp} hue={Math.round(pos.hue)} />
      <aside className="csside">
        <h1 className="cstitle disp">ColorSphere</h1>
        <div className="cschip">
          <Link className="cschipa" href={`/${paint.brandKey}/${paint.slug}`} aria-label={`${paint.n}, ${paint.brand} ${paint.code}`}>
            <div className="cschipface" style={{ "--c": paint.hex }} />
            <div className="cschiplbl">
              <b key={paint.id}>{paint.n}</b>
              <span>{paint.brand} · <Code>{paint.code}</Code></span>
            </div>
          </Link>
          <SaveButton c={paint} />
        </div>
        <dl className="csspecs">{featuredSpecs(paint).map(([q, v]) => <div key={q}><dt>{q}</dt><dd>{v}</dd></div>)}</dl>
        {/* Sample | Buy | +. Until the paint's links arrive, Sample and Buy lead to its page. */}
        <BuyBar c={paint} sample={buy?.sample} shop={buy?.shop} store={buy?.store} className="onpaint csbtns" />
      </aside>
    </section>
  );
}
