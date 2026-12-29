// Getting ready before the first words, and answers that take longer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
require.cache[require.resolve('electron')] = { exports: {} };
const { Feedback } = require('../src/main/feedback');
const { goesOn } = require('../src/main/permit');
const { list } = require('../src/main/agents/claude');

const tick = () => new Promise((r) => setTimeout(r, 15));
const answer = (words, l = []) => `${words}\n<ui>${JSON.stringify({ marks: [], list: l })}</ui>`;
// Every question waits until the test ends it.
function talk() {
  const seen = [], asked = [], t = { seen, asked, stops: 0, of: (k) => seen.filter((x) => x[0] === k) };
  const agent = { ask: (q, cb) => new Promise((end, fail) => { asked.push({ text: q.text, cb, end, fail }); }), interrupt: () => { t.stops++; asked.at(-1).end({ text: '', interrupted: true }); }, close: async () => {} };
  t.f = new Feedback({ agent, targets: [{}], dir: os.tmpdir(), lang: 'ko', ui: new Proxy({}, { get: (_t, k) => (...a) => { seen.push([k, ...a]); } }) });
  t.f.sharing = false; return t;
}

test('the session gets ready before the first words; what they say meanwhile waits and is asked without the rules', async () => {
  const t = talk(); t.f.warm(); assert.match(t.asked[0].text, /only gets you ready/); assert.deepEqual(t.of('busy')[0].slice(1, 2), ['wake']);
  t.f.say(null, '크게'); t.f.say(null, '아니 작게'); await tick(); assert.equal(t.stops, 0, 'stopped, it would begin again'); assert.equal(t.asked.length, 1);
  assert.equal(await t.asked[0].cb.onApproval({ kind: 'search' }), false);
  t.asked[0].end({ text: 'OK' }); await tick(); assert.equal(t.asked.length, 2); assert.match(t.asked[1].text, /Same rules as before[^]*said: 크게\n아니 작게$/);
  t.asked[1].end({ text: answer('네.') }); await t.f.running; assert.equal(t.of('answer').length, 1); assert.equal(t.f.running, null); assert.equal(t.of('busy').at(-1)[1], false);
});
test('when getting ready fails, the first question brings the rules', async () => {
  const t = talk(); t.f.warm(); t.asked[0].fail(new Error('gone')); await t.f.running; assert.equal(t.of('error').length, 0); assert.equal(t.f.running, null);
  t.f.say(null, '크게'); await tick(); assert.match(t.asked[1].text, /live screen feedback/); t.asked[1].end({ text: answer('네.') }); await t.f.running;
});
test('ending needs not wait for a session that only gets ready', async () => {
  const t = talk(); t.f.warm(); assert.equal(t.f.wrapUp(), null); t.f.pause(); assert.equal(t.stops, 1); await t.f.resume(); assert.equal(t.f.first, true);
  t.f.warm(); t.f.say(null, '피드백 끝'); assert.equal(t.of('tell').length, 1, 'asked at once'); t.f.say(null, '목록 보여 줘'); assert.equal(t.of('finish').length, 1); t.f.pause(); await t.f.running;
  const u = talk(); u.f.warm(); u.f.say(null, '크게'); const last = u.f.wrapUp(); assert.ok(last, 'words they said still count'); u.asked[0].end({ text: 'OK' }); await tick(); u.asked[1].end({ text: answer('네.') }); await last; assert.equal(u.of('answer').length, 1);
});
test('what is said before a look-up and after it is read, each once, and the list of both counts', async () => {
  const t = talk(), A = { id: 1, text: 'A', status: 'agreed' }; t.f.say(null, 'A 하고 B 찾아 줘'); await tick(); const { cb, end } = t.asked[0];
  cb.onText('찾아'); cb.onText('찾아볼게요.'); cb.onActivity({ type: 'webSearch' }); cb.onActivity({ type: 'webSearch', over: true, what: 'https://www.example.com/a?q=1' }); assert.deepEqual(t.of('tell').map((x) => x[2]), ['찾아볼게요.']); assert.deepEqual(t.of('busy').at(-1), ['busy', 'search', 'www.example.com']);
  cb.onText(answer('A는 적었어요.', [A])); cb.onActivity({ type: 'webSearch' }); assert.deepEqual(t.of('answer').map((x) => x[2]), ['A는 적었어요.']);
  const last = answer('B는 파란색이에요.'); cb.onText(last); end({ text: last }); await t.f.running;
  assert.deepEqual(t.of('answer').map((x) => x[2]), ['A는 적었어요.', 'B는 파란색이에요.']); assert.equal(t.f.answers, 1); assert.deepEqual(t.f.list.map((x) => x.text), ['A']);
});
test('a long search is offered for later once; "go on" does not stop it, "yes" does', async (c) => {
  c.mock.timers.enable({ apis: ['Date'] });
  const long = async (t) => { t.f.say(null, '여러 곳 비교해 줘'); await tick(); const { cb } = t.asked.at(-1); for (let i = 0; i < 4; i++) { c.mock.timers.tick(9000); cb.onActivity({ type: 'webSearch' }); } };
  const t = talk(); await long(t); assert.equal(t.of('tell').length, 1); assert.match(t.of('tell')[0][2], /피드백이 끝난 뒤/);
  t.f.say(null, '계속해 줘'); assert.equal(t.stops, 0); assert.equal(t.of('tell').length, 2); t.asked[0].end({ text: answer('네.') }); await t.f.running;
  await long(t); assert.equal(t.of('tell').length, 2, 'they said it once, that is enough'); t.asked.at(-1).end({ text: answer('네.') }); await t.f.running;
  const u = talk(); await long(u); u.f.say(null, '응'); await tick(); assert.equal(u.stops, 1); assert.match(u.asked[1].text, /yes means later[^]*비교해 줘\n응$/); u.asked[1].end({ text: answer('네.') }); await u.f.running;
});
test('"go on" and "later" in every language', () => {
  for (const [l, on, off] of [['ko', '응 계속해', '나중에 해'], ['en', 'keep going', 'later please'], ['ja', '続けて', '後で'], ['es', 'continuar', 'después'], ['fr', 'continuer', 'plus tard'], ['de', 'weiter', 'später'], ['pt', 'pode continuar', 'depois']]) { assert.ok(goesOn(on, l), on); assert.ok(!goesOn(off, l), off); }
});
test('Claude sessions the user cannot see in their own apps are left out', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gariki-')), root = path.join(dir, 'projects'), notes = path.join(dir, 'app', 'claude-code-sessions', 'a', 'b'), id = (n) => `00000000-0000-0000-0000-00000000000${n}`;
  fs.mkdirSync(path.join(root, 'p'), { recursive: true }); fs.mkdirSync(notes, { recursive: true });
  const put = (n, entrypoint, text = 'hi') => { fs.writeFileSync(path.join(root, 'p', `${id(n)}.jsonl`), `${JSON.stringify({ type: 'user', cwd: dir, entrypoint, message: { content: text } })}\n`); fs.utimesSync(path.join(root, 'p', `${id(n)}.jsonl`), 2000 - n, 2000 - n); }, note = (n, isArchived) => fs.writeFileSync(path.join(notes, `local_${n}.json`), JSON.stringify({ cliSessionId: id(n), isArchived }));
  put(1, 'sdk-cli'); put(2, 'claude-desktop'); put(3, 'claude-desktop'); note(3, false); put(4, 'claude-desktop'); note(4, true); put(5, 'cli'); put(6, 'sdk-cli', '[Gariki: live screen feedback] x'); put(7, 'sdk-ts'); note(7, false); put(8, undefined);
  const got = async (...a) => (await list(...a)).map((x) => +x.id.at(-1));
  try {
    assert.deepEqual(await got(40, root, path.join(dir, 'app')), [3, 5, 6, 7, 8]); assert.deepEqual(await got(2, root, path.join(dir, 'app')), [3, 5], 'what is left out takes no place');
    assert.deepEqual(await got(40, root, path.join(dir, 'none')), [2, 3, 4, 5, 6, 8], 'without the notes of the app only tasks of other programs');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
