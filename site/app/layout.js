import { Archivo } from "next/font/google";
import "./globals.css";
import Header from "../components/Header.jsx";
import { Footer } from "../components/bits.jsx";
import Tray from "../components/Tray.jsx";
import { SITE, LIVE } from "../lib/site.js";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font", display: "swap" });

export const metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Prizmio: every paint color, compared", template: "%s | Prizmio" },
  description: "Look up any paint color from Sherwin-Williams, Benjamin Moore, Behr and Farrow & Ball. See its LRV and undertone, compare it with another color and find its closest match in other brands.",
  robots: LIVE ? undefined : { index: false, follow: false },
  icons: { icon: "/icon.jpg" },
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
