// The swatch tray: the colors a visitor has saved, kept on their own device.
// One small store shared by every save button and by the tray, on every page.
import { useSyncExternalStore } from "react";
import { idOf } from "./ids.js";

// 25 at most: room for a whole-house order, short of a cart that looks like a mistake.
export const MAX = 25;
const KEY = "prizmio:swatches", NONE = [];
let list = NONE, loaded = false;
const subs = new Set();

function read() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); if (Array.isArray(v)) list = v.filter((c) => c && c.id && c.hex).slice(0, MAX); } catch {}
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
// In the order they were saved, newest last, beside the drawer's + chip. Returns true when the swatch was added, false when it was taken out, and "full"
// when there was no room (nothing changes; the drawer opens to say so).
export function toggleSaved(sw) {
  const cur = snapshot();
  if (cur.some((c) => c.id === sw.id)) { write(cur.filter((c) => c.id !== sw.id)); return false; }
  if (cur.length >= MAX) return "full";
  write([...cur, sw]);
  return true;
}
export const removeSaved = (id) => write(snapshot().filter((c) => c.id !== id));
export const clearSaved = () => write(NONE);
// Put back what Clear All took (the undo).
export const restoreSaved = (list) => write(list.slice(0, MAX));
// Swatches arriving from a shared link: added after what is already here, while there is room.
// Nothing already saved is ever dropped. Returns how many were added.
export function addSaved(list) {
  const cur = snapshot(), have = new Set(cur.map((c) => c.id)), fresh = [];
  for (const c of list) { if (cur.length + fresh.length >= MAX) break; if (c && !have.has(c.id)) { have.add(c.id); fresh.push(c); } }
  if (fresh.length) write([...cur, ...fresh]);
  return fresh.length;
}
// The visitor dragged the chips into a new order: ids, first to last.
export function reorderSaved(ids) {
  const cur = snapshot(), by = new Map(cur.map((c) => [c.id, c]));
  const next = ids.map((id) => by.get(id)).filter(Boolean);
  if (next.length === cur.length) write(next);
}
