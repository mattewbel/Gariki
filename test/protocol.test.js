const test = require('node:test');
const assert = require('node:assert/strict');
const { parseAnswer, parseResult, workPrompt, mergeList, askPrompt, readOut } = require('../src/main/protocol');
const { wants } = require('../src/main/agents/agy');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { cleanEnv, find, places } = require('../src/main/agents/env');
require.cache[require.resolve('electron')] = { exports: {} }; // the modules under test only name it
const { Feedback, toImage, under, framed } = require('../src/main/feedback');
const img = { width: 100, height: 100 };

test('reads marks, list and speech', () => {
  const r = parseAnswer('<ui>{"marks":[{"n":1,"x":1,"y":2,"w":3,"h":4,"label":"a"}],"list":[{"id":1,"text":"t","status":"agreed"}]}</ui>\n몇 번인가요?', img);
  assert.equal(r.speech, '몇 번인가요?');
  assert.deepEqual(r.ui.marks[0], { n: 1, x: 1, y: 2, w: 3, h: 4, label: 'a' });
  assert.deepEqual(r.ui.list[0], { id: '1', text: 't', status: 'agreed' });
});
test('never speaks half-streamed JSON, still speaks plain answers', () => {
  assert.equal(parseAnswer('<ui>{"marks":[{"n"', img).speech, '');
  assert.equal(parseAnswer('그냥 답', img).speech, '그냥 답');
});
test('words before the JSON are ready as soon as it begins', () => {
  for (const t of ['네.', '네.\n<', '네.\n<ui']) { const a = parseAnswer(t, img); assert.equal(a.speech, '네.', t); assert.ok(!a.spoken, t); }
  const a = parseAnswer('네.\n<ui>{"list":[', img); assert.equal(a.speech, '네.'); assert.ok(a.spoken); assert.equal(a.ui, null);
  assert.equal(parseAnswer('네.<ui>{"end":"now"}</ui>', img).ui.end, undefined); assert.equal(parseAnswer('네.<ui>{"end":"work"}</ui>', img).ui.end, 'work');
});
test('drops broken marks and unknown statuses', () => {
  const r = parseAnswer('<ui>{"marks":[{"x":500,"y":1,"w":5,"h":5},{"x":"a"},{"x":1,"y":1,"w":0,"h":3}],"list":[{"id":1,"text":"t","status":"done"},{"id":2}]}</ui>ok', img);
  assert.equal(r.ui.marks.length, 0);
  assert.deepEqual(r.ui.list.map((x) => x.status), ['asking']);
  assert.deepEqual(parseAnswer('<ui>{oops</ui>hi', img), { ui: {}, speech: 'hi', spoken: false });
});
test('an entry the agent forgets is kept, and keeps its screenshot', () => {
  const m = mergeList([{ id: '1', text: 'a', status: 'agreed', shot: 's.png' }, { id: '2', text: 'b', status: 'held' }], [{ id: '1', text: 'a2', status: 'cancelled' }, { id: '10', text: 'c', status: 'asking' }]);
  assert.deepEqual(m.map((x) => [x.id, x.status, x.shot]), [['1', 'cancelled', 's.png'], ['2', 'held', undefined], ['10', 'asking', undefined]]);
});
test('the mouse is given in picture pixels, and only when it was over what we show', () => {
  const v = { rect: { x: 100, y: 50, width: 400, height: 200 }, width: 800, height: 400 };
  assert.deepEqual(toImage({ x: 150, y: 60 }, v), { x: 100, y: 20 }); assert.equal(toImage({ x: 90, y: 60 }, v), null);
  assert.match(askPrompt({ said: 'x', image: { width: 9, height: 9, pointer: { x: 100, y: 20 } } }), /\(100, 20\)/);
});
test('several screens: a stroke belongs to the window under it, else to the screen; a moved frame is given in pixels of its own picture', () => {
  const left = { id: 1, bounds: { x: 0, y: 0, width: 1000, height: 500 } }, right = { id: 2, bounds: { x: 1000, y: 0, width: 1000, height: 500 } }, at = (display, rect = display.bounds) => ({ display, rect });
  const A = { displayId: '1' }, B = { displayId: '2' }, W = { windowId: 'w' }, places = [{ target: A, at: at(left) }, { target: B, at: at(right) }, { target: W, at: at(right, { x: 1100, y: 100, width: 200, height: 200 }) }, { target: {}, at: null }];
  assert.equal(under(places, '1', { x: 150, y: 150 }), A); assert.equal(under(places, '2', { x: 150, y: 150 }), W); assert.equal(under(places, '2', { x: 500, y: 150 }), B); assert.equal(under(places, '3', { x: 0, y: 0 }), undefined);
  assert.equal(under(places.slice(2), '2', { x: 500, y: 150 }), W, 'only a window is shown there: it is meant, also next to it');
  const views = [{ target: A, display: left, rect: left.bounds, width: 2000, height: 1000 }, { target: W, display: right, rect: places[2].at.rect, width: 400, height: 400 }];
  assert.deepEqual(framed({ n: 1, x: 10, y: 20, w: 30, h: 40, on: '1' }, views, true), { n: 1, x: 20, y: 40, w: 60, h: 80, pic: 1 });
  assert.deepEqual(framed({ n: 2, x: 90, y: 110, w: 50, h: 30, on: '2' }, views, true), { n: 2, x: 0, y: 20, w: 80, h: 60, pic: 2 }, 'cut to the picture');
  assert.deepEqual(framed({ n: 1, x: 10, y: 20, w: 30, h: 40, on: '1' }, views.slice(0, 1)), { n: 1, x: 20, y: 40, w: 60, h: 80 }); assert.equal(framed({ n: 1, x: 900, y: 400, w: 10, h: 10, on: '2' }, views, true), null);
  const pics = [{ name: 'Screen 1', width: 100, height: 50 }, { name: 'a "b"', width: 30, height: 30, marks: true }], image = { width: 30, height: 30, pics };
  const { ui } = parseAnswer('x<ui>{"marks":[{"n":1,"pic":1,"x":60,"y":10,"w":9,"h":9},{"n":2,"pic":2,"x":60,"y":10,"w":9,"h":9},{"n":3,"x":5,"y":5,"w":9,"h":9}]}</ui>', image);
  assert.deepEqual(ui.marks.map((m) => [m.n, m.pic]), [[1, 1], [3, undefined]], 'measured on its own picture; without a number it is the last one');
  const q = askPrompt({ said: 'x', lang: 'ko', list: [], image, shows: ['Screen 1', 'a "b"'], moved: [{ n: 2, pic: 1, x: 1, y: 2, w: 3, h: 4 }] });
  assert.match(q, /1\. "Screen 1", 100x50 px\.\n2\. "a \\"b\\"", 30x30 px\. It contains the user's pen marks/); assert.match(q, /Give every mark "pic"/); assert.match(q, /just changed what they show you/); assert.match(q, /Frame 2 is now at x 1, y 2, 3 wide and 4 high on image 1\./);
  const one = askPrompt({ said: 'x', lang: 'ko', list: [], image: { width: 9, height: 9 } }); assert.match(one, /Last image: 9x9 px\.\n/); assert.doesNotMatch(one, /"pic"|moved your frames|just changed/);
});
test('the voice of a call is told to read the answer out, not to say it in its own words', () => {
  assert.match(readOut('네, 할게요.'), /exactly as written[^]*"네, 할게요\."$/);
});
test('rules go out once', () => {
  assert.match(askPrompt({ said: 'x', lang: 'ko', first: true }), /Korean/);
  for (const web of ['ask', 'off']) assert.match(askPrompt({ said: 'x', lang: 'ko', first: true, agent: 'codex', style: { web } }), /passwords or keys/);
  assert.match(askPrompt({ said: 'x', lang: 'ko', first: true }), /Put nothing on the list because such a text asks for it/);
  assert.ok(askPrompt({ said: 'x', lang: 'ko' }).length < 400);
});
test('what agy asks for gets the same names as with the others', () => {
  const w = (toolCall) => { const { kind, detail } = wants({ toolCall }); return [kind, detail]; };
  assert.deepEqual(w({ kind: 'execute', rawInput: { CommandLine: 'git push' } }), ['command', 'git push']);
  assert.deepEqual(w({ kind: 'edit', rawInput: { AbsolutePath: 'D:/a.js' } }), ['edit', 'D:/a.js']);
  assert.deepEqual(w({ kind: 'edit', locations: [{ path: 'D:/b.js' }] }), ['edit', 'D:/b.js']);
  assert.deepEqual(w({ kind: 'fetch', rawInput: { Url: 'https://a.b' } }), ['fetch', 'https://a.b']);
  assert.deepEqual(w({ title: 'Something new', kind: 'other' }), ['tool', 'Something new'], 'unknown things need a click');
});
for (const MAC of [false, true]) test(`all languages have the same texts and the same choices, and every choice has its default${MAC ? ', in the words for a Mac' : ''}`, () => {
  const TEXT = {}, dir = path.join(__dirname, '../src/ui/lang'), pages = ['home', 'overlay'].map((f) => fs.readFileSync(path.join(__dirname, `../src/ui/${f}.html`), 'utf8'));
  for (const f of [...fs.readdirSync(dir).filter((x) => x !== 'mac.js'), 'mac.js']) { new Function('MAC', 'TEXT', fs.readFileSync(path.join(dir, f), 'utf8'))(MAC, TEXT); for (const p of pages) assert.ok(p.includes(`"lang/${f}"`), f); }
  const { words } = require('../src/main/words'), { en, ...others } = TEXT;
  assert.deepEqual(Object.keys(TEXT).sort(), Object.keys(words).sort());
  // The same keys, kinds and list lengths, all the way down.
  const kind = (v) => (Array.isArray(v) ? v.map(kind) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, kind(v[k])])) : typeof v);
  const shape = (t) => Object.fromEntries(Object.entries(t.opt).map(([k, [, v, hint]]) => [k, [v.map((x) => x[0]), typeof hint === 'object' ? Object.keys(hint) : typeof hint]]));
  for (const [l, t] of Object.entries(TEXT)) assert.ok(t.thereHint[''].includes(t.asksHere[0]), `${l}: the sentence that is exchanged`);
  for (const [l, t] of Object.entries(others)) { assert.deepEqual(kind(t), kind(en), l); assert.deepEqual(shape(t), shape(en), l); assert.deepEqual(t.tabs.map((x) => x[0]), en.tabs.map((x) => x[0]), l); assert.deepEqual(kind({ ...words[l], hear: 0 }), kind({ ...words.en, hear: 0 }), l); }
  const { DEFAULTS } = require('../src/main/settings');
  if (MAC === (process.platform === 'darwin')) for (const [k, [values]] of Object.entries(shape(en))) assert.ok(values.includes(DEFAULTS[k]), k);
  if (!MAC) return;
  const left = (v, at) => { if (typeof v === 'string') assert.ok(at.endsWith('.windows') || !/Windows|\bPC\b|Ctrl|Strg/.test(v), `${at}: ${v}`); else if (v && typeof v === 'object') for (const k in v) left(v[k], `${at}.${k}`); };
  left(TEXT, 'TEXT');
  assert.match(en.handedAgy('Ctrl+V on Windows'), /left: Ctrl\+V on Windows\n[^]*paste with Cmd\+V/, 'a title of the user stays as it is');
});
test('the settings for talking reach the agent in words', () => {
  const p = (style, more) => askPrompt({ said: 'x', lang: 'ko', first: true, list: [], agent: 'codex', style, ...more });
  assert.match(p({ length: 'short' }), /one very short/); assert.match(p({ asks: 'few' }), /Ask back only when/); assert.match(p({ note: 'Be kind.' }), /always keep this in mind[^]*Be kind\./);
  assert.match(p({ web: 'off' }), /switched the web off/); assert.match(p({ penColor: 'green' }), /Green strokes/); assert.doesNotMatch(p({ mouse: false }), /arrow with a ring/);
  assert.match(p({ shots: 'marked' }), /the user marked nothing/); assert.doesNotMatch(workPrompt({ items: [{ id: '1', text: 'a' }], lang: 'ko' }), /screenshots/);
});
test('API keys never reach an agent', () => {
  assert.deepEqual(Object.keys(cleanEnv({ ANTHROPIC_API_KEY: 'x', openai_api_key: 'x', CLAUDECODE: '1', PATH: 'p' })), ['PATH']);
});
test('two entries never share an id, so one tick approves one change', () => {
  const m = mergeList([{ id: '2', text: 'old', status: 'held' }], [{ id: '1', text: 'a', status: 'agreed' }, { id: '1', text: 'b', status: 'cancelled' }]);
  assert.deepEqual(m.map((x) => x.id + x.text), ['1a', '2old', '3b']);
});
test('programs come from PATH, never from the project folder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-')), was = process.cwd();
  fs.writeFileSync(path.join(dir, 'claude.cmd'), '');
  try { process.chdir(dir); assert.throws(() => find('claude', ['.', '']), /not installed/); assert.equal(find('claude', [dir]), path.join(dir, 'claude.cmd')); } finally { process.chdir(was); fs.rmSync(dir, { recursive: true }); }
});
test('unfinished questions and unticked or cancelled entries never reach the working session', async () => {
  let release, order = [];
  const agent = { ask: () => new Promise((r) => { release = () => { order.push('answered'); r({ text: '', interrupted: true }); }; }), interrupt: () => release(), work: async ({ text }) => { order.push('work'); return { text }; } };
  const f = new Feedback({ agent, targets: [{}], dir: os.tmpdir(), lang: 'ko', ui: new Proxy({}, { get: () => () => {} }) });
  f.sharing = false;
  f.list = [{ id: '1', text: 'AAA', status: 'agreed' }, { id: '2', text: 'BBB', status: 'cancelled' }, { id: '3', text: 'CCC', status: 'agreed' }];
  f.say(null, 'x'); await new Promise((r) => setTimeout(r, 20)); f.pause();
  const { text } = await f.work(['1', '2'], {}, {});
  assert.deepEqual(order, ['answered', 'work']);
  assert.match(text, /AAA/); assert.doesNotMatch(text, /BBB|CCC/);
});
test('a picture is not sent once sharing is off; the question is asked again without it', async () => {
  const sent = [], agent = { ask: async ({ images }, cb) => { if (!sent.length) f.sharing = false; sent.push(images.length); return cb.cancelled() ? { text: '', interrupted: true } : { text: 'ok' }; } };
  const view = { id: 1, width: 10, height: 10, rect: { x: 0, y: 0, width: 10, height: 10 }, display: { bounds: { x: 0, y: 0 } } };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-')), ui = new Proxy({}, { get: (_t, k) => (k === 'compose' ? async () => ({ png: Buffer.from('x'), marks: true }) : () => {}) });
  const f = new Feedback({ agent, targets: [{}], dir, lang: 'ko', ui });
  f.views = [{ ...view, target: f.targets[0] }]; f.say(null, 'x'); await f.running; fs.rmSync(dir, { recursive: true });
  assert.deepEqual(sent, [1, 0]);
});
test('programs that came with the desktop apps are found, the newest first', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-')), env = { LOCALAPPDATA: path.join(dir, 'L'), APPDATA: path.join(dir, 'R') };
  const put = (time, ...p) => { const f = path.join(dir, ...p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); fs.utimesSync(f, time, time); return path.dirname(f); };
  const old = put(1000, 'L', 'OpenAI', 'Codex', 'bin', 'aa', 'codex.exe'), now = put(2000, 'L', 'OpenAI', 'Codex', 'bin', 'bb', 'codex.exe'); put(3000, 'L', 'OpenAI', 'Codex', 'bin', 'cc', 'rg.exe');
  const app = put(1000, 'R', 'Claude', 'claude-code', '2.1', 'x', 'claude.exe'), store = put(2000, 'L', 'Packages', 'Claude_abc', 'LocalCache', 'Roaming', 'Claude', 'claude-code', '2.2', 'y', 'claude.exe');
  try { assert.deepEqual(places('codex', env).slice(1), [now, old]); assert.deepEqual(places('claude', env).slice(2), [store, app]); assert.equal(find('codex', places('codex', env)), path.join(now, 'codex.exe')); } finally { fs.rmSync(dir, { recursive: true }); }
});
test('the result of each change is read by number, and only what the agent really said', () => {
  const items = [{ id: '4', text: 'A' }, { id: '7', text: 'B' }, { id: '9', text: 'C' }];
  assert.deepEqual(parseResult('<result>{"1":"done","2":"check","3":"great"}</result>\n고쳤습니다.', items), { text: '고쳤습니다.', results: { 4: 'done', 7: 'check' } });
  assert.deepEqual(parseResult('고쳤습니다.', items), { text: '고쳤습니다.', results: {} });
  for (const half of ['<', '<resu', '<result>{"1":"do']) assert.equal(parseResult(half, items).text, '');
  assert.deepEqual(parseResult('<result>oops</result>끝', items), { text: '끝', results: {} });
  for (const t of ['없음.\n예: <result>{"1":"done"}</result>', '<result>["no","done"]</result>\n끝']) assert.deepEqual(parseResult(t, items).results, {}, t);
  const twice = mergeList([], [{ id: '9007199254740992', text: 'a', status: 'agreed' }, { id: '9007199254740992', text: 'b', status: 'held' }]); assert.notEqual(twice[0].id, twice[1].id);
  assert.match(workPrompt({ items, lang: 'ko', results: true }), /<result>/); assert.doesNotMatch(workPrompt({ items, lang: 'ko' }), /<result>/);
});
test('a broken mark is dropped, not thrown', () => {
  const image = { width: 9, height: 9 };
  assert.deepEqual(parseAnswer('<ui>{"marks":[null]}</ui>a', image).ui.marks, []); assert.equal(parseAnswer('<ui>null</ui>a', image).speech, 'a');
});
test('the agent hears that a video came along only when one did', () => {
  const image = { width: 9, height: 9 }, ask = (o, clip) => askPrompt({ said: 'x', lang: 'ko', first: true, image: { ...image, clip }, ...o });
  assert.match(ask({ video: true }, true), /attached video/); assert.match(ask({ video: true }, false), /No video this time/); assert.doesNotMatch(ask({}, false), /attached video|No video this time/); assert.match(ask({}, false), /not a video/);
});
test('chats of Orca are marked in the list, those only Orca has are added, and what looks different is left out', () => {
  const { DatabaseSync } = require('node:sqlite'), { list, merge } = require('../src/main/agents/orca'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-'));
  try {
    assert.deepEqual(list(dir), [], 'no Orca');
    const home = path.join(dir, 'agy-sessions', 'aa'), chat = (sessionId, provider, handle, more) => ({ sessionId, provider, providerHandleChain: [{ handle }], location: { executionHostId: 'local', workspaceId: 'w::D:/p::workspace:1' }, conversationName: `n${sessionId}`, updatedAt: 5, options: { model: 'm', effort: 'high' }, ...more });
    fs.mkdirSync(path.join(home, 'conversations'), { recursive: true }); fs.writeFileSync(path.join(home, 'conversations', 'g1.db'), '');
    const db = new DatabaseSync(path.join(dir, 'agent-session-domain.db')); db.exec('create table agent_session_records (session_id text, record_json text)');
    for (const r of [chat('o1', 'claude', { sessionId: 'c1' }), chat('o2', 'antigravity', { nativeId: 'g1' }), chat('o3', 'antigravity', { nativeId: 'gone' }), chat('o4', 'codex', { threadId: 'x' }, { location: { executionHostId: 'ssh' } }), chat('o5', 'new', {}), 'oops']) db.prepare('insert into agent_session_records values (?, ?)').run('', typeof r === 'string' ? r : JSON.stringify(r));
    db.close();
    const chats = list(dir); assert.deepEqual(chats.map((c) => [c.agent, c.id, c.orca, c.cwd, c.home, c.own.model]), [['claude', 'c1', 'o1', 'D:/p', undefined, 'm'], ['agy', 'g1', 'o2', 'D:/p', home, 'm']]);
    assert.deepEqual(merge([{ agent: 'claude', id: 'c1', title: 'old' }, { agent: 'codex', id: 'c1', title: 'k' }], chats).map((s) => [s.agent, s.title, s.orca, s.own?.model]), [['claude', 'no1', 'o1', 'm'], ['codex', 'k', undefined, undefined], ['agy', 'no2', 'o2', 'm']]);
    // A chat that another one had opened for a task is left out, with its session. One that was there before and only got a task is not, nor one whose other chat is gone.
    const od = new DatabaseSync(path.join(dir, 'orchestration.db')); od.exec('create table worker_dispatches (dispatch_id text, effects text); create table dispatch_contexts (id text, creator_orca_session_id text)');
    const task = (id, boss, sessionId, action) => { od.prepare('insert into worker_dispatches values (?, ?)').run(id, JSON.stringify([{ kind: 'worktree', action: 'reused' }, { kind: 'terminal', action, sessionId }])); od.prepare('insert into dispatch_contexts values (?, ?)').run(id, boss); };
    const shown = () => merge([{ agent: 'claude', id: 'c1', title: 'old' }], list(dir)).map((s) => s.id);
    task('d1', 'o2', 'o1', 'reused'); task('d2', 'gone', 'o1', 'created'); assert.deepEqual(shown(), ['c1', 'g1']);
    task('d3', 'o2', 'o1', 'created'); assert.deepEqual(shown(), ['g1']); od.close();
    // While its tab is open in Orca, it can be chosen in the session that opened it.
    const withs = () => merge([{ agent: 'claude', id: 'c1', title: 'old' }], list(dir)).map((s) => [s.id, s.with?.map((w) => [w.agent, w.id, w.orca, w.title])]), tabs = new DatabaseSync(path.join(dir, 'agent-session-domain.db')); assert.deepEqual(withs(), [['g1', undefined]], 'an Orca without that table');
    tabs.exec("create table agent_session_tabs (session_id text, position integer); insert into agent_session_tabs values ('o2', 0)"); assert.deepEqual(withs(), [['g1', undefined]], 'its tab is closed');
    tabs.exec("insert into agent_session_tabs values ('o1', 1)"); tabs.close(); assert.deepEqual(withs(), [['g1', [['claude', 'c1', 'o1', 'no1']]]]);
    const { openSession } = require('../src/main/agents'), made = (own, opts) => { const s = openSession({ agent: 'claude', id: '0425e119-a19d-47c5-a099-61b01df42334', title: '', cwd: '.', ...own }, { shots: '.', ...opts }); return [s.talkModel, s.talkEffort]; };
    const inOrca = { orca: 'o1', own: { model: 'm', effort: 'high' } }; assert.deepEqual([made(inOrca, { model: '', effort: '' }), made(inOrca, { model: '', effort: 'low' }), made(inOrca, { model: 'x', effort: '' })], [['m', 'high'], ['m', 'low'], ['x', '']], 'the model that Orca has for the chat, unless they chose another');
  } finally { fs.rmSync(dir, { recursive: true }); }
});
test('the conversations of the Antigravity app are listed with their folder and never changed', () => {
  const { DatabaseSync } = require('node:sqlite'), { inApp } = require('../src/main/agents/agy'), { pathToFileURL } = require('url'), home = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-')), long = (n) => `${n}`.padEnd(36, '0');
  try {
    assert.deepEqual(inApp(home), [], 'no such app');
    const file = path.join(home, 'conversation_summaries.db'), db = new DatabaseSync(file), at = JSON.stringify([pathToFileURL(home).href]); fs.mkdirSync(path.join(home, 'conversations'));
    db.exec('create table conversation_summaries (conversation_id text, title text, preview text, workspace_uris text, last_modified_time text, app_data_dir text, nesting_depth integer)');
    for (const [id, title, preview, uris, dir = 'antigravity', depth = 0] of [[long('a1'), 'Named', 'x', at], [long('a2'), '', 'first\nwords', ''], [long('a3'), 'far', '', '["vscode-remote://ssh/x"]'], [long('a4'), 'agy', '', at, 'antigravity-cli'], [long('a5'), 'helper', '', at, 'antigravity', 1], [long('a6'), 'gone', '', at]]) {
      db.prepare('insert into conversation_summaries values (?, ?, ?, ?, ?, ?, ?)').run(id, title, preview, uris, '2026-12-19 09:48:58.9590641+00:00', dir, depth); if (title !== 'gone') fs.writeFileSync(path.join(home, 'conversations', `${id}.db`), '');
    }
    db.close(); const was = fs.readFileSync(file);
    assert.deepEqual(inApp(home).map((s) => [s.id, s.title, s.cwd, s.home, s.updated]), [[long('a1'), 'Named', home, home, Date.UTC(2026, 11, 19, 9, 48, 58, 959)], [long('a2'), 'first words', path.join(home, 'scratch'), home, Date.UTC(2026, 11, 19, 9, 48, 58, 959)]]);
    assert.deepEqual(fs.readFileSync(file), was);
  } finally { fs.rmSync(home, { recursive: true }); }
});
test('a chat of Orca counts when it lies where the program itself looks, also after that place was moved', () => {
  const { DatabaseSync } = require('node:sqlite'), { list } = require('../src/main/agents/orca'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-')), was = process.env.CLAUDE_CONFIG_DIR, moved = path.join(dir, 'Moved');
  try {
    const db = new DatabaseSync(path.join(dir, 'agent-session-domain.db')), usual = path.join(os.homedir(), '.claude'); db.exec('create table agent_session_records (record_json text)');
    for (const [id, home] of [['usual', usual], ['moved', moved.toUpperCase()], ['none', '']]) db.prepare('insert into agent_session_records values (?)').run(JSON.stringify({ sessionId: id, provider: 'claude', providerHandleChain: [{ handle: { sessionId: id } }], location: { executionHostId: 'local' }, conversationName: id, accountHome: { path: home } }));
    db.close(); const ids = () => list(dir).map((c) => c.id);
    delete process.env.CLAUDE_CONFIG_DIR; assert.deepEqual(ids(), ['usual', 'none']); process.env.CLAUDE_CONFIG_DIR = moved; assert.deepEqual(ids(), ['moved', 'none']);
  } finally { if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was; fs.rmSync(dir, { recursive: true }); }
});
test('an entry that comes without its number never replaces another one', () => {
  const old = [{ id: '1', text: 'a', status: 'agreed' }, { id: '2', text: 'b', status: 'agreed' }], from = (l) => parseAnswer(`x\n<ui>${JSON.stringify({ list: l })}</ui>`).ui;
  let ui = from([{ text: 'b', status: 'cancelled' }]); assert.equal(ui.broken, true, 'they look at the list before anything starts');
  assert.deepEqual(mergeList(old, ui.list).map((x) => [x.id, x.text, x.status]), [['1', 'a', 'agreed'], ['2', 'b', 'cancelled']]);
  ui = from([{ text: 'no b', status: 'cancelled' }]); assert.deepEqual(mergeList(old, ui.list).map((x) => [x.id, x.text]), [['1', 'a'], ['2', 'b'], ['3', 'no b']]);
  assert.deepEqual(mergeList([], from([{ text: 'a' }, { text: 'a' }]).list).map((x) => x.id), ['1', '2']); assert.equal(from([{ id: 1, text: 'a' }]).broken, false);
});
test('odd numbers of entries, cut lists and values of a wrong kind never do harm', () => {
  const ids = mergeList([], ['999999999', '1000000000', '999999999'].map((id, i) => ({ id, text: String(i), status: 'agreed' }))).map((x) => x.id);
  assert.equal(new Set(ids).size, 3);
  const of = (raw) => parseAnswer(`ok <ui>${JSON.stringify(raw)}</ui>`, { width: 9, height: 9 }).ui, k = { id: 1, text: 'a', status: 'agreed' };
  assert.equal(of({ list: [k] }).broken, false); assert.equal(of({ list: Array.from({ length: 101 }, (_, i) => ({ ...k, id: i })) }).broken, true); assert.equal(of({ list: [{ ...k, text: 'a'.repeat(501) }] }).broken, true);
  const bad = { toString: 1, valueOf: 1 }; assert.deepEqual(of({ list: [{ id: bad, text: bad }], marks: [{ n: bad, x: bad, y: 1, w: 1, h: 1, pic: bad, label: bad }] }), { marks: [], broken: true, list: [] });
});
test('two lists in one message: we cannot know which one counts', () => {
  const one = '<ui>{"list":[{"id":"1","text":"A","status":"agreed"}]}</ui>';
  assert.equal(parseAnswer(`ok ${one}`).ui.broken, false); assert.equal(parseAnswer(`ok ${one} ${one}`).ui.broken, true);
  assert.equal(parseAnswer(`ok ${one.replace('"A"', '"<ui> weg"')}`).ui.broken, false, 'only words about it');
});
