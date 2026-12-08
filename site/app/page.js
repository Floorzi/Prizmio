import HeroDeck from "../components/HeroDeck.jsx";
import { lite, db } from "../lib/db.js";
import { deckPools, pickDeck, START } from "../lib/deck.js";

// The home page is one screen and never scrolls: the headline, the fan deck, its controls, the
// two buttons and search. The footer is hidden here (globals.css) for the same reason.
export default function Home() {
  const deck = pickDeck(deckPools(db().all.map((c) => lite(c))), START.lrv, START.sat);
  return <HeroDeck colors={deck} />;
}
