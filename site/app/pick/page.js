import PhotoPicker from "../../components/PhotoPicker.jsx";

export const metadata = { title: "Find a paint color from a photo", description: "Tap any spot in a photo and get the closest paint colors from Sherwin-Williams, Benjamin Moore, Behr and Farrow & Ball. The photo stays on your device.", alternates: { canonical: "/pick" } };

export default function Page() {
  return (
    <>
      <div className="wrap phead">
        <h1 className="title" style={{ fontSize: "clamp(44px, 8vw, 132px)" }}>A paint color from a photo</h1>
        <p className="lead">Tap any spot in a photo and get the paint colors closest to it, from all four brands.</p>
      </div>
      <section className="sec" style={{ paddingTop: 0 }}><div className="wrap"><PhotoPicker /></div></section>
    </>
  );
}
