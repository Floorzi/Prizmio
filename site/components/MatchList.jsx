"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import Split from "./Split.jsx";
import SaveButton from "./SaveButton.jsx";
import BuyBar from "./BuyBar.jsx";
import BrandPicker from "./BrandPicker.jsx";
import FitText from "./FitText.jsx";
import { Code } from "./Code.jsx";
import { BRANDS } from "../lib/ids.js";

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Closest matches, the same wherever they appear: the closest colors ranked by Match Score. The
// brand filter is the home page's Brand control (components/BrandPicker.jsx), the same everywhere.
// All brands by default, any brands can be picked, and the list keeps its length.
// Each row is one tap: the color, its name and brand, its score, and a + to save it.
//   - On a color page the rows feed the section's one slider (onPick, selected).
//   - On a Match page (hero) the comparison is the page's opening: the two colors side by side in
//     the room scene's 3:2 shape, "See" on each, Swatch / Room under it. The list sits under it
//     and every row tapped swaps the right-hand color.
//   lists: { brandKey: [match, ...] } from matchLists() in lib/db.js, each brand's ten best.
export default function MatchList({ c, lists, limit = 10, brands: start, more, splitHeight, onPick, selected, hero, title }) {
  const keys = BRANDS.map((b) => b.key).filter((k) => lists[k]?.length);
  const [picked, setPicked] = useState(start?.length ? start : []); // empty = All brands
  const shown = useMemo(() => (picked.length ? picked : keys).flatMap((k) => lists[k]).sort((p, q) => p.dE - q.dE).slice(0, limit), [picked, lists, limit]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState(null);
  const own = !onPick, on = own ? shown.find((m) => m.id === sel) || shown[0] : null;
  const current = own ? on?.id : selected;
  const pick = (m) => (own ? setSel(m.id) : onPick(m));
  if (!shown.length) return null;
  const filter = <BrandPicker value={picked} onChange={setPicked} className="brandpick" label={false} />;
  const rows = (
    <ul className="mrows">
      <li className="mhead" aria-hidden="true"><span>Color</span><span>Match Score</span></li>
      {shown.map((m) => (
        <li key={m.id} className="mrow" aria-current={m.id === current || undefined}>
          <button type="button" className="mpick" onClick={() => { pick(m); if (hero) window.scrollTo({ top: 0, behavior: "smooth" }); }} aria-label={`Compare ${m.n} with ${c.n}. Match Score ${m.score}, ${m.label}.`}>
            <i className="msw" style={{ background: m.hex }} />
            <span className="mname"><b>{m.n}</b><small>{m.brand} · <Code>{m.code}</Code></small></span>
            <span className="mscore"><b>{m.score}</b><small>{cap(m.label)}</small></span>
          </button>
          <SaveButton c={m} className="inline" />
        </li>
      ))}
    </ul>
  );
  const moreLink = more && <Link className="tlink mmore" href={more.href}>{more.text}</Link>;
  if (hero) return (
    <>
      <div className="mhero">
        <Split a={c} b={on} see aside={filter} />
      </div>
      <div className="wrap mhero-under">
        <div className="mlist-body">{title && <div className="mlist-title"><FitText as="h1" lines={[title]} maxVh={9} /></div>}{rows}{moreLink}</div>
      </div>
    </>
  );
  return (
    <div className={"mlist" + (own ? " own" : "")}>
      {own && (
        <div className="mlist-split">
          <Split a={c} b={on} height={splitHeight} />
          <div className="mlist-on">
            <Link className="tlink" href={`/${on.brandKey}/${on.slug}`}>See {on.n}</Link>
            <BuyBar c={on} sample={on.sample} shop={on.shop} store={on.store} sm />
          </div>
        </div>
      )}
      <div className="mlist-body">{filter}{rows}{moreLink}</div>
    </div>
  );
}
