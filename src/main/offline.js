const { app, utilityProcess } = require('electron');
const { createHash } = require('crypto');
const { once } = require('events');
const fs = require('fs');
const path = require('path');

// Free voice that runs on this PC: Whisper large-v3-turbo listens, Supertonic 3 speaks, Silero finds the pauses.
// The voice comes with the app, see build/voice.js. The files for listening are fetched once from their public pages, pinned to one revision and checked before use.
const W = 'https://huggingface.co/csukuangfj/sherpa-onnx-whisper-turbo/resolve/2ca6ff69fc878651b770880507669577ac41c2ff/';
const FILES = [
  ['silero_vad.onnx', 643854, '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6', 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/'],
  ['turbo-tokens.txt', 816730, 'b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126', W],
  ['turbo-decoder.int8.onnx', 361080764, '20accd02388482eb3a46bd615631adfdc85e1eb2c7db9ea3f02a40ffe6b81547', W],
  ['turbo-encoder.int8.onnx', 674716297, 'b02dcdf54f348741e93fe732b67d933c8dcb6735655f710640143081db38878b', W],
];
const TOTAL = FILES.reduce((s, f) => s + f[1], 0);
const VOICE = app.isPackaged ? path.join(process.resourcesPath, 'voice') : path.join(__dirname, '../../build/voice');
const dir = () => path.join(app.getPath('userData'), 'voice-models');
const has = ([name, size]) => fs.statSync(path.join(dir(), name), { throwIfNoEntry: false })?.size === size;
const ready = () => FILES.every(has);

let job;
// Resolves when every file is there. Finished files are kept, so a broken download goes on with the next one.
function download(onProgress) {
  if (job) return job.done;
  const stop = new AbortController();
  job = { stop, done: fetchAll(stop.signal, onProgress).finally(() => { job = null; }) };
  return job.done;
}
async function fetchAll(signal, onProgress) {
  await fs.promises.mkdir(dir(), { recursive: true });
  let got = FILES.filter(has).reduce((s, f) => s + f[1], 0), told = 0;
  for (const f of FILES.filter((x) => !has(x))) {
    const [name, , sha, base] = f, file = path.join(dir(), name), part = `${file}.part`;
    const res = await fetch(base + name, { signal });
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    const out = fs.createWriteStream(part), hash = createHash('sha256');
    try {
      out.on('error', () => {}); // reported by the write below
      for await (const chunk of res.body) {
        hash.update(chunk); got += chunk.length;
        if (out.destroyed) throw out.errored || new Error(`${name}: closed`);
        if (!out.write(chunk)) await once(out, 'drain', { signal });
        if (out.errored) throw out.errored;
        if (Date.now() - told > 250) { told = Date.now(); onProgress(Math.floor((got / TOTAL) * 100)); }
      }
      await new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve())));
      if (hash.digest('hex') !== sha) throw new Error(`${name}: checksum`);
      await fs.promises.rename(part, file);
    } catch (e) { out.destroy(); if (!out.closed) await once(out, 'close').catch(() => {}); fs.rmSync(part, { force: true }); throw e; }
  }
}
const cancel = () => job?.stop.abort();
async function remove() { stop(); cancel(); await job?.done.catch(() => {}); await fs.promises.rm(dir(), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }

// The models run in a process of their own: a crash there cannot take the app down, and closing it frees about 2 GB.
let proc, waiting = new Map(), n = 0;
function start(listen, lang, onEvent, pause) {
  stop();
  const p = (proc = utilityProcess.fork(path.join(__dirname, 'speech.js'), [], { serviceName: 'Gariki voice' }));
  const mine = (waiting = new Map()); // the one before this may still be ending
  return new Promise((resolve, reject) => {
    p.on('message', (m) => {
      if (m.type === 'ready') resolve();
      else if (m.type === 'audio' || m.type === 'failed') { mine.get(m.id)?.(m); mine.delete(m.id); if (m.type === 'failed' && !m.id) { reject(new Error(m.message)); if (proc === p) onEvent?.(m); } }
      else if (proc === p) onEvent?.(m);
    });
    p.on('exit', () => { reject(new Error('The voice models stopped.')); for (const f of mine.values()) f({}); mine.clear(); if (proc === p) { proc = null; onEvent?.({ type: 'down' }); } });
    p.postMessage({ type: 'load', dir: dir(), voice: VOICE, listen, lang, pause });
  });
}
const hear = (pcm) => proc?.postMessage({ type: 'pcm', pcm }), held = () => proc?.postMessage({ type: 'held' });
// -> { pcm, rate }, or {} when the voice is gone.
const synth = (text, voice, lang, speed) => new Promise((resolve) => { if (!proc) return resolve({}); const id = ++n; waiting.set(id, resolve); proc.postMessage({ type: 'say', id, text, voice, lang, speed }); });
function stop() { const p = proc; proc = null; p?.kill(); }
const downloading = () => !!job;

module.exports = { ready, download, downloading, cancel, remove, start, stop, hear, held, synth, TOTAL };
