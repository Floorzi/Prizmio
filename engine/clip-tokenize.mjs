// CLIP text tokenizer (byte-pair encoding), as used by SAM 3's language encoder.
// Port of OpenAI CLIP's MIT-licensed simple_tokenizer.py (see models/clip/LICENSE).
// Give it the merges file's text (bpe_simple_vocab_16e6.txt, unzipped); it has no other dependencies,
// so it runs in Node, a browser or the app.
export function createClipTokenizer(mergesText) {
  const byteEncoder = new Map(), values = [];
  for (let v = 33; v <= 126; v++) values.push(v);
  for (let v = 161; v <= 172; v++) values.push(v);
  for (let v = 174; v <= 255; v++) values.push(v);
  const chars = values.slice(); let extra = 0;
  for (let v = 0; v < 256; v++) if (!values.includes(v)) { values.push(v); chars.push(256 + extra++); }
  values.forEach((v, i) => byteEncoder.set(v, String.fromCharCode(chars[i])));
  const merges = mergesText.split("\n").slice(1, 49152 - 256 - 2 + 1).map((l) => l.split(" "));
  const vocab = [...byteEncoder.values()];
  vocab.push(...vocab.map((v) => v + "</w>"));
  for (const m of merges) vocab.push(m.join(""));
  vocab.push("<|startoftext|>", "<|endoftext|>");
  const encoder = new Map(vocab.map((v, i) => [v, i])), ranks = new Map(merges.map((m, i) => [m[0] + " " + m[1], i]));
  const cache = new Map(), utf8 = new TextEncoder();
  const pattern = /<\|startoftext\|>|<\|endoftext\|>|'s|'t|'re|'ve|'m|'ll|'d|[\p{L}]+|[\p{N}]|[^\s\p{L}\p{N}]+/giu;
  const bpe = (token) => {
    if (cache.has(token)) return cache.get(token);
    let word = [...token.slice(0, -1), token.slice(-1) + "</w>"];
    for (;;) {
      if (word.length < 2) break;
      let best = null, br = Infinity;
      for (let i = 0; i < word.length - 1; i++) { const r = ranks.get(word[i] + " " + word[i + 1]); if (r !== undefined && r < br) { br = r; best = [word[i], word[i + 1]]; } }
      if (!best) break;
      const out = [];
      for (let i = 0; i < word.length; ) {
        if (i < word.length - 1 && word[i] === best[0] && word[i + 1] === best[1]) { out.push(best[0] + best[1]); i += 2; }
        else out.push(word[i++]);
      }
      word = out;
    }
    cache.set(token, word); return word;
  };
  const encode = (text) => {
    const t = text.replace(/\s+/g, " ").trim().toLowerCase(), ids = [];
    for (const m of t.matchAll(pattern)) {
      const piece = [...utf8.encode(m[0])].map((b) => byteEncoder.get(b)).join("");
      for (const p of bpe(piece)) ids.push(encoder.get(p));
    }
    return ids;
  };
  return {
    encode,
    // [contextLength] token ids: start, the text, end, then zeros
    tokenize(text, contextLength = 32) {
      const ids = [encoder.get("<|startoftext|>"), ...encode(text), encoder.get("<|endoftext|>")];
      if (ids.length > contextLength) throw new Error("text prompt too long");
      const out = new BigInt64Array(contextLength); ids.forEach((v, i) => (out[i] = BigInt(v)));
      return out;
    },
  };
}
