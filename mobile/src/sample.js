// The color of one spot in a photo, as a hex value. The photo never leaves the phone.
// expo-image-manipulator crops a small patch around the tap and hands it back as a PNG; the patch
// is averaged in linear light, the same way the website's photo picker does it.
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { toLinear, linearToHex } from "../../engine/color.mjs";
import { base64ToBytes, decodePng } from "./png";

// fx, fy: where the tap landed, 0..1 across and down the photo. width, height: the photo in pixels.
export async function sampleAt(uri, fx, fy, width, height) {
  const r = Math.max(3, Math.round(Math.max(width, height) / 160));
  const side = Math.min(2 * r + 1, width, height);
  const originX = Math.max(0, Math.min(width - side, Math.round(fx * width - side / 2)));
  const originY = Math.max(0, Math.min(height - side, Math.round(fy * height - side / 2)));
  const ctx = ImageManipulator.manipulate(uri).crop({ originX, originY, width: side, height: side });
  if (side > 12) ctx.resize({ width: 12, height: 12 });
  const ref = await ctx.renderAsync();
  const res = await ref.saveAsync({ base64: true, format: SaveFormat.PNG });
  const b64 = res.base64 || (res.uri && res.uri.startsWith("data:") ? res.uri : null);
  if (!b64) throw new Error("No pixel data returned");
  const { pixels } = decodePng(base64ToBytes(b64));
  let R = 0, G = 0, B = 0;
  for (const [r8, g8, b8] of pixels) { R += toLinear(r8 / 255); G += toLinear(g8 / 255); B += toLinear(b8 / 255); }
  const n = pixels.length;
  return linearToHex([R / n, G / n, B / n]);
}
