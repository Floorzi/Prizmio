# Prizmio colour accuracy audit, December 8, 2026

Scope: the 7,045 colours the site lists (Sherwin-Williams 1,726, Benjamin Moore 3,866, Behr 1,304, Farrow & Ball 149).
Re-run the offline part with `node scripts/paint/audit-accuracy.mjs`.

## Scorecard

| Area | Result | How it was checked |
|---|---|---|
| Stored hex vs the brand | 100% exact: SW 1,726/1,726, Behr 1,304/1,304, BM 120/120 sampled | Re-downloaded each brand's own feed or colour page today |
| Stored LRV vs the brand | 100%: SW all within 0.05, BM 120/120 sampled. Behr publishes lightness, not LRV; ours is the standard conversion and matches on all 1,304 | Same downloads |
| Farrow & Ball | 0% brand-verified. All 149 come from third-party sites and are marked approximate; 59 are colours where those sites disagree | Source fields in the data |
| Colour-difference maths (CIEDE2000) | 23/23 published reference pairs, worst error 0.00004 | Sharma, Wu, Dalal 2005 test set |
| sRGB to Lab conversion | Exact on 6 reference colours | Known values |
| "Closest match" is truly the closest we list | 1,200/1,200 | Brute force over every listed colour, 400 random colours |
| Flat swatches on screen (chips, Buy panel, bottom bar, drawer, comparisons) | 40/40 pages render the exact hex | Computed colour in the browser |
| Large painted backgrounds (homepage, colour page top, compare panels, match and palette tops) | Not exact. A lighting effect lightens the upper left by a typical dE 3 and darkens the lower right by dE 11. Evergreen Fog (LRV 30.4) shows as LRV 37 in one corner and 18.7 in the other | CSS overlay measured across all colours |
| Fan chips on the homepage | Exact colour with a faint diagonal sheen | CSS |
| Undertone label (Warm / Cool / None) | Weak. Agrees with the usual designer description on 31 of 44 well-known colours. 74% of all whites, grays and blacks are labelled Warm. Stonington Gray and Gray Owl, widely called cool, show as Warm | Compared with commonly cited descriptions (reviewer's own list, not a published source) |
| Colour family | SW: brand's family shown on 74%, replaced by our measured family on 26% (451). BM: 85% / 15% (592). Behr publishes no family, so all 1,304 are ours | Data fields |

## Limits that are not ours to fix

- A hex value is the brand's screen stand-in for a real paint. For Benjamin Moore the screen colour and the measured LRV disagree by more than 2 points on 22% of colours and by more than 5 on 19 (bright yellows). Sherwin-Williams and Behr agree within 1 point on 99%+.
- The closest colour in another brand is typically dE 1.8 away; only 20% of colours have a cross-brand match under dE 1.
- Every screen shows colour differently. No website can be more accurate than the visitor's display.

## Compared with other online tools

matchthatpaint.com, 24 popular colours (12 SW, 12 BM):

- Hex: theirs equals the brand's on 24/24. Same as ours.
- LRV: theirs equals the brand's on 24/24 (they show two decimals, we show one).
- Cross-brand matches: they use the same formula (CIEDE2000). Their pick was the true nearest on 36/36. Ours was the true nearest on 23/36 and within dE 0.5 of it on 32/36. Every miss is a colour Samplize does not sell, mostly Behr, where we list 1,304 of 5,443. Worst case: Evergreen Fog to Behr, we show Battleship Gray (dE 3.0), the true nearest is Shady Willow (dE 0.6).
- Undertone: theirs is more specific and closer to designer usage ("cool green-gray" for Gray Owl; we say Warm).

Could not be read by script (blocked): encycolorpedia.com, samplize.com, paintdb.com, colorxs.com. An earlier spot check (December 3) found paintdb.com matched brand hex on 28 of 28 colours and rounds LRV to whole numbers.

## Where Prizmio stands

- Raw colour data: as accurate as a site can be for three brands. Equal to the best tool sampled.
- Maths: correct.
- Behind: undertone wording, cross-brand matches limited to sold colours, Farrow & Ball unverified.
- Self-inflicted: the lighting effect on large backgrounds.

## Fixes applied the same day

- Large painted backgrounds are flat: the highlight and shadow are gone, so they show the exact published color. The sheen no longer crosses the color on the homepage fan or the color page chip.
- Farrow & Ball: all 149 listed colors now use the color Samplize publishes for its sample (owner's decision). Samplize gives no LRV, so LRV is calculated from that color. The weekly Samplize sync refreshes them. Still marked approximate, since the brand itself publishes nothing.
- Undertone: neutrals are judged against other neutrals instead of against pure gray; clear colors by hue. Agreement with the usual designer description went from 31 to 38 of 45, and to 16 of 17 against the other tool's wording. No listed color in either set is now labelled the opposite way. Changed on 1,171 colors across the full data.

Not changed:
- Cross-brand matches still come only from colors Samplize sells (the catalogue rule).
- Color family overrides (26% of Sherwin-Williams, 15% of Benjamin Moore) are the existing owner-approved rule; reviewed, left as is.
