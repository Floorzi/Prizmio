import ColorSphere from "../../components/ColorSphere.jsx";
import { lite, db } from "../../lib/db.js";
import { spherePoints, nearestPaint, SPHERE_START } from "../../lib/sphere.js";

export const metadata = { title: "The Color Sphere", description: "Turn the sphere to find a paint color: left and right for hue, up and down for LRV, twist for saturation. Sherwin-Williams, Benjamin Moore, Behr and Farrow & Ball.", alternates: { canonical: "/sphere" } };

// One screen, like the home page. The server lands on the same paint the sphere starts at.
export default function Page() {
  const start = nearestPaint(spherePoints(db().all.map((c) => lite(c))), SPHERE_START.hue, SPHERE_START.lrv, SPHERE_START.sat);
  return <ColorSphere initial={start} />;
}
