import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { colorById } from "../../../lib/db.js";
import { ROOMS } from "../../../lib/rooms.js";

// /room/agreeable-gray-sw-7029-living-room.jpg: the color painted into one room scene. The room's
// layer (walls cut out, shading kept) goes over a flat field of the paint. Real image files with
// names that say what they are, so the scenes can show up in Google Images.
const layers = new Map();
const layer = (key) => { if (!layers.has(key)) layers.set(key, readFile(join(process.cwd(), "assets/rooms", key + ".webp"))); return layers.get(key); };

export async function GET(_req, { params }) {
  const file = (await params).file, room = ROOMS.find((r) => file.endsWith(`-${r.key}.jpg`));
  const c = room && colorById(file.slice(0, -(room.key.length + 5)));
  if (!c) return new Response("Not found", { status: 404 });
  const top = await layer(room.key), { width, height } = await sharp(top).metadata();
  const jpg = await sharp({ create: { width, height, channels: 3, background: c.hex } }).composite([{ input: top }]).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  return new Response(jpg, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400, s-maxage=31536000, stale-while-revalidate=86400" } });
}
