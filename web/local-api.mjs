// Prizmio photo painter with no server: answers the page's /api/ requests from a worker on this
// phone (brain.mjs) instead of from web/serve.mjs. Load before app.js; app.js uses
// globalThis.prizmioApi in place of fetch when it is set.
const worker = new Worker(new URL("./brain.mjs", import.meta.url), { type: "module" });
const waiting = new Map(); let seq = 0;
let ready = false;

// ---- a thin bar along the top while the wall finder downloads (about 220 MB, once) ----
const bar = document.createElement("div");
bar.id = "brainbar";
bar.innerHTML = `<div class="fill"></div><span></span>`;
const css = document.createElement("style");
css.textContent = `#brainbar{position:fixed;left:0;right:0;top:0;z-index:50;padding:calc(env(safe-area-inset-top) + 6px) 14px 8px;background:rgba(18,18,22,.92);color:#fff;font:13px/1.3 system-ui,sans-serif}
#brainbar .fill{position:absolute;left:0;bottom:0;height:3px;width:0;background:#00a862;transition:width .2s}
#brainbar.err{background:#9b1c1c}`;
document.head.append(css);
const show = (text, frac) => {
  if (!bar.isConnected) document.body.append(bar);
  bar.querySelector("span").textContent = text;
  if (frac != null) bar.querySelector(".fill").style.width = Math.round(frac * 100) + "%";
};
const mb = (n) => Math.round(n / 1048576);

worker.onmessage = (e) => {
  const m = e.data;
  if (m.type === "progress") show(m.got >= m.total ? "Starting the wall finder" : `Downloading the wall finder, first visit only: ${mb(m.got)} of ${mb(m.total)} MB`, m.got / m.total);
  else if (m.type === "status") show(m.text, 1);
  else if (m.type === "ready") { ready = true; bar.remove(); console.log("[brain] wall finder on the " + (m.gpu ? "graphics chip" : "processor")); }
  else if (m.type === "failed") { bar.classList.add("err"); show("The wall finder could not load: " + m.error + ". Reload to try again."); }
  else if (m.type === "log") console.log("[brain]", m.text);
  else waiting.get(m.reqId)?.(m);
};
worker.onerror = (e) => { bar.classList.add("err"); show("The wall finder stopped: " + (e.message || "unknown error")); };
// start downloading straight away, while the person picks a photo
worker.postMessage({ type: "load", cpu: location.hash !== "#gpu" });

const jsonResponse = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

async function api(url, opts = {}) {
  const path = String(url);
  if (path.endsWith("/api/colors")) return fetch(new URL("./colors.json", import.meta.url));
  if (path.endsWith("/api/photo")) {
    const reqId = ++seq, id = "p" + reqId;
    const m = await new Promise((ok) => { waiting.set(reqId, ok); worker.postMessage({ type: "photo", reqId, id, blob: opts.body }); });
    waiting.delete(reqId);
    if (!ready) show("Photo ready. The wall finder is still loading, so the first tap waits for it.");
    return m.error ? jsonResponse({ error: m.error }, 500) : jsonResponse({ id: m.id, width: m.width, height: m.height });
  }
  if (path.endsWith("/api/tap")) {
    const { id, taps } = JSON.parse(opts.body);
    const clean = (taps || []).slice(0, 24).map((t) => ({ x: Math.min(1, Math.max(0, +t.x)), y: Math.min(1, Math.max(0, +t.y)), add: t.add !== false }));
    if (opts.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const reqId = ++seq, enc = new TextEncoder();
    // the same framing the server sends: [4-byte length][JSON header][one byte a pixel]
    const body = new ReadableStream({
      start(ctl) {
        const done = () => { waiting.delete(reqId); try { ctl.close(); } catch {} };
        opts.signal?.addEventListener("abort", () => { waiting.delete(reqId); try { ctl.error(new DOMException("Aborted", "AbortError")); } catch {} });
        waiting.set(reqId, (m) => {
          if (m.type === "frame") {
            const h = enc.encode(JSON.stringify(m.head)), out = new Uint8Array(4 + h.length + m.mask.length);
            new DataView(out.buffer).setUint32(0, h.length); out.set(h, 4); out.set(m.mask, 4 + h.length);
            ctl.enqueue(out);
          } else if (m.type === "end") { if (m.error) { waiting.delete(reqId); ctl.error(new Error(m.error)); } else done(); }
        });
        worker.postMessage({ type: "tap", reqId, id, taps: clean });
      },
    });
    return new Response(body, { status: 200, headers: { "content-type": "application/octet-stream" } });
  }
  return fetch(url, opts);
}
globalThis.prizmioApi = api;
