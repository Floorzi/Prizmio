// Search plumbing shared by the pages: the room-scene images as absolute addresses, the share
// image for a color, and schema.org breadcrumbs. Nothing here changes what a visitor sees.
import { SITE } from "./site.js";
import { ROOMS, roomSrc } from "./rooms.js";
import { brandName } from "./ids.js";

const abs = (p) => SITE + p;
// A color's four room scenes, the images its page shows (components/RoomScenes.jsx), with the
// same alt text, so image search and the page agree.
export const roomImages = (c) => ROOMS.map((r) => ({ url: abs(roomSrc(c, r)), alt: `${c.n || c.name} ${c.code} by ${c.brand} paint color in a ${r.name.toLowerCase()}`, width: 1280, height: 853 }));
// The share and result-thumbnail image for anything about one color: its living room scene.
export const shareImage = (c) => roomImages(c)[0];
export const ogFor = (c, { title, description, url }) => {
  const img = shareImage(c);
  return {
    openGraph: { siteName: "Prizmio", type: "website", locale: "en_US", title, description, url, images: [{ url: img.url, width: img.width, height: img.height, alt: img.alt }] },
    twitter: { card: "summary_large_image", title, description, images: [img.url] },
  };
};
// [["Home", "/"], ["Sherwin-Williams", "/sherwin-williams"], ...] -> BreadcrumbList
export const breadcrumbs = (trail) => ({ "@type": "BreadcrumbList", itemListElement: trail.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(path) })) });
export const colorTrail = (c) => [["Home", "/"], [brandName(c.brandKey) || c.brand, `/${c.brandKey}`], [c.n || c.name, `/${c.brandKey}/${c.slug}`]];
export const ldScript = (graph) => ({ __html: JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\u003c") });
