// A photo chosen in the header's camera menu, held until the tool it was chosen for picks it up.
let held = null;
export const putPhoto = (tool, file) => { held = { tool, file }; if (typeof window !== "undefined") window.dispatchEvent(new Event("prizmio:photo")); };
export const takePhoto = (tool) => { if (!held || held.tool !== tool) return null; const f = held.file; held = null; return f; };
