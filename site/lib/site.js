export const SITE = process.env.PRIZMIO_URL || "https://www.prizmio.com";
// Open to Google since 2026-12-08 (owner). Set PRIZMIO_LIVE=0 to close it again.
export const LIVE = process.env.PRIZMIO_LIVE !== "0";
