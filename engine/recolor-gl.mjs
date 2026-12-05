// WebGL renderer for the recolor shader. Framework-free: give it a canvas, a photo and masks.
// Changing a paint color or dragging the before/after slider only updates numbers on the GPU,
// so it redraws instantly on any phone.
import { RECOLOR_GLSL } from "./recolor.mjs";

const VERT = "attribute vec2 a; varying vec2 vUv; void main() { vUv = vec2(a.x * 0.5 + 0.5, 0.5 - a.y * 0.5); gl_Position = vec4(a, 0.0, 1.0); }";

export function createRecolorRenderer(canvas, glsl = RECOLOR_GLSL) {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
  if (!gl) throw new Error("WebGL is not available");
  const shader = (type, src) => {
    const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
    return o;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, glsl)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "a"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  // pixels go to the GPU exactly as stored: no color conversion, no premultiplying
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const U = (n) => gl.getUniformLocation(prog, n);
  const texture = (unit) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  texture(0); texture(1);
  gl.uniform1i(U("uImage"), 0); gl.uniform1i(U("uMask"), 1);
  const on = [0, 0, 0, 0];
  let w = 0, h = 0, split = 0;
  const upload = (unit, source, width, height) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    if (ArrayBuffer.isView(source)) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(source.buffer, source.byteOffset, source.byteLength));
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  };
  return {
    // source: an image, canvas, ImageBitmap or RGBA bytes (then pass width and height)
    setImage(source, width = source.width, height = source.height) {
      w = width; h = height; canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); upload(0, source, w, h);
    },
    // RGBA, one surface per channel, any size (it is stretched over the photo)
    setMasks(source, width = source.width, height = source.height) { upload(1, source, width, height); },
    // n: 0..3. base and target are linear-light [r,g,b]; pass null to switch the surface off
    setLayer(n, base, target) {
      on[n] = base && target ? 1 : 0;
      if (on[n]) { gl.uniform3fv(U("uBase" + n), base); gl.uniform3fv(U("uTarget" + n), target); }
    },
    setSplit(x) { split = x; },
    render() { gl.uniform4fv(U("uOn"), on); gl.uniform1f(U("uSplit"), split); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); },
    // top row first, like a canvas
    readPixels() {
      const raw = new Uint8Array(w * h * 4), out = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      for (let y = 0; y < h; y++) out.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      return out;
    },
    gl,
  };
}
