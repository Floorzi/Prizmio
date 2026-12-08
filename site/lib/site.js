export const SITE = process.env.PRIZMIO_URL || "https://prizmio.com";
// The site stays out of search until launch: set PRIZMIO_LIVE=1 to open it to Google.
export const LIVE = process.env.PRIZMIO_LIVE === "1";
