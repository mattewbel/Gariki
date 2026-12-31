const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { choice } = require('../src/main/permit');

// The window's side of a call on the ChatGPT plan, with a pretend line.
async function call(t) {
  const speaker = { volume: 1 }, asked = [], said = [], receiver = {};
  class Peer { iceGatheringState = 'complete'; localDescription = { sdp: 'x' }; addTrack() { return {}; } createDataChannel() { return (this.dc = { readyState: 'open', send() {} }); } async createOffer() { return { sdp: 'a=rtpmap:111 opus/48000/2\r\na=fmtp:111 x\r\n' }; } async setLocalDescription(d) { Peer.offer = d; } async setRemoteDescription() {} async getStats() { return new Map(); } close() {} constructor() { Peer.last = this; } }
  class Ac { createMediaStreamDestination() { return { stream: { getAudioTracks: () => [{}] } }; } }
  class Source { connect() {} start() {} }
  const ctx = vm.createContext({ RTCPeerConnection: Peer, AudioContext: Ac, ConstantSourceNode: Source, setTimeout, clearTimeout, setInterval, clearInterval, console, crypto, S: { quiet: 3 }, $: () => speaker, pt: { on() {}, call: async (n, x) => { if (n === 'voice:say') said.push(x); return n === 'picks' ? !!choice(x, 'ko') : 'sdp'; } } });
  const Voice = vm.runInContext(`${fs.readFileSync(path.join(__dirname, '../src/ui/voice.js'), 'utf8')};Voice`, ctx), none = () => {};
  const v = new Voice({ onState: none, onHeard: none, onPoint: none, onSaid: none, onAsk: (id, text) => asked.push([id, text]), onLevel: none, onEcho: none, waits: () => false });
  await v.open('subscription', false); t.after(() => v.close());
  Peer.last.ontrack({ receiver, streams: [{}] });
  const ev = (type, x) => v.dc.onmessage({ data: JSON.stringify({ type, ...x }) });
  return { v, speaker, asked, said, receiver, offer: Peer.offer, user: (text, id) => { ev('turn.created', { turn: { role: 'user', id } }); ev('input_transcript.added', { item: { text } }); }, hands: (id, turn, text) => ev('delegation.created', { item: { id, user_bidi_turn_id: turn, content: text && [{ text }] } }), says: (text) => ev('output_transcript.added', { item: { text } }), done: () => ev('turn.done', { turn: { role: 'assistant' } }) };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('only the words of the agent are heard; what the voice answers by itself is silent and the user\'s words go to the agent all the same', async (t) => {
  const c = await call(t);
  assert.equal(c.receiver.jitterBufferTarget, 400); assert.equal(c.offer.sdp, 'a=rtpmap:111 opus/48000/2\r\na=rtcp-fb:111 nack\r\na=fmtp:111 x\r\n', 'lost sound is sent again');
  c.user('벨트는?', 'u1'); c.hands('d1', 'u1'); assert.deepEqual(c.asked, [['d1', '벨트는?']]);
  c.v.expect('벨트는 그대로 두면 돼요.'); c.says('벨트는'); assert.equal(c.speaker.volume, 1, 'the answer');
  c.done(); c.says(' 그대로 두면 돼요.'); assert.equal(c.speaker.volume, 1, 'read in two parts'); c.done();
  c.user('반지는?', 'u2'); assert.equal(c.speaker.volume, 0, 'nothing is expected any more'); c.says('응, 반지는 빼.'); assert.equal(c.speaker.volume, 0, 'its own answer');
  assert.deepEqual(c.asked.at(-1), [null, '반지는?']); c.hands('d2', 'u2'); assert.equal(c.asked.length, 2, 'handed over late: not asked twice');
  c.user('목걸이는?', 'u3'); c.hands('d3', 'u3'); assert.deepEqual(c.asked.at(-1), ['d3', '목걸이는?'], 'the next words are not lost');
});

test('words spoken right before the end that never came are told about, also when the line breaks', async (t) => {
  for (const [how, cut] of [['nothing', true], ['breaks', true], ['comes', false]]) {
    const c = await call(t); c.v.mic = { getTracks: () => [], getAudioTracks: () => [] }; c.v.sender = null; c.v.loud = Date.now(); const end = c.v.settled(true);
    if (how === 'breaks') c.v.dc.onclose(); if (how === 'comes') c.v.onAsk('d1', 'Cancel that');
    assert.equal(await end, cut, how);
  }
});

test('words that the voice neither answers nor hands over go to the agent after a while', async (t) => {
  const c = await call(t);
  c.user('표시 좀', 'u1'); await wait(3000); c.user(' 치워 줘', 'u1'); await wait(3000); assert.equal(c.asked.length, 0, 'still speaking');
  await wait(2300); assert.deepEqual(c.asked, [[null, '표시 좀 치워 줘']]);
  c.hands('d1', 'u1'); assert.equal(c.asked.length, 1, 'handed over late: not asked twice');
  c.user('벨트는?', 'u2'); c.hands('d2', 'u2'); await wait(5300); assert.equal(c.asked.length, 2, 'handed over in time: once');
});

test('an answer that comes while the voice speaks by itself is heard from its beginning, in the same turn or in a new one', async (t) => {
  const c = await call(t);
  c.user('반지는?', 'u1'); c.says('응, 그건 내가'); c.v.expect('반지는 유지하세요.'); await wait(300); assert.equal(c.speaker.volume, 0);
  c.done(); c.says('반지는'); assert.equal(c.speaker.volume, 1, 'a new turn');
  c.says(' 유지하세요.'); c.done(); c.user('벨트는?', 'u2'); c.says('벨트는 내가'); assert.equal(c.speaker.volume, 0);
  c.v.expect('벨트는 그대로 두세요.'); c.says(' 볼게.'); c.says(' 근데 나도'); await wait(300); assert.equal(c.speaker.volume, 0, 'still its own words');
  c.says(' 잘 몰라.'); c.says(' 벨트'); assert.equal(c.speaker.volume, 1, 'the answer begins');
  c.says('는 그대로 두세요.'); c.done(); c.user('응', 'u3'); c.says('좋아.'); assert.equal(c.speaker.volume, 0, 'that answer was read, this is not one');
});

test('a line that breaks before anything was read leaves nothing behind; words only the voice model wrote are marked', async (t) => {
  const c = await call(t), states = [], asks = []; c.v.onState = (...a) => states.push(a); c.v.onAsk = (...a) => asks.push(a);
  c.hands('d1', 'u1', 'Start now'); assert.equal(asks.length, 0, 'the microphone is off, so nobody said that');
  c.v.mic = { getTracks: () => [], getAudioTracks: () => [] }; c.hands('d2', 'u2', 'Start now'); assert.deepEqual(asks, [['d2', 'Start now', true]]);
  c.says('Hm'); const { dc } = c.v; dc.onclose(); assert.deepEqual(states.at(-1).slice(0, 1).concat(states.at(-1)[2]), ['down', '']); assert.equal(c.v.on, false);
});

test('an answer the voice passed over is given to it once more, silent until then; one that was read is not read again', async (t) => {
  const c = await call(t);
  c.user('belt?', 'u1'); c.says('Sure, I will'); c.v.expect('Keep the belt.'); c.says(' look.'); c.says(' Maybe later'); assert.equal(c.speaker.volume, 0, 'Latin letters are compared too');
  c.done(); await wait(4200); assert.deepEqual(c.said, ['Keep the belt.']); assert.equal(c.speaker.volume, 0);
  c.says('Keep the belt.'); assert.equal(c.speaker.volume, 1); c.done();
  c.user('ring?', 'u2'); c.says('Well.'); c.v.expect('Take it off.'); c.says(' Take it off.'); assert.equal(c.speaker.volume, 1); c.done();
  let rest; c.v.onState = (_s, _w, r) => { rest = r; }; c.v.dc.onclose(); assert.equal(rest, '', 'read to its end');
});

test('after the end of a turn was pressed the next words are not lost, whether or not the service hands the old ones over late', async (t) => {
  for (const late of [true, false]) {
    const c = await call(t); c.user('one', 'u1'); c.v.pending = 1; await c.v.settled(); assert.equal(c.asked.length, 1);
    c.user('two', 'u2'); if (late) c.hands('d1', 'u1'); assert.equal(c.asked.length, 1); c.hands('d2', 'u2'); assert.deepEqual(c.asked.at(-1), ['d2', 'two']);
  }
});

test('a service that does not number its turns: "my turn is over" does not swallow what is said later', async (t) => {
  const c = await call(t);
  c.v.dc.onmessage({ data: JSON.stringify({ type: 'input_transcript.added', item: { text: 'one' } }) }); await c.v.settled(); assert.deepEqual(c.asked, [[null, 'one']]);
  c.hands('d1'); assert.equal(c.asked.length, 1, 'handed over late: not asked twice');
  c.v.dc.onmessage({ data: JSON.stringify({ type: 'input_transcript.added', item: { text: 'two' } }) }); await c.v.settled(); await wait(3100);
  c.v.dc.onmessage({ data: JSON.stringify({ type: 'input_transcript.added', item: { text: 'three' } }) }); c.hands('d3'); assert.deepEqual(c.asked.at(-1), ['d3', 'three']);
});

test('a short answer that came in one piece is not read twice', async (t) => {
  const c = await call(t);
  c.user('반지는?', 'u1'); c.says('Well.'); c.v.expect('빼세요.'); c.done(); c.says('빼세요.'); c.done(); await wait(4300); assert.equal(c.said.length, 0);
  c.user('벨트는?', 'u2'); c.says('Well.'); c.v.expect('두세요.'); c.says(' 두세요.'); c.done(); await wait(4300); assert.equal(c.said.length, 0, 'also in the same turn');
});

test('an answer that comes while the voice is silent is heard, also when no word tells that it began', async (t) => {
  const c = await call(t); c.user('반지는?', 'u1'); c.hands('d1', 'u1'); assert.equal(c.speaker.volume, 0); c.v.expect('빼세요.'); await wait(350); assert.equal(c.speaker.volume, 1);
});

test('the rest of a sentence that was taken too early is marked; the next sentence is not', async (t) => {
  const c = await call(t), asks = []; c.v.onAsk = (_id, ...a) => asks.push(a);
  c.user('피드백 끝', 'u1'); c.says('Okay'); c.done(); c.user(' 바로 작업하자', 'u1'); c.hands('d1', 'u1'); c.user('바로 작업하자', 'u2'); c.hands('d2', 'u2');
  assert.equal(asks.length, 3); assert.deepEqual(asks.map((a) => a[1] || false), ['late', 'late', false]);
});

test('after "my turn is over" words of a service without numbers are not lost when the line breaks, nor asked twice', async (t) => {
  const c = await call(t), hear = (text) => c.v.dc.onmessage({ data: JSON.stringify({ type: 'input_transcript.added', item: { text } }) });
  hear('one'); await c.v.settled(); await wait(3100); c.hands('d1', undefined, 'One.'); assert.equal(c.asked.length, 1, 'handed over very late');
  hear('two'); await c.v.settled(); await wait(3100); hear('three'); c.v.dc.onclose(); assert.deepEqual(c.asked.map((a) => a[1]), ['one', 'two', 'three']);
});

test('the voice tells while it reads the agent\'s words, and when it has finished', async (t) => {
  const c = await call(t); let over = 0; c.v.onRead = () => { over++; };
  assert.equal(c.v.reading, false); c.v.expect('찾아볼게요.'); assert.equal(c.v.reading, true, 'about to'); c.says('찾아볼게요.'); assert.equal(c.v.reading, true); c.done(); assert.equal(c.v.reading, false); assert.equal(over, 1);
  c.user('벨트는?', 'u1'); c.says('응, 내가'); assert.equal(c.v.reading, false, 'words of its own hold up nothing');
});

test('the voice of this PC reads in a plan call: the line stays silent, and our own words from the speakers are not the user\'s', async (t) => {
  const c = await call(t), heard = []; c.v.onHeard = (x) => heard.push(x); c.v.own = true;
  c.v.expect('벨트는 그대로 두면 돼요.'); c.says('벨트는'); assert.equal(c.speaker.volume, 0); assert.equal(c.v.reading, false, 'the main process puts them in a row'); c.done();
  await wait(4300); assert.equal(c.said.length, 0, 'never handed over again');
  c.v.playing = 1; c.user('벨트는 그대로 두면', 'u1'); c.hands('d1', 'u1', '벨트는 그대로 두면'); assert.equal(c.asked.length, 0, 'an echo'); assert.equal(heard.length, 0, 'and it does not stop the voice');
  c.user('아니 반지부터 보자', 'u2'); assert.equal(heard.length, 1); c.hands('d2', 'u2'); assert.deepEqual(c.asked, [['d2', '아니 반지부터 보자']]);
  c.v.expect('네, 그대로 둘게요.'); c.user('네', 'u3'); assert.equal(heard.length, 1, 'more may come'); c.hands('d3', 'u3'); assert.deepEqual(c.asked.at(-1), ['d3', '네'], 'a short answer is theirs');
  c.v.playing = 0; c.v.quietAt = Date.now() - 5000; c.user('벨트는 그대로 두면', 'u4'); c.hands('d4', 'u4'); assert.equal(c.asked.length, 3, 'long after it: the user repeats it');
});

test('how to end can be answered while the question is still being read, with the words of the question', async (t) => {
  const c = await call(t), heard = [], asks = [], tell = '최종 목록을 보여드릴까요? 아니면 바로 작업에 들어갈까요?'; c.v.onHeard = (x) => heard.push(x); c.v.onAsk = (id, ...a) => asks.push([id, ...a.map((x) => x || false)]); c.v.own = true;
  c.v.expect(tell); c.v.playing = 1;
  c.user('바로 작업에 들어가자', 'u1'); await wait(5); assert.deepEqual(heard, ['바로 작업에 들어가자'], 'it stops the voice at once');
  c.hands('d1', 'u1'); await wait(5); assert.deepEqual(asks, [['d1', '바로 작업에 들어가자', false]]);
  c.user('바로 작업', 'u2'); c.hands('d2', 'u2'); await wait(5); assert.deepEqual(asks.at(-1), ['d2', '바로 작업', 'late'], 'word for word in the question: opens the list, starts nothing');
  for (const [i, x] of [tell, '아니면 바로 작업에 들어갈까요?', '바로 작업에 들어갈까요', '최종 목록을 보여드릴까요'].entries()) { c.user(x, `e${i}`); c.hands(`x${i}`, `e${i}`); }
  await wait(5); assert.equal(asks.length, 2, 'an echo of the question answers nothing'); assert.equal(heard.length, 1);
  c.v.playing = 0; c.v.quietAt = Date.now() - 1500; c.v.loud = Date.now() - 300; c.user('바로 작업', 'u3'); c.hands('d3', 'u3'); assert.deepEqual(asks.at(-1), ['d3', '바로 작업', false], 'said after the question');
});
