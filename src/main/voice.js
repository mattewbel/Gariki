const fs = require('fs');
const { codex, codexLimits } = require('./agents');
const { voicePrompt, readOut } = require('./protocol');
const settings = require('./settings');
const offline = require('./offline');
const { speakable, sentences, isEcho } = require('./spoken');
const { intent } = require('./permit');

// The window owns the microphone and the WebRTC connection. This side opens the call and hands over text to speak.
// `emit(name, ...args)` sends an event to that window.
let call = null, opening = 0, spoken = 0; // seconds of paid voice in this feedback
let instead = ''; // the voice they changed to in this feedback; the setting stays as it is
const mode = () => instead || settings.all().voiceMode, use = (m) => { instead = m; };

async function open(sdp, dir, emit, listen) {
  const mine = ++opening, stale = () => { if (mine !== opening) throw new Error('closed'); }; // closed or replaced while it was opening
  await drop(); stale();
  if (mode() === 'pc') return openPc(emit, listen);
  const answer = mode() === 'api' ? await openApi(sdp, stale) : await openSubscription(sdp, dir, emit, stale);
  stale();
  if (call) { call.since = Date.now(); if (mode() === 'subscription') call.left = weekLeft(); }
  return answer;
}
const weekLeft = () => codexLimits().then((l) => l.find((x) => x.win === 'week')?.left).catch(() => undefined);
const seconds = () => spoken + (call?.since ? (Date.now() - call.since) / 1000 : 0);

// Everything stays on this PC. The window sends the microphone as 16 kHz samples and gets back text and speech.
async function openPc(emit, listen) {
  if (listen && !offline.ready()) throw new Error(offline.downloading() ? 'models-soon' : 'no-models');
  const { lang } = settings.all(), c = (call = { close: async () => offline.stop() });
  speakHere(c, emit, lang);
  await offline.start(listen, lang, (m) => {
    if (call !== c) return;
    if (m.type === 'down') { call = null; emit('voice-down', ''); } else if (m.type === 'heard') { const echo = m.after != null && isEcho(m.text, m.after, c.said) && !(['no', 'deny'].includes(intent(m.text, lang)) && !spoke(c.said, m.text)); // a short "no" that we did not say is theirs
      emit('voice-heard', echo ? '' : m.text, m.left, echo); } else if (m.type === 'talking') emit('voice-talking', m.on); else emit('error', m.message);
  }, settings.all().pause);
  c.open = true;
  return null;
}
// The voice of this PC reads for the call `c`.
function speakHere(c, emit, lang) {
  // Sentence by sentence, one text after the other; hush() drops what is still to come.
  let turn = 0, queue = Promise.resolve(); c.said = '';
  c.hush = () => { turn++; };
  c.speak = (_id, text) => {
    const mine = turn, off = () => call !== c || turn !== mine || settings.all().ai === 'chat';
    return (queue = queue.then(async () => {
      const all = sentences(speakable(text, lang)); if (!all.length && !off()) emit('unspoken'); // only a picture or a sign
      for (const s of all) {
        if (off()) return;
        const { pcm, rate } = await synth(s, lang);
        if (!pcm && !off()) emit('unspoken'); if (pcm && !off()) { c.said = `${c.said} ${s}`.slice(-600); emit('voice-audio', pcm, rate, s); }
      }
    }).catch(() => { if (!off()) emit('unspoken'); }));
  };
}

// Did we say this word? Latin words count only as a whole: "no" is not in "now".
const spoke = (said, text) => { const w = text.toLowerCase().replace(/[.!?。！？\s]+$/, ''), s = said.toLowerCase(); return /[a-z]/.test(w) ? ` ${s.replace(/[^\p{L}]+/gu, ' ')} `.includes(` ${w.replace(/[^\p{L}]+/gu, ' ')} `) : s.includes(w); };

// A sentence that came out broken (silent, or far longer than its words) is made once more, and else left to the caption.
async function synth(text, lang) {
  for (let i = 0; i < 2; i++) {
    const r = await offline.synth(text, settings.all().pcVoice, lang, settings.all().speed);
    if (!r.pcm) return r;
    const sec = r.pcm.length / r.rate, peak = r.pcm.reduce((m, x) => Math.max(m, Math.abs(x)), 0); // NaN stays NaN
    if (peak > 0.01 && sec < 3 + text.length * 0.4) return r;
  }
  return {};
}

