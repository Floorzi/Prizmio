// The room scenes on every Color Profile, in the order they swipe (assets/rooms, SOURCES.md there).
export const ROOMS = [
  { key: "living-room", name: "Living Room" },
  { key: "bedroom", name: "Bedroom" },
  { key: "bathroom", name: "Bathroom" },
  { key: "kitchen", name: "Kitchen" },
];
// Raise V whenever a scene file in assets/rooms changes, so browsers and the CDN fetch the new one.
const V = 2;
export const roomSrc = (c, r) => `/room/${c.id}-${r.key}.jpg?v=${V}`;
