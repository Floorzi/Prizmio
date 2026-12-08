// Break a color name into at most two balanced lines.
export function nameLines(name) {
  const w = name.toUpperCase().split(" ");
  if (w.length < 2 || name.length <= 9) return [name.toUpperCase()];
  let best = 1, bd = 1e9;
  for (let k = 1; k < w.length; k++) { const d = Math.abs(w.slice(0, k).join(" ").length - w.slice(k).join(" ").length); if (d < bd) { bd = d; best = k; } }
  return [w.slice(0, best).join(" "), w.slice(best).join(" ")];
}