// The call lives in a throwaway Codex thread. The voice model hands every request over; Codex would answer it in
// that empty thread, so we stop that turn and let the session the user picked answer instead.
// It hears better than this PC, but its own voice drags and slurs. So the voice of this PC reads the answers, unless they want the other one.
const here = () => { const { voiceMode, mouth } = settings.all(); return voiceMode === 'pc' || (voiceMode === 'subscription' && mouth === 'pc'); };
async function openSubscription(sdp, dir, emit, stale) {
  const { lang } = settings.all();
  fs.mkdirSync(dir, { recursive: true });
  const r = await codex.call('thread/start', { cwd: dir, sandbox: 'read-only', approvalPolicy: 'never', ephemeral: true });
  stale();
  const threadId = r.thread.id, on = {};
  const plan = (_id, text) => codex.call('thread/realtime/appendSpeech', { threadId, text: readOut(text) }), c = (call = { speak: plan });
  // When the voice of this PC breaks, the caption takes over: the other one would send the answers to OpenAI, which they did not choose.
  const own = (yes) => { if (call === c) emit('voice-own', yes); }, mute = () => { if (call === c) emit('unspoken'); };
  const loaded = !here() ? own(false) : (speakHere(c, emit, lang), offline.start(false, lang, (m) => { if (m.type === 'down') mute(); }).catch(mute).then(() => own(true)));
  c.close = async () => { if (c.hush) offline.stop(); for (const k in on) codex.off(k, on[k]); await codex.call('thread/realtime/stop', { threadId }).catch(() => {}); };
  const mine = (f) => (p) => p.threadId === threadId && f(p);
  const answer = new Promise((resolve, reject) => {
    const down = (msg) => { reject(new Error(msg)); if (call === c) { settle(c); call = null; for (const k in on) codex.off(k, on[k]); if (c.hush) offline.stop(); emit('voice-down', msg); } };
    on['turn/started'] = mine((p) => codex.call('turn/interrupt', { threadId, turnId: p.turn.id }).catch(() => {}));
    on['thread/realtime/sdp'] = mine((p) => resolve(p.sdp));
    on['thread/realtime/error'] = mine((p) => down(p.message));
    on['thread/realtime/closed'] = mine((p) => down(p.reason || 'closed'));
    on.down = (e) => down(e.message);
    for (const k in on) codex.on(k, on[k]);
    setTimeout(() => reject(new Error('The voice call did not start in time.')), 20000);
  });
  answer.catch(() => {});
  await codex.call('thread/realtime/start', { threadId, version: 'v3', outputModality: 'audio', clientManagedHandoffs: true, delegationAckFiller: false, includeStartupContext: false, prompt: voicePrompt(lang, settings.all().talk === 'turn'), transport: { type: 'webrtc', sdp } });
  await loaded;
  return answer;
}

async function openApi(sdp, stale) {
  const key = settings.apiKey();
  if (!key) throw new Error('no-key');
  const res = await fetch('https://api.openai.com/v1/live/sessions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ session: { model: 'gpt-live-1.2', instructions: voicePrompt(settings.all().lang, settings.all().talk === 'turn'), audio: { output: { voice: settings.all().voice } }, delegation: { type: 'client' } }, transport: { type: 'webrtc', sdp } }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error?.message || `OpenAI answered ${res.status}.`);
  stale();
  call = { close: async () => {} };
  return body.transport.sdp;
}

// The plan's budget is shared and only shown in whole percent, so one short call shows nothing; many together do.
async function settle(c) {
  if (!c.since) return;
  const sec = (Date.now() - c.since) / 1000;
  spoken += sec; c.since = 0;
  if (!c.left) return;
  const before = await c.left, after = await weekLeft(), { spent } = settings.all(); // read last: calls can end close together
  settings.set({ spent: { sec: spent.sec + sec, percent: spent.percent + (before != null && after != null ? Math.max(0, before - after) : 0) } });
}
const close = () => { opening++; return drop(); };
const drop = async () => { const c = call; call = null; if (c) await Promise.all([c.close(), settle(c)]); };

// The voices of the chosen mode: { list: [{ id, name, about, sample }], selected }.
async function voices() {
  const { voiceMode: mode, voice, pcVoice, lang } = settings.all();
  if (mode === 'api') return { selected: voice, list: settings.API_VOICES.map((id) => ({ id })) };
  if (here()) return { selected: pcVoice, list: ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'].map((id) => ({ id, sample: true })) };
  const r = await codex.call('account/voiceSettings/read', { spokenLanguage: lang });
  return { selected: r.selected, list: r.voices.map((v) => ({ id: v.voice, name: v.name, about: v.description || '', accent: v.accent || '', sample: v.previewUrl })) };
}
// A plan call always speaks with the voice of the ChatGPT account; the call itself has no setting for it.
async function pickVoice(id) {
  const mode = settings.all().voiceMode;
  if (mode === 'api') return settings.set({ voice: id });
  if (here()) return settings.set({ pcVoice: id });
  await codex.call('account/voiceSettings/write', { voice: id });
}
// A voice of the ChatGPT account. Those of this PC are recordings in ui/assets/voices.
async function sample(id) {
  const url = new URL((await voices()).list.find((v) => v.id === id).sample);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.oaistatic.com')) throw new Error('Unexpected address.');
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${res.status}`);
  return `data:audio/mp4;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
}
// Returns false when the window has to take the text: API calls send it on the data channel, and a call that is
// still being opened gets it later.
const speak = (id, text) => { if (!call?.speak || !call.open) return false; call.speak(id, text).catch(() => {}); return true; };
const ready = () => { if (call) call.open = true; }, hush = () => call?.hush?.();
const reset = () => { spoken = 0; instead = ''; };
module.exports = { open, ready, close, speak, hush, seconds, reset, mode, use, voices, pickVoice, sample };
