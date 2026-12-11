// The Color Sphere's ball, drawn by WebGL: shared by the full sphere (components/ColorSphere.jsx)
// and the small spinning ball in the header (components/Header.jsx).
// ts scales the paint texture (1 on the big ball; smaller makes coarser bumps for a tiny ball) and
// bump scales how strongly the stipple catches the light (1 on the big ball).
export const VERT = `attribute vec2 p; varying vec2 v; void main(){ v = p; gl_Position = vec4(p, 0., 1.); }`;
// Satin paint over a ball, lit by one soft key light from the upper left, a faint studio window in
// the gloss, and a little light bounced back from the wall, which is the paint. The lit side shows
// the paint exactly; nothing washes it lighter. `press` (0 to 1) is a
// finger pressing in: the middle shades slightly and the gloss softens, as on a soft-touch ball.
// The paint is hand-applied: a faint, soft unevenness in its depth and a fine orange-peel in its
// gloss. Both belong to the ball (`rot` takes a point on the screen back to the ball's own
// surface), so they turn with it while the light stays put, which is what makes it read as turning.
export const FRAG = `precision highp float;
varying vec2 v;
uniform vec3 base; uniform float px; uniform float press; uniform mat3 rot; uniform float ts; uniform float bump;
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
  vec3 o = rot * n0 * ts;                              // the same point on the ball's own surface (ts: texture scale)
  float mott = vn(o * 2.8) * .55 + vn(o * 6.1 + 7.) * .3 + vn(o * 12.5 + 3.) * .15;
  float e = .004, p0 = peel(o);
  vec3 g = vec3(peel(o + vec3(e, 0., 0.)) - p0, peel(o + vec3(0., e, 0.)) - p0, peel(o + vec3(0., 0., e)) - p0) / e;
  g = g * rot;                                         // back to the screen's frame
  vec3 n = normalize(n0 - .0009 * bump * (g - dot(g, n0) * n0)); // the stipple tilts the surface a little
  vec3 L = normalize(vec3(-.55, .6, .9)), V = vec3(0., 0., 1.), H = normalize(L + V);
  // True to the paint: where the light falls the ball shows the paint's own color exactly (factor
  // 1.0, never brighter); shading only darkens from there. The texture moves it by a few percent at
  // most, and the only white is one small, soft highlight, a faint window glint and a hairline rim.
  vec3 col = toLin(base) * mix(1.03, .96, mott);
  // the ball's shape sets the light (the face at the paint's own color); the stipple then adds tiny
  // highlights and shadows around it, as much lighter as darker, so the color stays true on average
  float wrap = max((dot(n0, L) + .35) / 1.35, 0.);
  float stip = 1. + 2.4 * bump * (dot(n, L) - dot(n0, L));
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

// Turns the ball's orientation (a 3x3 matrix, rows first) by `a` radians: spin about the screen's
// up axis, tip about its across axis, twist about the axis pointing out of the screen. Rows are
// kept square to each other so the turns never pile up into a skew.
export function rotate(R, axis, a) {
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

// Compiles the ball's program on a canvas. Returns null without WebGL.
export function ballGL(cv) {
  const gl = cv.getContext("webgl", { premultipliedAlpha: true, antialias: true, alpha: true });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = Object.fromEntries(["base", "px", "press", "rot", "ts", "bump"].map((k) => [k, gl.getUniformLocation(prog, k)]));
  gl.uniform1f(U.ts, 1); gl.uniform1f(U.bump, 1);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return { gl, U };
}
