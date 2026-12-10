import HeroDeck from "../components/HeroDeck.jsx";
import { lite, db } from "../lib/db.js";
import { deckPools, pickDeck, START } from "../lib/deck.js";
import { SITE, DESCRIPTION } from "../lib/site.js";

// The home page is one screen and never scrolls: the headline, the fan deck, its controls, the
// two buttons and search. The footer is hidden here (globals.css) for the same reason.
// It also tells Google the site's name and logo (WebSite and Organization), which is where the
// name over each search result and the icon beside it come from.
const ld = { "@context": "https://schema.org", "@graph": [
  { "@type": "WebSite", "@id": SITE + "/#website", name: "Prizmio", alternateName: ["Prizmio Paint Colors", "prizmio.com"], url: SITE + "/", description: DESCRIPTION, inLanguage: "en-US", publisher: { "@id": SITE + "/#org" } },
  { "@type": "Organization", "@id": SITE + "/#org", name: "Prizmio", url: SITE + "/", logo: { "@type": "ImageObject", url: SITE + "/icon.png", width: 192, height: 192 } },
] };
export default function Home() {
  const deck = pickDeck(deckPools(db().all.map((c) => lite(c))), START.lrv, START.sat);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <HeroDeck colors={deck} />
    </>
  );
}
