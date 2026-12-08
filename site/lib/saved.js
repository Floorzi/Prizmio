// The swatch tray: the colors a visitor has saved, kept on their own device.
// One small store shared by every save button and by the tray, on every page.
import { useSyncExternalStore } from "react";
import { idOf } from "./ids.js";

const KEY = "prizmio:swatches", MAX = 48, NONE = [];
let list = NONE, loaded = false;
const subs = new Set();

function read() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); if (Array.isArray(v)) list = v.filter((c) => c && c.id && c.hex); } catch {}
  // another tab saved or removed a swatch
  window.addEventListener("storage", (e) => { if (e.key === KEY) { loaded = false; read(); subs.forEach((f) => f()); } });
}
function write(next) {
  list = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  subs.forEach((f) => f());
}
const subscribe = (f) => { read(); subs.add(f); return () => subs.delete(f); };
const snapshot = () => { read(); return list; };

// Just what a swatch needs to draw itself and link to its page.
export const swatchOf = (c) => {
  const n = c.n ?? c.name, id = c.id || (c.slug && c.code ? idOf(c) : null);
  return id && c.hex && c.brandKey ? { id, n, code: c.code, hex: c.hex, lrv: c.lrv ?? null, slug: c.slug, brandKey: c.brandKey, brand: c.brand } : null;
};
export const useSaved = () => useSyncExternalStore(subscribe, snapshot, () => NONE);
export const isSaved = (id) => snapshot().some((c) => c.id === id);
// Newest first. Returns true when the swatch was added, false when it was taken out.
export function toggleSaved(sw) {
  const cur = snapshot();
  if (cur.some((c) => c.id === sw.id)) { write(cur.filter((c) => c.id !== sw.id)); return false; }
  write([sw, ...cur].slice(0, MAX));
  return true;
}
export const removeSaved = (id) => write(snapshot().filter((c) => c.id !== id));
export const clearSaved = () => write(NONE);
