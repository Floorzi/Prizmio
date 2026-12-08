"use client";
import { swatchOf, toggleSaved, useSaved } from "../lib/saved.js";

// The round tab on a paint chip: tap it to drop that chip into the swatch tray, tap again to
// take it back out. On save, the tray's button in the header is told where the chip left from,
// so it can show the chip flying in.
export default function SaveButton({ c, className = "" }) {
  const sw = swatchOf(c), saved = useSaved();
  if (!sw) return null;
  const on = saved.some((x) => x.id === sw.id);
  const tap = (e) => {
    e.preventDefault(); e.stopPropagation();
    const added = toggleSaved(sw);
    if (added === "full") window.dispatchEvent(new CustomEvent("prizmio:full"));
    else if (added) window.dispatchEvent(new CustomEvent("prizmio:saved", { detail: { hex: sw.hex, from: e.currentTarget.getBoundingClientRect() } }));
  };
  return (
    <button type="button" className={"save " + className} aria-pressed={on} aria-label={on ? `Remove ${sw.n} from My Swatches` : `Save ${sw.n} to My Swatches`} onClick={tap} onKeyDown={(e) => e.stopPropagation()}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {on ? <path d="m5.5 12.5 4.2 4.2L18.5 8" /> : <path d="M12 5.5v13M5.5 12h13" />}
      </svg>
    </button>
  );
}
