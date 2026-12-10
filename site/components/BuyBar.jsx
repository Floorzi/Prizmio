import SaveButton from "./SaveButton.jsx";

// The one buying control on Prizmio: Sample | Buy as one split button, then the round +. Sample orders a
// sample, Buy goes to the store that sells the paint, + drops the color into My Swatches.
// Without links yet (ColorSphere before they arrive) Sample and Buy lead to the color's page.
export default function BuyBar({ c, sample, shop, store, dot, sm, className = "" }) {
  const live = (href) => (href ? { href, target: "_blank", rel: "sponsored noopener" } : { href: `/${c.brandKey}/${c.slug}#buy` });
  return (
    <div className={"buybar" + (sm ? " sm" : "") + (className ? " " + className : "")}>
      <a className="btn" {...live(sample)} aria-label={`Order a sample of ${c.n}`}>{dot && <i style={{ background: c.hex }} />}Sample</a>
      <a className="btn o" {...live(shop)} aria-label={`Buy ${c.n}${store ? " at " + store : ""}`}>Buy</a>
      <SaveButton c={c} className="seg" />
    </div>
  );
}
