// Small server-rendered pieces shared by every page.
import Link from "next/link";
import { ink, fl } from "../lib/ids.js";
import SaveButton from "./SaveButton.jsx";
import { Code } from "./Code.jsx";
import BuyBar from "./BuyBar.jsx";

export const hrefOf = (c) => `/${c.brandKey}/${c.slug}`;

// The paint chip: exact flat color on top, name and number on the white label, and a round tab
// where the two meet that saves the chip to the swatch tray.
export function Chip({ c, sub, href }) {
  const body = (<><div className="face" style={{ "--c": c.hex }} /><div className="lbl"><b>{c.n}</b><span>{sub ?? <>{c.brand}{c.code && <> · <Code>{c.code}</Code></>}</>}</span></div></>);
  return (
    <div className="chip">
      {href === false ? body : <Link className="chipa" href={href || hrefOf(c)}>{body}</Link>}
      <SaveButton c={c} />
    </div>
  );
}

export const Cta = ({ c, sm }) => <BuyBar c={c} sample={c.sample} shop={c.shop} store={c.store} dot sm={sm} />;

export function Dock({ c }) {
  return (
    <div className="dock" style={{ "--paint": c.hex }}>
      <i /><b>{c.n}</b><span><Code>{c.code}</Code>{c.lrv == null ? "" : <> · <Code>LRV {c.lrv}</Code></>}</span>
      <BuyBar c={c} sample={c.sample} shop={c.shop} store={c.store} sm />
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
          {/* the site as it is now: the header's tools, the brands, the most searched color words */}
          {col("Brands", [["/sherwin-williams", "Sherwin-Williams"], ["/benjamin-moore", "Benjamin Moore"], ["/behr", "Behr"], ["/farrow-ball", "Farrow & Ball"]])}
          {col("Tools", [["/", "Select A Swatch"], ["/sphere", "The Color Sphere"], ["/match", "Match My Color"], ["/compare", "Compare Colors"], ["/pick", "Match My Photo"], ["/palette", "My Palette"]])}
          {col("Colors", [["/white-paint-colors", "White"], ["/greige-paint-colors", "Greige"], ["/beige-paint-colors", "Beige"], ["/gray-paint-colors", "Gray"], ["/sage-green-paint-colors", "Sage Green"], ["/navy-blue-paint-colors", "Navy Blue"], ["/colors", "All Colors"]])}
        </div>
        <p>Screens vary, so order a sample before you buy. A match is the closest color by our calculation, not the same formula. Some links earn a commission. Color names belong to their brands.</p>
      </div>
    </footer>
  );
}
