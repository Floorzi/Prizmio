import MyPalette from "../../components/MyPalette.jsx";

// My Palette: the saved colors, full page. Personal to each visitor, so it stays out of Google;
// the palette pages for search are /palette/<color>.
export const metadata = { title: "My Palette", robots: { index: false, follow: true }, alternates: { canonical: "/palette" } };
export default function Page() { return <MyPalette />; }
