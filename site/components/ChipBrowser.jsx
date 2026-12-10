"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { loadIndex } from "../lib/index-client.js";
import { oklch } from "../../engine/color.mjs";
import SaveButton from "./SaveButton.jsx";
import { Code } from "./Code.jsx";
import BrandPicker from "./BrandPicker.jsx";
import PickMenu from "./PickMenu.jsx";

// A long list of chips with filters. The first screenful arrives in the page itself;
// a brand's full range is pulled from the shared color index when asked for.
export default function ChipBrowser({ initial, items, brandKey, total }) {
  const [list, setList] = useState(items || null), [brands, setBrands] = useState([]), [fam, setFam] = useState("all"), [sort, setSort] = useState("light"), [n, setN] = useState(initial.length);
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (!items && brandKey && touched && !list) loadIndex().then((ix) => setList(ix.list.filter((c) => c.brandKey === brandKey))); }, [touched, items, brandKey, list]);
  const act = (f) => (v) => { setTouched(true); f(v); };
  const shown = useMemo(() => {
    if (!touched || !list) return initial;
    let l = list.filter((c) => (!brands.length || brands.includes(c.brandKey)) && (fam === "all" || c.family === fam));
    l = sort === "light" ? [...l].sort((a, b) => (b.lrv ?? 0) - (a.lrv ?? 0)) : sort === "dark" ? [...l].sort((a, b) => (a.lrv ?? 0) - (b.lrv ?? 0)) : [...l].sort((a, b) => oklch(a.hex).h - oklch(b.hex).h);
    return l;
  }, [touched, list, brands, fam, sort, initial]);
  const count = touched && list ? shown.length : total;
  const fams = brandKey ? ["White", "Neutral", "Black", "Brown", "Red", "Orange", "Yellow", "Green", "Blue", "Purple", "Pink"] : null;
  const seg = (opts, val, set, label) => (<div className="segscroll"><div className="seg" role="group" aria-label={label}>{opts.map(([k, t]) => <button key={k} type="button" aria-pressed={val === k} onClick={() => act(set)(k)}>{t}</button>)}</div></div>);
  return (
    <div>
      <div className="filters">
        {!brandKey && <BrandPicker value={brands} onChange={act(setBrands)} className="brandpick" label={false} />}
        {fams && <PickMenu options={[["all", "All colors"], ...fams.map((f) => [f, f])]} value={fam} onChange={act(setFam)} label="Color family" />}
        {seg([["light", "Light to dark"], ["dark", "Dark to light"], ["hue", "By hue"]], sort, setSort, "Order")}
      </div>
      <div className="chips dense">
        {shown.slice(0, n).map((c) => (
          <div className="chip" key={c.brandKey + c.slug}>
            <Link className="chipa" href={`/${c.brandKey}/${c.slug}`}>
              <div className="face" style={{ "--c": c.hex }} />
              <div className="lbl"><b>{c.n}</b><span>{brandKey ? <Code>{c.code}</Code> : c.brand}</span><span>{c.lrv == null ? "" : <Code>LRV {c.lrv}</Code>}</span></div>
            </Link>
            <SaveButton c={c} />
          </div>
        ))}
      </div>
      {n < count && <div className="cta" style={{ justifyContent: "center", marginTop: 32 }}><button type="button" className="btn o" onClick={() => { setTouched(true); setN((v) => v + 240); }}>Show more colors</button></div>}
    </div>
  );
}
