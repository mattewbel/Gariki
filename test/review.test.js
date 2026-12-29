// What the last review before the release found.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { choice, intent, risky, describe } = require('../src/main/permit');
const { Feedback } = require('../src/main/feedback');
const capture = require('../src/main/capture');
const { wants } = require('../src/main/agents/agy');

const tick = () => new Promise((r) => setTimeout(r, 15));
const answer = (o) => ({ text: `<ui>${JSON.stringify({ marks: [], ...o })}</ui>네` });
// `marks`: does the picture have pen marks. `compose` may wait.
function talk(c, ask, { marks = () => true, compose } = {}) {
  const image = { resize: () => ({ toBitmap: () => [1] }) };
  c.mock.method(capture, 'grab', async () => ({ image, display: { bounds: {} }, rect: { x: 0, y: 0, width: 100, height: 100 }, width: 100, height: 100 }));
  c.mock.method(capture, 'locate', () => ({ display: { id: 1, bounds: {} }, rect: { x: 0, y: 0, width: 100, height: 100 } }));
  const seen = [], asked = [], worked = [], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-')), A = { name: 'A' };
  const agent = { ask: async (q, cb) => { asked.push(q); return ask(cb, q); }, interrupt: () => {}, work: async (w) => { worked.push(w); return { text: '' }; }, close: async () => {} };
  const ui = new Proxy({}, { get: (_t, k) => (k === 'compose' ? async () => { await compose?.(); return { png: Buffer.from('x'), marks: marks() }; } : (...a) => { seen.push([k, ...a]); }) });
  const f = new Feedback({ agent, targets: [A], dir, lang: 'ko', ui }); f.cwd = dir;
  c.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { f, seen, asked, worked, A };
}

