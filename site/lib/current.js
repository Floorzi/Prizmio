// The color the visitor last had in front of them, kept for the visit.
//   current: the last color on Select A Swatch or The Color Sphere, so opening either one starts on
//            the color the other was showing.
//   ball:    the last color seen anywhere (those two and every color page). The Color Sphere button in
//            the header is painted with it, and repaints the moment it changes.
const KEY = "prizmio:current", BALL = "prizmio:ball";
export const readCurrent = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || "null")?.id || null; } catch { return null; } };
export const writeCurrent = (id, hex) => { try { if (id) sessionStorage.setItem(KEY, JSON.stringify({ id })); } catch {} if (hex) writeBall(hex); };
export const readBall = () => { try { return sessionStorage.getItem(BALL); } catch { return null; } };
export function writeBall(hex) {
  try { sessionStorage.setItem(BALL, hex); } catch {}
  window.dispatchEvent(new CustomEvent("prizmio:ball", { detail: hex }));
}
