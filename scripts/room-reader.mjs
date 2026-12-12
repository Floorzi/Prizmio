import { createHash } from "node:crypto";
import fs from "node:fs";
import { serialize, deserialize } from "node:v8";
import sharp from "sharp";
import { gunzipSync } from "node:zlib";
import * as ort from "onnxruntime-node";
import { createEsam3, SIZE, wordsFromBuffer } from "../engine/esam3.mjs";
import { analyseRoom } from "../engine/walls.mjs";

// Cache raw, full precision detections, before any of the wall/obstacle rules.
export function roomReader(model = "models/esam3") {
  const prefix = model + "/efficientsam3_ev_m_";
  const files = [prefix + "image_encoder.onnx", prefix + "decoder.onnx", "models/esam3/words.bin"];
  const hash = createHash("sha256").update(fs.readFileSync(new URL("../engine/esam3.mjs", import.meta.url)));
  for (const f of files) hash.update(fs.readFileSync(f));
  const words = wordsFromBuffer(ort, fs.readFileSync(files[2]));
  const text = prefix + "text_encoder.onnx";
  const vocab = "models/clip/bpe_simple_vocab_16e6.txt.gz";
  const canEncode = fs.existsSync(text) && fs.existsSync(vocab);
  if (canEncode) hash.update(fs.readFileSync(text)).update(fs.readFileSync(vocab));
  const root = "tmp/yard/raw/" + hash.digest("hex");
  fs.mkdirSync(root, { recursive: true });
  let s3, hasEncoder = false;
  return async function read(data, info, options = {}) {
    const id = createHash("sha256").update(info.width + "x" + info.height).update(data).digest("hex");
    let loaded = false;
    const room = await analyseRoom({ async find(name, opts) {
      const key = createHash("sha256").update(JSON.stringify([name, opts])).digest("hex");
      const file = root + "/" + id + "-" + key + ".bin";
      if (!process.env.FRESH && fs.existsSync(file)) return deserialize(fs.readFileSync(file));
      if (process.env.CACHE_ONLY) throw new Error("Missing cached detection for " + name + " at " + file);
      if (!words.has(name) && !hasEncoder) {
        if (!canEncode) throw new Error("No precomputed text or local tokenizer for " + name);
        hasEncoder = true;
        loaded = false;
        s3 = null;
      }
      s3 ??= await createEsam3(ort, {
        encoder: await ort.InferenceSession.create(files[0]),
        decoder: await ort.InferenceSession.create(files[1]),
        words,
        ...(hasEncoder ? {
          textEncoder: await ort.InferenceSession.create(text),
          merges: gunzipSync(fs.readFileSync(vocab)).toString()
        } : {})
      });
      if (!loaded) {
        await s3.setImage(await sharp(data, { raw: info }).removeAlpha().resize(SIZE, SIZE, { fit: "fill" }).raw().toBuffer());
        loaded = true;
      }
      const result = await s3.find(name, opts);
      const temp = file + "." + process.pid;
      fs.writeFileSync(temp, serialize(result));
      fs.renameSync(temp, file);
      return result;
    } }, options);
    room.rgb = await sharp(data, { raw: info }).removeAlpha().resize(room.width, room.height, { fit: "fill" }).raw().toBuffer();
    return { room, inferred: loaded };
  };
}
