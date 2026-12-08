// Small server-rendered pieces shared by every page.
import Link from "next/link";
import { ink, fl } from "../lib/ids.js";
import SaveButton from "./SaveButton.jsx";

export const hrefOf = (c) => `/${c.brandKey}/${c.slug}`;

// The paint chip: exact flat color on top, name and number on the white label, and a round tab
// where the two meet that saves the chip to the swatch tray.
export function Chip({ c, sub, href }) {
  const body = (<><div className="face" style={{ "--c": c.hex }} /><div className="lbl"><b>{c.n}</b><span>{sub ?? [c.brand, c.code].filter(Boolean).join(" · ")}</span></div></>);
  return (
    <div className="chip">
      {href === false ? body : <Link className="chipa" href={href || hrefOf(c)}>{body}</Link>}
      <SaveButton c={c} />
    </div>
  );
}

export function Cta({ name, hex, sample, shop, store, sm, c }) {
  const cls = sm ? " sm" : "";
  return (
    <div className="cta">
      <a className={"btn" + cls} href={sample} target="_blank" rel="sponsored noopener" aria-label={`Order a sample of ${name}`}><i style={{ background: hex }} />Sample</a>
      <a className={"btn o" + cls} href={shop} target="_blank" rel="sponsored noopener" aria-label={`Shop ${name} at ${store}`}>Shop at {store}</a>
      {c && <SaveButton c={c} className="inline" />}
    </div>
  );
}

export function Dock({ c }) {
  return (
    <div className="dock" style={{ "--paint": c.hex }}>
      <i /><b>{c.n}</b><span>{[c.code, c.lrv == null ? "" : "LRV " + c.lrv].filter(Boolean).join(" · ")}</span>
      <a href={c.sample} target="_blank" rel="sponsored noopener">Sample</a>
      <a className="s" href={c.shop} target="_blank" rel="sponsored noopener" title={c.store}>Shop</a>
      <SaveButton c={c} className="inline" />
    </div>
  );
}

// Sets the header text color while it sits over a wall.
export const HeroInk = ({ hex }) => <style>{`:root{--hero-ink:${ink(hex)}}`}</style>;
export const paint = (hex) => ({ "--paint": hex, "--pink": ink(hex) });
export { ink, fl };

export function Footer() {
  const col = (h, items) => (<div><h4>{h}</h4><ul>{items.map(([href, t]) => <li key={href}><Link href={href}>{t}</Link></li>)}</ul></div>);
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="cols">
          {col("Brands", [["/sherwin-williams", "Sherwin-Williams"], ["/benjamin-moore", "Benjamin Moore"], ["/behr", "Behr"], ["/farrow-ball", "Farrow & Ball"]])}
          {col("Tools", [["/compare", "Compare colors"], ["/match", "Match across brands"], ["/palette", "Build a palette"], ["/pick", "Pick a color from a photo"]])}
          {col("Colors", [["/white-paint-colors", "White"], ["/greige-paint-colors", "Greige"], ["/sage-green-paint-colors", "Sage green"], ["/navy-blue-paint-colors", "Navy blue"], ["/colors", "Every color list"]])}
        </div>
        <p>Screens vary, so order a sample before you buy. A match is the closest color by our calculation, not the same formula. Some links earn a commission. Color names belong to their brands.</p>
      </div>
    </footer>
  );
}
