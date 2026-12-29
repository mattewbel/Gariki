// Fetches the voice that comes with the app into build/voice, once, and checks it: npm run voice. "npm start" and "npm run dist" do it by themselves.
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');

const FROM = 'https://huggingface.co/csukuangfj2/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/resolve/cca5a0e6c96e1d2c720986bf7e75fcc81dee3ae4/';
const FILES = {
  'duration_predictor.int8.onnx': 'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db',
  'text_encoder.int8.onnx': 'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff',
  'tts.json': '42078d3aef1cd43ab43021f3c54f47d2d75ceb4e75f627f118890128b06a0d09',
  'unicode_indexer.bin': '8402ca48e5189a8950138580b0fff64db6f072f24ac07cd54ba8b2fbb9883b30',
  'vector_estimator.int8.onnx': '20cd86fa5c6effedfda0e7cffe5b0569ca401c440a0c3a1d72bf39286c0db3fd',
  'vocoder.int8.onnx': 'e923d60f53f95eb1ce235f1dc33ec56d9c057823c96fa6f8acf98f32b0da6152',
  'voice.bin': '67d5209b0ee8ce6c74105ffbe12fe6a7628aea3b4ba2fcb308a4a67938a93ce8',
};
const right = (data, name) => createHash('sha256').update(data).digest('hex') === FILES[name];

(async () => {
  const dir = path.join(__dirname, 'voice');
  fs.mkdirSync(dir, { recursive: true });
  for (const name of Object.keys(FILES)) {
    const file = path.join(dir, name);
    if (fs.existsSync(file) && right(fs.readFileSync(file), name)) continue;
    console.log(`Getting ${name}`);
    const res = await fetch(FROM + name);
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    const data = Buffer.from(await res.arrayBuffer());
    if (!right(data, name)) throw new Error(`${name}: wrong checksum`);
    fs.writeFileSync(file, data);
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
