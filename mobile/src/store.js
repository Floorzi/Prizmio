// Saved colors and the Compare tray. Kept on the phone with AsyncStorage.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "prizmio.v1";
export const MAX_COMPARE = 4;
const Ctx = createContext(null);

export function StoreProvider({ children }) {
  const [state, setState] = useState({ saved: [], compare: [], ready: false });
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((s) => { const j = s ? JSON.parse(s) : {}; setState({ saved: j.saved || [], compare: (j.compare || []).slice(0, MAX_COMPARE), ready: true }); })
      .catch(() => setState((p) => ({ ...p, ready: true })));
  }, []);
  const update = useCallback((fn) => setState((p) => {
    const n = { ...p, ...fn(p) };
    AsyncStorage.setItem(KEY, JSON.stringify({ saved: n.saved, compare: n.compare })).catch(() => {});
    return n;
  }), []);
  const api = useMemo(() => ({
    toggleSaved: (id) => update((p) => ({ saved: p.saved.includes(id) ? p.saved.filter((x) => x !== id) : [id, ...p.saved] })),
    // Adds to Compare. When the tray is full the oldest color makes room.
    addCompare: (id) => update((p) => (p.compare.includes(id) ? {} : { compare: [...p.compare, id].slice(-MAX_COMPARE) })),
    setCompareAt: (i, id) => update((p) => { if (p.compare.includes(id)) return {}; const c = [...p.compare]; if (i < c.length) c[i] = id; else c.push(id); return { compare: c.slice(0, MAX_COMPARE) }; }),
    removeCompare: (id) => update((p) => ({ compare: p.compare.filter((x) => x !== id) })),
  }), [update]);
  const value = useMemo(() => ({ ...state, ...api }), [state, api]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useStore = () => useContext(Ctx);
