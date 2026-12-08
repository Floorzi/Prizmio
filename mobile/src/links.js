// Where the buttons go. One origin for the website; sample links mirror SAMPLE in scripts/paint/page-data.mjs.
import { Linking } from "react-native";

export const SITE = "https://prizmio.com";

const SAMPLE = {
  "sherwin-williams": (c) => `https://samplize.com/products/${c.slug}-${c.code.replace(/^SW /, "")}-12x12`,
  "benjamin-moore": (c) => `https://samplize.com/products/${c.slug}-${c.code.toLowerCase()}-12x12`,
  behr: (c) => `https://samplize.com/search?q=${encodeURIComponent(c.n + " Behr")}`,
  "farrow-ball": (c) => `https://samplize.com/search?q=${encodeURIComponent(c.n + " Farrow & Ball")}`,
};
export const sampleUrl = (c) => SAMPLE[c.brandKey](c);
// "Shop" opens the color's page on the website for now.
export const shopUrl = (c) => `${SITE}/${c.brandKey}/${c.slug}`;
export const open = (url) => Linking.openURL(url).catch(() => {});