test('"let\'s look right away" shows the list and never starts the work', () => {
  for (const t of ['바로 보죠', '바로 보자', '바로 봅시다', '바로 볼게요', '지금 보자', '목록 바로 보자']) assert.notEqual(choice(t, 'ko'), 'work', t);
  for (const t of ['바로 보죠', '바로 보자', '바로 봅시다', '목록 보자', '볼게요']) assert.equal(choice(t, 'ko'), 'list', t);
  for (const t of ['바로 작업 보자', '작업 보죠']) { assert.notEqual(choice(t, 'ko'), 'work', t); assert.notEqual(intent(t, 'ko'), 'end', t); }
  for (const t of ['바로 해 보죠', '바로 하자', '바로 작업해 줘', '바로 시작해 보자', '목록 말고 바로 해줘', '바로 진행해 주세요']) assert.equal(choice(t, 'ko'), 'work', t);
});
test('a change with an address is no look at a web page', () => {
  const w = (kind, rawInput) => wants({ toolCall: { kind, title: 't', name: 'x', rawInput } });
  assert.equal(w('fetch', { Url: 'https://a.b' }).kind, 'fetch'); assert.equal(w(undefined, { Url: 'https://a.b' }).kind, 'fetch');
  assert.equal(w('edit', { Url: 'https://a.b', Path: 'a.js' }).kind, 'edit');
  for (const k of ['edit', 'delete', 'move', 'execute']) for (const more of [{}, { query: 'x' }]) assert.ok(risky(wants({ toolCall: { kind: k, title: 't', name: 'web_x', rawInput: { url: 'https://a.b', ...more } } }), os.tmpdir()), k);
});
test('Codex: deleting a file and a command in another folder are asked about', async (c) => {
  const codex = require('../src/main/agents/codex'), { server } = codex, cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-')), got = [];
  c.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  c.mock.method(server, 'start', async () => {});
  c.mock.method(server, 'call', async (m) => {
    if (m === 'thread/resume') return { cwd, model: 'm', sandbox: { type: 'workspaceWrite' }, approvalPolicy: 'on-request' };
    if (m !== 'turn/start') return {};
    setTimeout(async () => {
      const on = (method, p) => EventEmitter.prototype.emit.call(server, method, { threadId: 't', turnId: 'u', ...p }), ask = server.onRequest.get('t');
      for (const [id, type] of [['1', 'update'], ['2', 'delete']]) {
        on('item/started', { item: { id, type: 'fileChange', changes: [{ path: path.join(cwd, 'a.js'), kind: { type: 'update' } }, { path: path.join(cwd, 'b.js'), kind: { type } }] } });
        await ask('item/fileChange/requestApproval', { itemId: id });
      }
      on('item/started', { item: { id: '3', type: 'fileChange', changes: [{ path: path.join(cwd, 'b.js'), kind: { type: 'delete' } }, { path: path.join(path.dirname(cwd), 'c.js'), kind: { type: 'update' } }] } });
      await ask('item/fileChange/requestApproval', { itemId: '3' });
      for (const at of [cwd, path.dirname(cwd)]) await ask('item/commandExecution/requestApproval', { command: 'git status', cwd: at });
      on('turn/completed', { turn: { id: 'u', status: 'completed' } });
    }, 5);
    return { turn: { id: 'u' } };
  });
  const s = new codex.Session({ id: 't', cwd }, {}); s.was = null;
  const out = path.join(path.dirname(cwd), 'c.js');
  await s.work({ text: 'x' }, { onApproval: async (w) => { got.push([risky(w, cwd), describe(w, cwd, 'ko'), w.detail]); return true; } });
  assert.deepEqual(got.map((x) => x[0]), [false, true, true, false, true]); assert.notEqual(got[1][1], got[0][1], 'and it says that something is deleted');
  assert.equal(got[1][2], path.join(cwd, 'b.js'), 'the file that goes, not the one that changes'); assert.notEqual(got[4][1], got[3][1], 'and that it is another folder');
  assert.equal(got[2][2], [path.join(cwd, 'b.js'), out].join('\n'), 'and a file outside the project next to it'); assert.notEqual(got[2][1], got[1][1]);
});
test('an answer about another entry than the open one is not taken for a cancel that worked', async (c) => {
  const t = talk(c, async () => answer({ list: [{ id: '2', text: 'A', status: 'cancelled' }] })); t.f.sharing = false;
  t.f.list = [{ id: '1', text: 'A', status: 'agreed' }]; t.f.say(null, '이거 취소해 줘', '1'); await t.f.running;
  assert.equal(t.f.list[0].status, 'agreed'); t.f.say(null, '피드백 끝'); t.f.say(null, '바로 작업해');
  assert.deepEqual(t.seen.filter((x) => x[0] === 'finish'), [['finish', false]]); assert.ok(t.f.lost, 'and the list says so');
});
test('only marked pictures of screens they still show go along with the work', async (c) => {
  let marked = true, n = 0; const t = talk(c, async () => answer({ list: [{ id: '1', text: 'T1', status: 'agreed' }, { id: '2', text: 'T2', status: 'agreed' }].slice(0, ++n) }), { marks: () => marked });
  t.f.say(null, '이거'); await t.f.running; marked = false; t.f.say(null, '저거'); await t.f.running;
  const [one, two] = t.f.list; assert.ok(one.shot && two.shot && one.shot !== two.shot);
  await t.f.work(['1', '2'], {}, {}); assert.deepEqual(t.worked.at(-1).images, [one.shot]);
  t.f.show([{ name: 'B' }]); await t.f.work(['1', '2'], {}, {}); assert.deepEqual(t.worked.at(-1).images, []);
});
test('words said while the screen was off never get a picture later', async (c) => {
  let ready; const t = talk(c, () => new Promise((r) => { ready ? r({ text: 'ok' }) : (ready = r); }));
  t.f.warm(); await tick(); t.f.share(false); t.f.say(null, '이건 뭐야'); t.f.share(true); ready({ text: '' }); await t.f.running; await tick();
  assert.equal(t.asked.length, 2); assert.deepEqual(t.asked[1].images, []);
  t.f.say(null, '이제 봐'); await t.f.running; assert.equal(t.asked[2].images.length, 1);
  t.f.point = { x: 5, y: 5 }; t.f.say(null, '먼저', undefined, 0, undefined, true, false, undefined, true); assert.ok(t.f.point, 'the mouse belongs to the words that may have a picture'); await t.f.running;
  ready = null; const u = talk(c, () => new Promise((r) => { ready ? r({ text: 'ok' }) : (ready = r); }));
  u.f.warm(); await tick(); u.f.share(false); u.f.say(null, '하나'); u.f.share(true); u.f.say(null, '둘'); ready({ text: '' }); await u.f.running; await tick(); await u.f.running;
  assert.deepEqual(u.asked.slice(1).map((q) => q.images.length), [0, 1], 'nor together with what they say afterwards');
});
test('a picture that was still being made when they pressed "end" stays here', async (c) => {
  let go; const t = talk(c, async () => ({ text: 'ok' }), { compose: () => new Promise((r) => { go = r; }), marks: () => false });
  t.f.say(null, '이거'); await tick(); t.f.shut = true; go(); await t.f.running;
  assert.equal(t.asked.length, 1, 'the words still go'); assert.deepEqual(t.asked[0].images, []);
  let on; const u = talk(c, async () => ({ text: 'ok' }), { marks: () => false }); u.f.agent.again = () => new Promise((r) => { on = r; });
  u.f.say(null, '이거'); await tick(); u.f.shut = true; on(false); await tick(); on(false); await u.f.running; assert.deepEqual(u.asked.map((q) => q.images.length), [0], 'also while the AI is opened anew');
});
test('"do it later" does not take along what they marked for their next words', async (c) => {
  let go; const t = talk(c, () => new Promise((r) => { go = r; })); t.f.set.shots = 'marked'; t.f.agent.interrupt = () => go({ text: '', interrupted: true });
  t.f.say(null, '찾아봐'); await tick(); await t.f.stroke(null, '1'); t.f.say(null, '나중에', undefined, 0, []); await tick(); assert.equal(t.asked.at(-1).images.length, 0); go({ text: 'ok' }); await t.f.running;
  t.f.point = { x: 5, y: 5 }; t.f.say(null, '여기'); assert.equal(t.f.turn.said, '여기'); await tick(); assert.equal(t.asked.at(-1).images.length, 1); go({ text: 'ok' }); await t.f.running;
});
test('frames they moved go with the next words only while they stand there', async (c) => {
  let go; const t = talk(c, () => new Promise((r) => { go = r; }), { marks: () => false }), k = { n: 1, x: 1, y: 1, w: 5, h: 5, on: '1' }; t.f.set.shots = 'marked'; t.f.agent.interrupt = () => go({ text: '', interrupted: true });
  t.f.say(null, '여기로', undefined, 0, undefined, false, false, [k]); await tick(); assert.equal(t.asked[0].images.length, 1);
  t.f.show([{ name: 'B' }]); t.f.say(null, '그리고', undefined, 0, undefined, false, false, []); await tick(); assert.equal(t.asked.at(-1).images.length, 0, 'they took them away'); go({ text: 'ok' }); await t.f.running;
  t.f.say(null, '이건', '7'); await tick(); t.f.say(null, '여기', undefined, 0, undefined, false, false, [k]); t.f.show([{ name: 'C' }]); go({ text: 'ok' }); await tick(); await tick(); assert.equal(t.f.turn.said, '여기'); assert.equal(t.asked.at(-1).images.length, 0, 'also when they waited in line'); go({ text: 'ok' }); await t.f.running;
});
test('an AI that stops by itself is not asked the same again and again', async (c) => {
  let ready; const t = talk(c, (_cb, q) => new Promise((r) => { if (!ready) ready = r; else r(/하나/.test(q.text) ? { text: '', interrupted: true } : { text: 'ok' }); }));
  t.f.warm(); await tick(); t.f.share(false); t.f.say(null, '하나'); t.f.share(true); t.f.say(null, '둘'); ready({ text: '' }); await t.f.running; await tick(); await t.f.running;
  assert.equal(t.asked.length, 3); assert.equal(t.seen.filter((x) => x[0] === 'error').length, 1); assert.ok(t.f.look);
});
test('in one entry, a cancel that landed on another one starts nothing', async (c) => {
  const list = [{ id: '1', text: 'A', status: 'agreed' }, { id: '2', text: 'B', status: 'agreed' }];
  for (const [status, start] of [['cancelled', false], ['agreed', true]]) {
    const t = talk(c, async () => answer({ list: [list[0], { ...list[1], status }] })); t.f.sharing = false; t.f.list = list;
    t.f.say(null, '이거 취소해', '1'); await t.f.running; t.f.say(null, '피드백 끝'); t.f.say(null, '바로 작업해'); assert.deepEqual(t.seen.filter((x) => x[0] === 'finish'), [['finish', start]], status);
  }
});
test('an answer that contradicts itself about one entry starts nothing', async (c) => {
  const t = talk(c, async () => answer({ list: [{ id: '1', text: 'A', status: 'agreed' }, { id: '1', text: 'A', status: 'cancelled' }] })); t.f.sharing = false;
  t.f.list = [{ id: '1', text: 'A', status: 'agreed' }]; t.f.say(null, '취소해', '1'); await t.f.running; assert.ok(t.f.missed, 'the end button tells them too');
  t.f.say(null, '피드백 끝'); t.f.say(null, '바로 작업해'); assert.deepEqual(t.seen.filter((x) => x[0] === 'finish'), [['finish', false]]);
});
