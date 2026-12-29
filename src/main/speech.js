// Runs in its own process, see offline.js.
const path = require('path');
const { unrepeated, asked } = require('./spoken');
const sherpa = require('sherpa-onnx-node');

const VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'];
// What Whisper is known to "hear" in breathing and fan noise, and sounds of thinking that say nothing.
const NOISE = /^[\s.]*([음흠]+|h+m+|u+[hm]+|시청해\s?주셔서 감사합니다|구독과 좋아요.*|다음 (영상|시간)에.*|감사합니다|thanks? (you )?for watching|MBC 뉴스.*|한글자막.*|자막.*제공.*)?[\s.!~…]*$/i;
const threads = Math.max(2, Math.min(8, Math.floor(require('os').availableParallelism() / 2)));
const RATE = 16000, LEAD = 0.3 * RATE, KEEP = 32 * RATE;
let tts, asr, vad, past = [], heardTo = 0, heldAt = null, talking = false, queue = Promise.resolve();
const post = (m) => process.parentPort.postMessage(m);

async function load({ dir, voice, listen, lang, pause }) {
  const f = (n) => path.join(dir, n), v = (n) => path.join(voice, n);
  const say = sherpa.OfflineTts.createAsync({ model: { supertonic: { durationPredictor: v('duration_predictor.int8.onnx'), textEncoder: v('text_encoder.int8.onnx'), vectorEstimator: v('vector_estimator.int8.onnx'), vocoder: v('vocoder.int8.onnx'), ttsJson: v('tts.json'), unicodeIndexer: v('unicode_indexer.bin'), voiceStyle: v('voice.bin') }, numThreads: Math.min(4, threads), provider: 'cpu' }, maxNumSentences: 1 });
  if (listen) {
    asr = await sherpa.OfflineRecognizer.createAsync({ featConfig: { sampleRate: RATE, featureDim: 80 }, modelConfig: { whisper: { encoder: f('turbo-encoder.int8.onnx'), decoder: f('turbo-decoder.int8.onnx'), language: lang, task: 'transcribe' }, tokens: f('turbo-tokens.txt'), numThreads: threads, provider: 'cpu' } });
    // Whisper takes 30 seconds at most. A pause of 0.9 s ends a sentence unless the user chose another: shorter ones are just breathing.
    vad = new sherpa.Vad({ sileroVad: { model: f('silero_vad.onnx'), threshold: 0.5, minSpeechDuration: 0.1, minSilenceDuration: pause || 0.9, maxSpeechDuration: 28, windowSize: 512 }, sampleRate: RATE, numThreads: 1, provider: 'cpu' }, 60);
  }
  tts = await say;
  post({ type: 'ready' });
}
let left = 0;
async function hear({ samples, after }) {
  const s = asr.createStream();
  s.setOption('max_tokens_per_second', '20'); // fast speech has more than the 6 a second it allows by itself
  s.acceptWaveform({ samples, sampleRate: RATE });
  const { text } = await asr.decodeAsync(s);
  left--;
  post({ type: 'heard', text: NOISE.test(text) ? '' : asked(unrepeated(text.trim()), samples), left, after }); // `left`: sentences still to come
}
// The detector notices speech a little late, which turns a single "허용" into "하영". Give Whisper the moment before it too.
function withLead({ start, samples }) {
  const from = Math.max(0, start - LEAD), out = new Float32Array(start - from + samples.length);
  for (const { at, pcm: p } of past) for (let i = Math.max(from, at); i < Math.min(start, at + p.length); i++) out[i - from] = p[i - at];
  out.set(samples, start - from);
  return out;
}
// Where the sound of a sentence really ends: the detector itself lags behind, by up to a second.
function loudEnd({ start, samples }) {
  const F = RATE / 50, loud = [];
  for (let i = 0; i < samples.length; i += F) loud.push(Math.hypot(...samples.subarray(i, i + F)));
  const least = Math.max(...loud) / 10;
  return start + (loud.findLastIndex((x) => x > least) + 1) * F;
}
function pcm(samples) {
  past.push({ at: heardTo, pcm: samples }); heardTo += samples.length;
  while (past[0].at < heardTo - KEEP) past.shift();
  vad.acceptWaveform(samples); const was = talking;
  if (vad.isDetected() !== talking) post({ type: 'talking', on: (talking = !talking) });
  if (talking !== was && !talking && !left && vad.isEmpty()) { heldAt = null; post({ type: 'heard', text: '', left }); } // too short to be a word
  while (!vad.isEmpty()) {
    const seg = vad.front(false), s = { samples: withLead(seg), after: heldAt == null ? undefined : (loudEnd(seg) - heldAt) / RATE }; vad.pop(); heldAt = null;
    left++; queue = queue.then(() => hear(s)).catch((e) => { left--; post({ type: 'failed', message: e.message }); post({ type: 'heard', text: '', left }); });
  }
}
async function say({ id, text, voice, lang, speed }) {
  const a = await tts.generateAsync({ text, enableExternalBuffer: false, generationConfig: new sherpa.GenerationConfig({ sid: Math.max(0, VOICES.indexOf(voice)), speed: speed || 1.05, numSteps: 8, extra: { lang } }) });
  const n = Math.round(a.sampleRate * 0.006), p = a.samples;
  for (let i = 0; i < Math.min(n, p.length); i++) { p[i] *= i / n; p[p.length - 1 - i] *= i / n; } // no click where sentences meet
  post({ type: 'audio', id, pcm: p, rate: a.sampleRate });
}
process.parentPort.on('message', ({ data: m }) => {
  if (m.type === 'pcm') { if (vad) pcm(m.pcm); return; }
  if (m.type === 'held') { heldAt = heardTo; return; } // the app has just stopped speaking, because it hears something
  (m.type === 'load' ? load(m) : say(m)).catch((e) => post({ type: 'failed', id: m.id, message: e.message }));
});
