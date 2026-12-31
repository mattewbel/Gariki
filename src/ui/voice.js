// The microphone side of the call. Works with both the ChatGPT-plan call (opened by Codex) and the OpenAI API call:
// they speak the same WebRTC, with slightly different event names. In "pc" mode there is no call: the main process
// gets the microphone samples and sends back what it heard and what to play.
// The microphone chosen in Settings. If it is not plugged in, Windows' default one takes its place.
const openMic = () => navigator.mediaDevices.getUserMedia({ audio: { deviceId: S.mic || undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
// Shows that the microphone really hears something. Returns how to stop.
function meter(ac, mic, onLevel) {
  const an = ac.createAnalyser(), d = new Float32Array(an.fftSize = 512);
  ac.createMediaStreamSource(mic).connect(an);
  const tick = setInterval(() => { an.getFloatTimeDomainData(d); onLevel(Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length) * 9); }, 90);
  return () => { clearInterval(tick); onLevel(0); ac.close(); };
}
const drawBars = (bars, v) => [...bars].forEach((b, i) => { b.style.scale = `1 ${Math.max(0.2, Math.min(1, v * [0.7, 1.1, 0.95, 0.6][i]))}`; });

const BUFFER = 400; // ms of sound kept in hand: without it a busy PC or line leaves holes, which the browser fills by stretching the voice
const STUCK = 5000; // ms after the last words heard
const enough = (text) => Math.min(12, text.length / 2); // so many letters spoken: it is reading it
// Has the voice begun with the answer? `said`: what it said since the answer came, from the middle of its own words. Only the start of a later sentence counts. -> how many letters of the answer came so far.
// shortcut: compares two letters, so an answer that begins with a number, or with a name in other letters, counts with any next sentence; compare sounds if its own words still slip through.
const letters = (t) => t.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
const begins = (said, text) => { const two = letters(text).slice(0, 2), next = said.split(/[.!?…。！？]+/).slice(1).map(letters).filter((s) => s.length >= two.length); const i = next.findIndex((s) => s.startsWith(two) || /\d/.test(two) || (/[a-z]/.test(two) && !/^[a-z]/.test(s))); return i < 0 ? 0 : next.slice(i).join('').length; };
// Are these mostly words that we said ourselves?
const repeats = (text, told, yet) => { const t = letters(text), s = letters(told), pairs = [...t].slice(1).map((c, i) => t[i] + c); return t.length < 4 ? !!yet && s.includes(t) : pairs.filter((p) => s.includes(p)).length / pairs.length > 0.6; };
// Both services send a piece of sound that got lost on the way once more, but only when they are asked to in the offer, which a browser does for pictures only. Without it every lost piece is a click in the voice.
const resend = (sdp) => sdp.replace(/a=rtpmap:(\d+) opus\/48000\/2\r\n/, '$&a=rtcp-fb:$1 nack\r\n');
class Voice {
  constructor({ onState, onHeard, onPoint, onSaid, onAsk, onLevel, onEcho, onWeak, onMute, onRead, waits }) {
    this.handed = 0; // how often words of theirs went on to the AI
    Object.assign(this, { onState, onHeard, onPoint, onSaid, onAsk: (...a) => { this.handed++; this.loud = 0; onAsk(...a); }, onLevel, onEcho, onWeak, onMute, onRead, waits, heard: '', line: '', text: '', since: 0, playing: 0, echoes: 0 });
    pt.on('speak', (...a) => this.speak(...a));
    pt.on('voice-down', (m) => { if (this.on && !this.asks) this.#down(m); }); // while it is being opened, open() tells why it failed
    pt.on('voice-talking', (on) => {
      if (!this.live) return;
      this.pending = on ? Infinity : Date.now(); clearTimeout(this.sure);
      if (!on) return;
      this.touch();
      this.onPoint(); // which card is open and where the mouse is counts from the first sound, whatever it turns out to be
      const more = () => this.onHeard(`${this.heard} …`.trim());
      if (!this.playing) return more();
      // Something is heard while we speak. Stop at once, then find out what it was: it goes on, so it is the user, or it was our own voice.
      if (!this.held) { this.#hold(); pt.call('voice:held'); } // once silent, nothing more can be an echo
      this.sure = setTimeout(more, (S.pause + 1.3) * 1000);
    });
    pt.on('voice-heard', (t, left, echo) => {
      if (this.pending !== Infinity) this.pending = left && Date.now();
      if (!this.live) return;
      if (echo && ++this.echoes === 2) this.onEcho();
      if (t) { this.touch(); this.heard = `${this.heard} ${t}`.trim(); this.onHeard(this.heard); }
      // Short words may be an answer, and what they are saying right now may take it back: "Start now. No, wait".
      if (this.pending && this.heard && this.heard.length <= 60) return;
      const all = this.heard; this.heard = '';
      if (all) return this.onAsk(null, all);
      if (this.pending !== Infinity) this.#release();
      if (!this.pending) this.onSaid(null); // it was nothing
    });
    pt.on('voice-own', (own) => { this.own = own; if (own) this.#sound(0); }); // on a plan call: the voice of this PC reads, the line only listens
    pt.on('voice-audio', (pcm, rate, text) => { if (this.on) { this.told = `${this.told} ${text}`.slice(-600); this.play(pcm, rate); } }); // as it is spoken: numbers are words here
  }

  // `listen`: with the microphone. Without it the call only speaks, for users who type.
  async open(mode, listen) {
    this.mode = mode; this.own = false; this.told = '';
    const pc = (this.pc = mode === 'pc' ? { close() {} } : new RTCPeerConnection());
    this.onState('connecting');
    try { if (listen) await this.#takeMic(pc); } catch (e) { if (this.pc !== pc) return; this.close(); throw e; }
    if (this.pc !== pc) return;
    if (mode === 'pc') return this.#openPc(pc);
    this.sender = pc.addTrack(this.mic?.getAudioTracks()[0] || this.#silence());
    this.#sound(0);
    pc.ontrack = (e) => { e.receiver.jitterBufferTarget = BUFFER; $('#speaker').srcObject = e.streams[0]; this.#holes(pc, e.receiver); };
    pc.onconnectionstatechange = () => { if (this.pc === pc && ['failed', 'disconnected'].includes(pc.connectionState)) this.#down(''); };
    this.dc = pc.createDataChannel('oai-events');
    this.dc.onmessage = (e) => { try { this.#event(JSON.parse(e.data)); } catch { /* not for us */ } };
    this.dc.onclose = () => { if (this.pc === pc && this.live) this.#down(''); }; // the sound may go on, but nobody would tell us what was said
    try {
      await pc.setLocalDescription({ type: 'offer', sdp: resend((await pc.createOffer()).sdp) });
      await new Promise((r) => { if (pc.iceGatheringState === 'complete') return r(); pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && r(); setTimeout(r, 2000); });
      if (this.pc !== pc) return;
      const sdp = await this.#ask(pc.localDescription.sdp);
      if (this.pc !== pc) return; // closed while connecting
      await pc.setRemoteDescription({ type: 'answer', sdp });
      // Text handed over before the line is really open is never spoken.
      await new Promise((r) => { if (this.dc?.readyState === 'open') return r(); this.dc.onopen = r; setTimeout(r, 6000); });
      if (this.pc !== pc) return;
      if (this.dc.readyState !== 'open') throw new Error('The voice line did not open.');
      await pt.call('voice:ready');
    } catch (e) { if (this.pc !== pc) return; this.close(); throw e; }
    if (this.pc !== pc) return;
    this.live = true; this.touch();
    this.onState('listening');
    this.#flush();
  }

  async #ask(...a) { const me = (this.asks = {}); try { return await pt.call('voice:open', ...a); } finally { if (this.asks === me) this.asks = null; } }
  // The call ended by itself. What it had heard so far still counts, but it may stop in the middle of a sentence.
  #down(why) {
    const text = Date.now() < this.taken ? '' : this.heard.trim(), rest = this.own ? (this.playing ? this.text : '') : this.due || (this.saying && this.since < 0.8 * this.text.length ? this.text : ''); // an answer that was not read to its end
    this.close(); this.onState('down', why, rest);
    if (text) this.onAsk(null, text, true);
  }

  // Holes in the sound all the same: first more of it is kept in hand. If that is not enough the user learns why, once.
  #holes(pc, receiver) {
    let was = 0, bad = 0;
    clearInterval(this.checks);
    this.checks = setInterval(async () => {
      const s = [...(await pc.getStats().catch(() => new Map())).values()].find((x) => x.type === 'inbound-rtp' && x.kind === 'audio');
      if (!s || this.pc !== pc || this.own) return;
      const now = (s.concealedSamples || 0) - (s.silentConcealedSamples || 0), sec = (now - was) / 48000; was = now;
      if (sec < 0.25) return;
      if (++bad === 1) receiver.jitterBufferTarget = 3 * BUFFER;
      if (bad === 3 && !this.weak) { this.weak = true; this.onWeak(); }
    }, 5000);
  }

  // The microphone comes and goes while the call stays, so that the AI can still speak.
  async listen(on) {
    if (on === !!this.mic) return;
    if (this.mode === 'pc') { this.close(); return this.open('pc', on); }
    if (on) { const pc = this.pc; await this.#takeMic(pc); if (this.pc === pc && this.mic) await this.sender.replaceTrack(this.mic.getAudioTracks()[0]); } else { this.#dropMic(); await this.sender.replaceTrack(this.#silence()); }
    this.touch();
  }
  async #takeMic(pc) {
    const n = (this.mics = (this.mics || 0) + 1); let mic;
    try { mic = await openMic(); } catch { throw new Error('no-mic'); }
    if (this.pc !== pc || this.mics !== n) return mic.getTracks().forEach((t) => t.stop()); // switched off while Windows was opening it
    this.mic = mic;
    this.ac = new AudioContext(this.mode === 'pc' ? { sampleRate: 16000 } : {});
    this.stopMeter = meter(this.ac, mic, (v) => { if (v > 0.35) this.loud = Date.now(); this.onLevel(v); });
  }
  #dropMic() { this.mics = (this.mics || 0) + 1; this.stopMeter?.(); this.mic?.getTracks().forEach((t) => t.stop()); this.stopMeter = this.ac = this.mic = null; }
  // Real silence, not an empty track: the voice model only moves on, and speaks, while sound keeps arriving.
  #silence() {
    if (this.still) return this.still;
    const ac = (this.quietAc ??= new AudioContext()), out = ac.createMediaStreamDestination(), s = new ConstantSourceNode(ac, { offset: 0 });
    s.connect(out); s.start();
    return (this.still = out.stream.getAudioTracks()[0]);
  }

  async #openPc(pc) {
    const { ac, mic } = this;
    try {
      if (mic) await ac.audioWorklet.addModule('mic.js');
      if (this.pc !== pc) return;
      await this.#ask(null, !!mic);
      if (this.pc !== pc) return; // switched off while the models were loading
    } catch (e) { if (this.pc !== pc) return; this.close(); throw e; }
    if (mic) {
      const node = new AudioWorkletNode(ac, 'mic');
      // The user can cut in while we speak. Where the speakers are too loud for the echo cancellation we would keep interrupting ourselves: then the microphone rests meanwhile.
      node.port.onmessage = (e) => { if (this.pc === pc && !(this.playing && !this.held && this.echoes > 1)) pt.call('voice:pcm', e.data); };
      ac.createMediaStreamSource(mic).connect(node);
    }
    this.live = true; this.touch();
    this.onState('listening');
    this.#flush();
  }

  // One after the other. hush() stops them when the user goes on.
  play(pcm, rate) {
    if ($('#speaker').muted) return;
    const ac = (this.out ??= new AudioContext()), b = ac.createBuffer(1, pcm.length, rate), s = ac.createBufferSource();
    if (!this.bus) { this.bus = ac.createGain(); this.bus.connect(ac.destination); }
    b.copyToChannel(pcm, 0); s.buffer = b; s.connect(this.bus);
    this.playing++; (this.srcs ??= new Set()).add(s);
    s.onended = () => { this.srcs.delete(s); this.quietAt = Date.now(); setTimeout(() => { this.playing--; if (this.on) this.touch(); }, 250); };
    const at = Math.max(ac.currentTime, this.until || 0); this.until = at + b.duration; s.start(at);
    if (this.pending === Infinity) this.#hold(); // the user was speaking before this came, so what is heard is no echo of it
  }
  // Faded: sound that is cut off clicks.
  #fade(to) { const t = this.out.currentTime, g = this.bus.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + 0.03); }
  #hold() { if (this.held || !this.bus) return; this.held = true; this.#fade(0); this.holding = setTimeout(() => this.out.suspend(), 50); }
  #release() { if (!this.held) return; this.held = false; clearTimeout(this.holding); this.out.resume(); this.#fade(1); }
  hush() {
    clearTimeout(this.sure);
    if (this.mode === 'pc' || this.own) pt.call('voice:hush');
    if (!this.bus) return;
    const was = this.held; this.held = false; clearTimeout(this.holding); this.out.resume();
    if (was) this.bus.disconnect(); else this.#fade(0);
    for (const s of this.srcs) s.stop(this.out.currentTime + 0.04);
    this.bus = null; this.until = 0;
  }

  #event(m) {
    const type = m.type.replace(/^session\./, '');
    if (type === 'input_transcript.added' || type === 'input_transcript.delta') { this.touch(); clearTimeout(this.again); if (this.due && this.since >= enough(this.due)) this.due = ''; if (!this.due && !this.saying) this.#sound(0); this.heard += m.item?.text ?? m.delta ?? ''; this.pending = Date.now(); clearTimeout(this.stuck); this.stuck = setTimeout(() => this.#take(), STUCK); if (this.#echo(this.heard, true)) return this.#picks(() => { if (this.heard.trim()) { this.onPoint(); this.onHeard(this.heard.trim()); } }); this.onPoint(); this.onHeard(this.heard.trim()); }
    else if (type === 'output_transcript.added' || type === 'output_transcript.delta') { this.touch(); if (!this.saying) this.#begin(); const t = m.item?.text ?? m.delta ?? ''; this.line += t; if (!this.owed) this.since += t.length; else { const n = begins(this.line.slice(this.owed.from), this.due), { due } = this; if (n) { this.due = ''; this.#free(); this.#watch(due); this.since = n; } } if ($('#speaker').volume) this.onSaid(this.line.trim()); }
    else if (type === 'turn.created') { if (m.turn.role === 'user') this.userTurn = m.turn.id; }
    else if (type === 'turn.done') { if (m.turn.role === 'assistant') { this.line = ''; this.saying = false; if (this.owed) { this.owed = null; this.#watch(this.due); } this.onSaid(null); this.onRead?.(); } }
    else if (type === 'delegation.created') {
      const d = m.item || m.delegation, turn = d.user_bidi_turn_id, wrote = d.content?.map((c) => c.text).join(' ').trim() || '';
      if (Date.now() < this.taken || (!turn && this.gave && letters(wrote) === letters(this.gave))) { this.taken = 0; this.gave = ''; return; } // settled() already handed these words over; what is heard now belongs to the next turn
      if (turn && turn === this.last && (turn !== this.userTurn || !this.heard.trim())) return; // these words are on their way already, and what is heard now belongs to the next turn
      this.last = turn;
      if (this.#echo(this.heard)) { const late = turn && turn === this.torn; this.#picks((text, sure) => this.onAsk(d.id, text, (late || !sure) && 'late')); this.heard = this.line = ''; this.pending = 0; return; }
      const own = this.heard.trim(), text = own || (this.mic && wrote);
      this.heard = this.line = ''; this.pending = 0;
      this.#sound(0);
      if (text) this.onAsk(d.id, text, !own || (turn && turn === this.torn && 'late')); // the rest of a sentence we took too early answers nothing we asked meanwhile; words that only the voice model wrote down may be its own: they never allow or start anything
    }
  }

  // The user says their turn is over: wait for words still being recognised, at most until nothing more has come for a while.
  // The plan and API voices hand over what they heard by themselves at a pause; words they did not hand over yet are taken here.
  // `end`: the feedback is over, so the microphone goes off at once and only what it had heard is still worked out.
  // Such words may end in the middle of a sentence, so they are marked: they never start the work.
  // -> true when that took too long and words may be missing.
  async settled(end) {
    const pc = this.mode === 'pc', wait = pc ? 8000 : 1300, until = Date.now() + (end ? (pc ? 4000 : 2500) : pc ? 20000 : 8000), waiting = () => this.live && !!this.pending && Date.now() - this.pending < wait;
    const had = this.mic; let hoped = null; if (end) this.#dropMic(); // also one that Windows is still opening
    if (end && had) {
      if (!pc && !this.pending && Date.now() - this.loud < 1500) { this.pending = Date.now(); hoped = this.handed; } // they just spoke, and the first word of it is still on its way
      if (!pc) this.sender?.replaceTrack(this.#silence()); else if (this.pending === Infinity) pt.call('voice:pcm', new Float32Array(16000 * (S.pause + 0.4))); // silence ends the sentence
    }
    while (waiting() && Date.now() < until) await new Promise((r) => setTimeout(r, 80));
    if (this.#echo(this.heard)) this.heard = '';
    const text = this.heard.trim(), cut = waiting() || (!text && hoped === this.handed); // or it never came
    this.pending = 0;
    if (text) { this.heard = ''; this.last = this.torn = this.userTurn; this.gave = text; this.taken = this.userTurn ? 0 : Date.now() + 3000; // a service that numbers its turns: known by the number, else by the time
      this.onAsk(null, text, true); }
    return cut;
  }

  // Did the line hear the voice of this PC from the speakers? Short words count only `yet`, while more may come: they may be the user's answer.
  // What is loud half a second after the last sound of ours is somebody speaking.
  #echo(text, yet) { return !!this.own && !(!this.playing && this.loud > this.quietAt + 500) && (this.playing > 0 || Date.now() - (this.quietAt || 0) < 2500) && repeats(text, this.told, yet); }
  // "Start the work" is an answer to "or start the work right away?", and made of the same words. An echo has the whole question, or is no clear answer.
  // `sure`: they are not word for word in what we said. Else it may be a piece of the question after all, and must not start the work.
  #picks(f) { const text = this.heard.trim(), sure = !letters(this.told).includes(letters(text)); if (text) pt.call('picks', text).then((yes) => { if (yes === true && this.live) f(text, sure); }, () => {}); }
  // Only the agent's words are heard. Whatever the voice says before they are here it makes up, even "I'll change it now".
  #sound(on, ms) { clearTimeout(this.freeing); const set = () => { $('#speaker').volume = this.own ? 0 : on; }; if (ms) this.freeing = setTimeout(set, ms); else set(); }
  #free(ms) { this.owed = null; this.#sound(1, ms); }
  // The voice begins to speak: the agent's answer, or else one of its own instead of handing the user's words over. Then we do that.
  #begin() {
    this.saying = true;
    if (this.due) { this.due = ''; return this.#free(); }
    if (this.heard.trim()) { this.#sound(0); this.#take(); } // else it goes on with what it was reading: a long answer may come in two parts
  }
  // The voice did not hand these words over: we do. Now and then it neither speaks nor hands over, and the user would wait for nothing.
  #take() {
    if (this.#echo(this.heard)) { const turn = this.userTurn; this.#picks((text) => { this.last = this.torn = turn; this.onAsk(null, text, 'late'); }); this.heard = ''; this.pending = 0; }
    const text = this.heard.trim();
    if (!text || Date.now() < this.taken) return;
    this.last = this.torn = this.userTurn; this.heard = ''; this.pending = 0;
    this.onAsk(null, text, 'late'); // it may have gone on, only too slowly: enough for a question, not for "allow" or "start"
  }
  // An answer is on its way to the voice. The user hears it, but not the end of the sentence the voice was in.
  // The plan's voice sometimes says nothing about an answer that comes while it is still speaking. Then it gets it once more.
  expect(text) {
    clearTimeout(this.again); this.due = this.text = text;
    if (!text) return;
    if (this.own) { this.due = ''; this.told = `${this.told} ${text}`.slice(-600); return; } // as it is written
    if (this.saying) { this.#sound(0); this.owed = { from: Math.max(0, this.line.trimEnd().length - 1) }; } else this.#free(250);
    this.#watch(text);
  }
  // Words of the agent are being read out, or are about to be. The free voice puts them in a row by itself.
  get reading() { return this.live && this.mode !== 'pc' && !this.own && !!(this.due || (this.saying && $('#speaker').volume)); }
  // The API's voice cannot be given it again: if it does not come to it, they read it.
  #watch(text) {
    clearTimeout(this.again); if (!this.owed) this.since = 0; else if (this.mode === 'api') this.again = setTimeout(() => this.onMute(), 8000);
    if (this.mode === 'subscription' && this.live) this.again = setTimeout(() => { if (this.owed) this.#watch(text); else if (this.live && this.since < enough(text)) pt.call('voice:say', text); }, 4000);
  }

  // API calls take the answer here; the other modes get it from the main process. While the call is still being
  // opened the newest answer waits.
  #flush() { const t = this.later; this.later = null; if (t) { this.expect(t); pt.call('voice:say', t); } }
  // `content`: the text as the API voice gets it.
  speak(id, text, content) { if (this.mode !== 'api' || this.dc?.readyState !== 'open') { if (this.on) this.later = text; } else this.dc.send(JSON.stringify({ type: 'session.commentary.append', event_id: crypto.randomUUID(), delegation_id: id, content })); }

  // A forgotten call would keep using the plan or the credits. One that only speaks opens again by itself with the next question.
  touch() { clearTimeout(this.quiet); this.quiet = setTimeout(() => { if (this.waits()) return this.touch(); const said = !!this.mic; this.close(); this.onState(said ? 'idle' : 'off'); }, this.mic ? S.quiet * 60000 : 60000); }
  get on() { return !!this.pc; }
  close() {
    this.hush(); clearInterval(this.checks); clearTimeout(this.quiet); clearTimeout(this.again); clearTimeout(this.stuck); this.#sound(0); this.#dropMic();
    const { pc, dc } = this;
    this.pc = this.dc = this.later = this.last = this.torn = this.userTurn = null; this.gave = ''; this.heard = this.line = this.due = this.text = ''; this.since = 0; this.saying = false; this.owed = null; this.pending = this.echoes = 0; this.taken = 0; this.live = false;
    if (dc) dc.onmessage = dc.onclose = null; // words still on their way belong to nobody now
    if (dc?.readyState === 'open') try { dc.send('{"type":"session.close"}'); } catch { /* already gone */ }
    if (pc) { setTimeout(() => pc.close(), 300); pt.call('voice:close'); }
  }
}
