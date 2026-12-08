// Work out EfficientSAM3 text answers once for every name used, into models/esam3/words.bin
//   node scripts/esam3-words.mjs "$(cat scripts/esam3-words.txt)"   (needs the esam3 text encoder and models/clip)
import fs from "node:fs"; import zlib from "node:zlib"; import * as ort from "onnxruntime-node";
import { createEsam3, wordsToBuffer, wordsFromBuffer } from "../engine/esam3.mjs";
const NAMES = process.argv[2].split(","), F = "models/esam3/words.bin";
const known = fs.existsSync(F) ? wordsFromBuffer(ort, fs.readFileSync(F)) : new Map();
const s3 = await createEsam3(ort, { encoder: null, decoder: null, words: known, textEncoder: await ort.InferenceSession.create("models/esam3/efficientsam3_ev_m_text_encoder.onnx"), merges: zlib.gunzipSync(fs.readFileSync("models/clip/bpe_simple_vocab_16e6.txt.gz")).toString() });
for (const n of NAMES) await s3.word(n);
fs.writeFileSync(F, wordsToBuffer(s3.words)); console.log("saved", s3.words.size, "names,", fs.statSync(F).size, "bytes");
process.stdout.write("", () => process.kill(process.pid, "SIGKILL"));
