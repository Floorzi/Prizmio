export const SITE = process.env.PRIZMIO_URL || "https://www.prizmio.com";
// Open to Google since 2026-12-08 (owner). Set PRIZMIO_LIVE=0 to close it again.
export const LIVE = process.env.PRIZMIO_LIVE !== "0";

// What Google shows for the home page: the title "Prizmio | Find Your Perfect Paint Color" and
// the description under it (owner wording, 2026-12-09).
export const TAGLINE = "Find Your Perfect Paint Color";
export const DESCRIPTION = "The perfect shade exists. Explore thousands of paint colors with Prizmio's powerful color comparison and visualization tools to find your perfect match.";
