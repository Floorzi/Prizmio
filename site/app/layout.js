import { Archivo } from "next/font/google";
import "./globals.css";
import Header from "../components/Header.jsx";
import { Footer } from "../components/bits.jsx";
import Tray from "../components/Tray.jsx";
import { SITE, LIVE, TAGLINE, DESCRIPTION } from "../lib/site.js";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font", display: "swap" });

export const metadata = {
  metadataBase: new URL(SITE),
  title: { default: `Prizmio | ${TAGLINE}`, template: "%s | Prizmio" },
  description: DESCRIPTION,
  applicationName: "Prizmio",
  // Open to every search engine. Large image previews and full snippets: Google Images, Discover and
  // Bing show the room scenes big, and search results may quote as much of a page as they like.
  robots: LIVE ? { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } } : { index: false, follow: false },
  // icons: app/favicon.ico (16, 32, 48), app/icon.png (192) and app/apple-icon.png (180)
  openGraph: { siteName: "Prizmio", type: "website", locale: "en_US" },
};
export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>
        <Header />
        <main>{children}</main>
        <Footer />
        <Tray />
      </body>
    </html>
  );
}
