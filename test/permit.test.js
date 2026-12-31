const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
require.cache[require.resolve('electron')] ??= { exports: {} };
const { risky, describe, question, intent, choice, doubts, wantsEnd, say } = require('../src/main/permit');
const { Feedback } = require('../src/main/feedback');
const { parseModels } = require('../src/main/agents/agy');
const { holdWatch, SHORTCUT } = require('../src/main/keys');

test('risky requests: deleting, leaving the project, the network, anything unknown', () => {
  const cwd = 'D:/work/app', c = (detail) => risky({ kind: 'command', detail }, cwd);
  for (const x of ['rm -rf dist', 'npm test && del a.js', 'cat ../secret.txt', 'type C:\\Users\\a\\x', 'cat ~/.ssh/id', 'cat $HOME/x', 'git push', 'git -C . reset --hard', 'node -e "fs.rmSync(1)"', 'python -c "shutil.rmtree(p)"', 'curl http://a', 'powershell -EncodedCommand aa', 'Remove-Item x', 'cat /c/Windows/x', '', 'git pull', 'npm install', 'git fetch', 'echo $(node x)', 'npm test && node -e 1', 'find . -exec x', 'npm run migrate', 'node migrate.js', 'echo ok > a.txt', 'needs network access']) assert.equal(c(x), true, x);
  for (const x of ['npm test', 'git status', 'git diff --stat', 'grep -n "a/b" src', 'cat D:/work/app/x.js', 'powershell.exe -Command "Get-Content src/a.js"', 'ls 2>/dev/null', 'npm test 2>&1 | tail -5', 'npm run build', 'node --version', 'bash -lc "npm test"']) assert.equal(c(x), false, x);
  assert.equal(risky({ kind: 'read', detail: 'C:/other/a' }, cwd), true);
  assert.equal(risky({ kind: 'read', detail: 'D:/work/app-2/a' }, cwd), true);
  assert.equal(risky({ kind: 'edit', detail: 'src/a.js' }, cwd), false);
  assert.equal(risky({ kind: 'tool', detail: 'mcp' }, cwd), true);
  assert.equal(risky({ kind: 'search', detail: 'x' }, cwd), false);
});
test('code in brackets needs a click, brackets in quotes do not', () => {
  const c = (detail) => risky({ kind: 'command', detail }, 'D:/work/app');
  for (const x of ["ls | where { Set-Content a.txt x }", "ls | where {[IO.File]::WriteAllText('a','b')}", 'echo (Set-Content a.txt x)', 'cat (New-Item a.txt)', 'powershell -Command "echo (ni a)"', 'powershell -Command "echo a" (ni b) "c"', 'powershell.exe -NoProfile -NonInteractive -Command echo "(1+2)"', "pwsh -c echo '(ni a)'", 'powershell.exe -NoProfile -Command echo ".\\" "(1+2)"', 'powershell.exe -Command "echo "\'(1+2)\'" end"', '"echo a" (ni b) "c"', `echo '"' (ni a) '"'`, 'echo "\\" (ni a) "\\"', 'echo \u201c\'\u201d (ni a) \u201c\'\u201d', 'echo "x\u201d (ni a) \u201cy"', 'echo \'x\u2019 (ni a) \u2018y\'']) assert.equal(c(x), true, x);
  for (const x of ['grep -n "open(" src/a.js', "rg 'a{2}' src", 'git log --grep "fix (a)"', 'rg "we\u2019re (not)" src', 'powershell -Command "rg \\"open(\\" src"', 'powershell -Command rg "a b" src', 'bash -lc \'rg "open(" src\'', 'bash -lc "rg -F \'don\u2019t\' src"', 'npm test -- -t "adds (two)"']) assert.equal(c(x), false, x);
  assert.equal(c('pwsh -Command Get-Content "\'D:\\work\\app Backup\\config.txt\'"'), true, 'a folder next to the project');
});
test('files with passwords and keys are asked about, samples and ordinary files are not', (t) => {
  const cwd = 'D:/work/app', does = say('ko').does, r = (detail, kind = 'read') => risky({ kind, detail }, cwd);
  for (const x of ['.env', 'D:/work/app/apps/web/.env.local', 'D:\\work\\app\\.ENV', 'prod.env', '.env.production', '.env.qa', '.env.secrets', 'keys/server.pem', 'keys/server.PEM', 'keys/rsa_key.p8', '.netrc', 'keys/server.pem.', 'keys/server.pem ', '.env::$DATA', 'id_ed25519', 'id_ed25519_sk']) { assert.equal(r(x), true, x); assert.equal(describe({ kind: 'read', detail: x }, cwd, 'ko'), does.secret, x); }
  for (const x of ['.env.example', '.env.sample', '.env.local.example', 'env.js', 'src/environment.ts', 'id_ed25519.pub', 'keys.js', '.envrc.md']) assert.equal(r(x), false, x);
  assert.equal(r('cat .env', 'command'), false, 'commands come after the approval only');
  const ask = question({ kind: 'read', detail: `D:/work/app/${'long-folder/'.repeat(8)}.env` }, true, 'ko', does.secret); assert.ok(ask.includes('.env') && ask.includes(does.secret), ask); assert.ok(question({ kind: 'read', detail: `${'a'.repeat(90)}.pem` }, true, 'ko', does.secret).includes(does.secret)); assert.ok(!question({ kind: 'read', detail: 'a.js' }, true, 'ko', does.outside).includes(does.outside));
  assert.equal(r('.env', 'edit'), false, 'writing a value into it tells the AI nothing');
  const { secretsIn } = require('../src/main/agents/agy'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gariki-')); t.after(() => fs.rmSync(dir, { recursive: true }));
  for (const f of ['.env', '.env.example', 'apps/web/.env.local', '.vercel/.env.production.local', 'node_modules/x/.env', '.git/x.key']) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), ''); }
  assert.deepEqual(secretsIn(dir).sort(), ['.env', '.vercel/.env.production.local', 'apps/web/.env.local'].map((f) => path.join(dir, f)).sort()); assert.deepEqual(secretsIn(path.join(dir, 'gone')), []);
});
test('Claude Code: a search leaves the files with passwords out; one inside such a file is asked about', async () => {
  const { Session } = require('../src/main/agents/claude'), s = new Session({ id: '0425e119-a19d-47c5-a099-61b01df42334', cwd: 'D:/work/app', title: '' }, { shots: '.' }), asked = [], sent = [];
  s.proc = { stdin: { write: (l) => sent.push(JSON.parse(l)) } }; s.ask({ text: 'x', images: [] }, { onApproval: async (w) => { asked.push(w.detail); return false; } }); await tick(); sent.length = 0;
  const want = async (tool_name, input, more) => { await s._control({ request_id: '1', request: { subtype: 'can_use_tool', tool_name, input, ...more } }); await tick(); return sent.pop().response.response; };
  const all = await want('Grep', { pattern: 'KEY', glob: '*.{js,ts}' }); assert.equal(all.behavior, 'allow'); assert.match(all.updatedInput.glob, /^\*\.\{js,ts\} !\*\.\[eE\]\[nN\]\[vV\] /);
  assert.equal((await want('Grep', { pattern: 'KEY', path: 'D:/work/app/src' })).behavior, 'allow'); assert.equal((await want('Read', { file_path: 'D:/work/app/.env.example' })).behavior, 'allow'); assert.deepEqual(asked, []);
  assert.equal((await want('Grep', { pattern: 'KEY', path: '.env' })).behavior, 'deny'); assert.equal((await want('Read', { file_path: 'D:/work/app/.env' })).behavior, 'deny'); assert.equal((await want('Grep', { pattern: 'KEY', path: 'C:/other' })).behavior, 'deny');
  assert.deepEqual(asked, ['.env', 'D:/work/app/.env', 'C:/other']); assert.equal((await want('Edit', { file_path: 'D:/work/app/a.js' })).behavior, 'deny'); assert.equal(asked.length, 3);
  assert.equal((await want('Grep', { pattern: 'KEY', path: 'src' }, { decision_reason_rule_source: 'flagSettings' })).behavior, 'allow'); assert.equal((await want('Grep', { pattern: 'KEY', path: 'src' }, { decision_reason_rule_source: 'userSettings' })).behavior, 'deny', 'their own rule asks'); assert.equal(asked.length, 4);
});
test('Antigravity: after a "no" it is asked once more for an answer, but not while it gets ready', async () => {
  const { Session } = require('../src/main/agents/agy'), s = new Session({ id: '', title: 't', cwd: '.' }, { shots: '.' }), sent = []; let silent = true;
  s.acp = { proc: {}, req: async (m, p) => { sent.push(p.prompt.at(-1).text); if (silent) s.turn.denied = true; else s.turn.text = 'ok'; silent = false; return { stopReason: 'end_turn' }; }, close: async () => {} };
  assert.equal((await s.ask({ text: 'x', images: [] }, { onText: () => {} })).text, 'ok'); assert.equal(sent.length, 2); assert.match(sent[1], /declined/);
  silent = true; await s.ask({ text: 'ready?', images: [] }, {}); assert.equal(sent.length, 3);
  let no = 2; s.acp.req = async (m, p) => { sent.push(p.prompt.at(-1).text); if (no-- > 0) s.turn.denied = true; else s.turn.text = 'ok'; return { stopReason: 'end_turn' }; };
  assert.equal((await s.ask({ text: 'two files', images: [] }, { onText: () => {} })).text, 'ok', 'two files, two times no'); assert.match(sent.at(-1), /no more tools/);
});
test('which sessions work without asking', async (c) => {
  const { Session } = require('../src/main/agents/claude'), s = new Session({ id: '0425e119-a19d-47c5-a099-61b01df42334', cwd: '.', title: '' }, { shots: '.' });
  for (const [mode, un] of [['bypassPermissions', true], ['auto', true], ['default', false], ['acceptEdits', false], [undefined, false]]) { s.mode = mode; assert.equal(s.unasked, un, mode); }
  const { server, own } = require('../src/main/agents/codex'), { call } = server; c.after(() => { server.call = call; });
  for (const [approvalPolicy, type, un] of [['never', 'dangerFullAccess', true], ['never', 'workspaceWrite', true], ['never', 'readOnly', false], ['on-request', 'dangerFullAccess', false]]) { server.call = async () => ({ thread: { id: 'x' }, approvalPolicy, sandbox: { type } }); assert.equal((await own({ id: 'x' })).unasked, un, `${approvalPolicy} ${type}`); }
});
test('short spoken answers, and nothing else, are taken as an answer', () => {
  const want = { allow: ['허용', '네, 허용해 줘.', 'Allow it'], deny: ['거부', '허용하지 마', '아니, 안 돼', "Don't allow"], end: ['피드백 끝.', '이제 피드백 끝낼게요', 'End the feedback', '작업 시작하자', '이제 작업 들어가자'], yes: ['응', '네 끝내줘', 'Yes please'], no: ['아니요 아직', '계속할게', 'not yet'], null: ['아니 그거 말고 버튼', '허용 버튼을 파랗게', '이게 안 돼서 그래', '피드백 끝 버튼을 파랗게', '작업 시작 버튼', '작업 시작 화면'] };
  for (const [k, list] of Object.entries(want)) for (const t of list) assert.equal(String(intent(t)), k, t);
  assert.ok(wantsEnd('제목을 굵게 해줘. 피드백 끝.')); assert.ok(!wantsEnd('피드백 끝 버튼을 파랗게'));
});

test('a command is explained by everything it does, and never called harmless when we cannot tell', () => {
  const does = say('ko').does, c = (detail) => describe({ kind: 'command', detail }, 'D:/work/app', 'ko');
  for (const [k, list] of Object.entries({ look: ['git status', 'cat src/a.js | head -5', 'powershell.exe -Command "Get-Content a.js"'], check: ['npm test', 'cd src && npm run build'], remove: ['rm -rf dist', 'git clean -fd'], install: ['npm install x', 'pip install y'], send: ['git push'], undo: ['git -C . reset --hard'], stop: ['taskkill /F /IM a.exe'], unknown: ['node migrate.js', 'npm test && node x.js', 'echo ok > a.txt'], })) for (const x of list) assert.equal(c(x), does[k], x);
  assert.equal(c('cat ../secret.txt'), `${does.outside} ${does.look}`); assert.equal(c('cp a.txt ../b.txt'), `${does.outside} ${does.unknown}`);
  for (const t of ['sort -o a.js a.js', 'sort a.js | uniq - b.js', 'tree -o a.txt', "sed -n 'w b.js' a.js", 'sed -n 1,5p -i a.js', 'git diff --output=a.js', 'git grep -Ocalc x', 'rg --pre calc x', 'npx eslint --fix .', 'npx prettier -w .']) { assert.equal(c(t), does.unknown, t); assert.ok(risky({ kind: 'command', detail: t }, 'D:/work/app'), t); }
  for (const t of ['sort a.js | uniq -c', "sed -n '1,5p' a.js", 'grep -io x a.js', 'git log --oneline', 'npx eslint .']) assert.ok(!risky({ kind: 'command', detail: t }, 'D:/work/app'), t);
  for (const t of ['git clean -fd && powershell -Command "Get-Content a"', 'rm a; bash -c "ls"']) { assert.equal(c(t), does.remove, t); assert.ok(risky({ kind: 'command', detail: t }, 'D:/work/app'), t); }
  assert.equal(c('"C:\\Program Files\\PowerShell\\7\\pwsh.exe" -NoProfile -Command "Get-Content a.js"'), does.look);
  assert.equal(c('cat ~/.ssh/id_rsa'), `${does.outside} ${does.look}`);
  assert.equal(c('npm test && rm -rf dist && curl http://a'), `${does.remove} ${does.net}`);
  assert.equal(describe({ kind: 'edit', detail: 'C:/other/a' }, 'D:/work/app', 'ko'), does.outside); assert.equal(describe({ kind: 'search', detail: 'x' }, 'D:/a', 'ko'), '');
  assert.deepEqual(Object.keys(say('en').does), Object.keys(does));
});
test('the pen comes only when the key is held alone, and goes when it is let go', () => {
  const keys = new Set(), told = []; let t = 1; const look = holdWatch('Control', (on) => told.push(on), (vk) => keys.has(vk), () => t), at = (ms) => { t += ms; look(); };
  keys.add(0x11).add(0xa2); at(0); at(60); assert.deepEqual(told, [], 'a short press'); at(60); at(200); assert.deepEqual(told, [true]);
  keys.clear(); at(30); assert.deepEqual(told, [true, false]);
  keys.add(0x11).add(0xa2); at(0); keys.add(0x43); at(100); keys.delete(0x43); at(400); assert.deepEqual(told, [true, false], 'Ctrl+C'); keys.clear(); at(30);
  keys.add(0x11).add(1); at(0); at(400); assert.deepEqual(told, [true, false], 'Ctrl+click');
  keys.delete(1); at(30); at(120); assert.deepEqual(told, [true, false, true], 'the next click of the same press is for the pen'); keys.add(1); at(30); assert.equal(told.length, 3, 'drawing'); keys.clear(); at(30); assert.equal(told.at(-1), false);
});
test('a shortcut needs two of Ctrl, Alt and Shift', () => {
  for (const k of ['Control+Alt+D', 'Control+Shift+F9', 'Alt+Shift+1']) assert.ok(SHORTCUT.test(k), k);
  for (const k of ['Control+C', 'Shift+A', 'D', 'Control+Alt+', 'Control+Alt+F25']) assert.ok(!SHORTCUT.test(k), k);
});

const tick = () => new Promise((r) => setTimeout(r, 15));
function talk(ask) {
  const seen = [], asked = [], agent = { ask: async (q, cb) => { asked.push(q.text); return ask(cb, q); }, interrupt: () => {}, work: async ({ text }) => ({ text }), close: async () => {} };
  const f = new Feedback({ agent, targets: [{}], dir: os.tmpdir(), lang: 'ko', ui: new Proxy({}, { get: (_t, k) => (...a) => { seen.push([k, ...a]); } }) });
  f.sharing = false; f.cwd = 'D:/work/app';
  return { f, seen, asked, of: (k) => seen.filter((x) => x[0] === k) };
}
test('a spoken yes allows a search, never a risky request', async () => {
  const got = [], t = talk(async (cb) => { got.push(await cb.onApproval({ kind: 'search', detail: 'x' })); got.push(await cb.onApproval({ kind: 'read', detail: 'C:/a' })); return { text: 'ok' }; });
  t.f.say(null, '찾아봐'); await tick();
  t.f.say(null, '허용'); await tick();
  assert.deepEqual(got, [true]);
  t.f.say(null, '허용'); await tick();
  assert.deepEqual(got, [true], 'still waiting for a click');
  t.f.permit(-1, true); await tick(); assert.deepEqual(got, [true], 'a click for another request');
  t.f.permit(t.of('permit').at(-1)[1].id, true); await t.f.running;
  assert.deepEqual(got, [true, true]); assert.equal(t.asked.length, 1);
});
test('closing the talk answers an open permission with no', async () => {
  let got; const t = talk(async (cb) => { got = await cb.onApproval({ kind: 'search', detail: 'x' }); return { text: '', interrupted: true }; });
  t.f.say(null, '찾아봐'); await tick(); t.f.pause(); await t.f.running;
  assert.equal(got, false);
});
test('only clear words choose between the list and starting at once', () => {
  const want = {
    work: ['바로 작업하자', '아니 그냥 바로 작업 시작해줘', '작업 시작하자', '바로 해줘', '바로요', '네 바로 작업에 들어가 주세요', '목록은 안 봐도 돼 바로 작업해', '목록 말고 바로 작업', '진행해 줘', 'start right away'],
    list: ['목록 보여줘', '최종 목록 먼저 보여 주세요', '보여줘', '아니 목록 볼래', '목록 먼저', 'show me the list'],
    null: ['응', '네', '음', '바로 작업하지 말고', '작업하지 마', '아직 시작하지 마', '나중에 바로 작업하자', '바로 옆 버튼을 파랗게', '목록 글자를 크게 해줘', '작업 시작 버튼', '시작 화면', "don't start now", '바로?', '작업 시작해요?', 'start now?'],
  };
  for (const [k, list] of Object.entries(want)) for (const t of list) assert.equal(String(choice(t)), k, t);
});
test('words against starting are noticed, whatever the agent made of them', () => {
  for (const t of ['그걸로 가 볼까?', '아직은 아닌 것 같아', '작업하지 말자', 'not yet, wait']) assert.ok(doubts(t), t);
  for (const t of ['좋아 그렇게 가자', '그걸로 해 줘', 'go ahead']) assert.ok(!doubts(t), t);
});
const END = (end) => `네.\n<ui>{"marks":[],"list":[],"end":${JSON.stringify(end)}}</ui>`;
test('"end feedback" asks which way, and only a clear answer goes on', async () => {
  const t = talk(async () => ({ text: 'ok' })); t.f.list = [{ id: '1', text: 'A', status: 'agreed' }];
  t.f.say(null, '피드백 끝'); assert.equal(t.of('finish').length, 0); assert.equal(t.of('tell').length, 1);
  t.f.say(null, '응'); assert.equal(t.of('finish').length, 0, 'yes chooses neither'); assert.equal(t.of('tell').length, 2);
  t.f.say(null, '아니'); t.f.say(null, '바로 작업하자'); await t.f.running;
  assert.equal(t.of('finish').length, 0, 'said later it is not an answer to our question');
  t.f.say(null, '제목을 굵게. 피드백 끝.'); await t.f.running; await tick(); t.f.say(null, '목록 보여줘');
  assert.deepEqual(t.of('finish'), [['finish', false]]); assert.equal(t.asked.length, 2);
});
test('work starts at once only when it was agreed and chosen', async () => {
  for (const [status, now] of [['agreed', true], ['asking', false]]) {
    const t = talk(async () => ({ text: 'ok' })); t.f.list = [{ id: '1', text: 'A', status }];
    t.f.say(null, '작업 시작하자'); t.f.say(null, '바로 작업하자'); assert.deepEqual(t.of('finish'), [['finish', now]], status);
  }
});
test('the agent hears that the user wants to end, in any words; its own "work" never starts anything unasked', async () => {
  const answers = [END(true), END('work'), END(true), END('work')], t = talk(async () => ({ text: answers.shift() })); t.f.list = [{ id: '1', text: 'A', status: 'agreed' }];
  t.f.say(null, '음 오케이 일단 여기까지 할까'); await t.f.running; assert.equal(t.of('tell').length, 1); assert.doesNotMatch(t.asked[0], /has just asked/);
  t.f.say(null, '글쎄 그걸로 가 볼까'); await t.f.running; assert.match(t.asked[1], /has just asked/); assert.deepEqual(t.of('finish'), [['finish', false]], 'only the agent took this for a start: they look at the list');
  const u = talk(async () => ({ text: END('work') })); u.f.list = t.f.list;
  u.f.say(null, '이제 해 볼까'); await u.f.running; assert.equal(u.of('finish').length, 0); assert.equal(u.of('tell').length, 1);
});
test('what to say goes out before the list has arrived, and once', async () => {
  const seen = [], t = talk(async (cb) => {
    cb.onActivity({ type: 'webSearch' }); cb.onText('네, 굵게'); seen.push(t.of('answer').length);
    cb.onText('네, 굵게 할게요.\n<ui>{"ma'); seen.push(t.of('answer').length, t.of('list').length);
    const text = '네, 굵게 할게요.\n<ui>{"marks":[],"list":[{"id":2,"text":"B","status":"agreed"}]}</ui>'; cb.onText(text); return { text };
  });
  t.f.list = [{ id: '1', text: 'A', status: 'held' }]; t.f.say(null, '굵게'); await t.f.running;
  assert.deepEqual(seen, [0, 1, 0]); assert.deepEqual(t.of('answer'), [['answer', null, '네, 굵게 할게요.', []]]);
  assert.deepEqual(t.f.list.map((x) => x.id + x.status), ['1held', '2agreed'], 'entries it leaves out stay');
  assert.deepEqual(t.of('busy').map((x) => x[1]), ['think', 'search', 'answer', false]);
});
test('in the window of one entry only that entry can change', async () => {
  const t = talk(async () => ({ text: '<ui>{"marks":[],"list":[{"id":1,"text":"A!","status":"agreed"},{"id":2,"text":"B!","status":"cancelled"},{"id":3,"text":"new","status":"agreed"}]}</ui>네' }));
  t.f.list = [{ id: '1', text: 'A', status: 'agreed', shot: 'a.png' }, { id: '2', text: 'B', status: 'agreed' }];
  t.f.say(null, '더 크게', '1'); await t.f.running;
  assert.deepEqual(t.f.list, [{ id: '1', text: 'A!', status: 'agreed', shot: 'a.png' }, { id: '2', text: 'B', status: 'agreed' }]);
  const sent = []; t.f.agent.handOver = async (q) => { sent.push(q.images); return {}; };
  t.f.sharing = true; t.f.from.set('a.png', { target: t.f.targets[0], marks: true }); await t.f.handOver(['1']); t.f.sharing = false; await t.f.handOver(['1']); assert.deepEqual(sent, [['a.png'], []], 'no picture goes out while sharing is off');
  assert.deepEqual(t.f.log.map((e) => [e.who, e.item]), [['me', '1'], ['ai', '1']]);
});
test('a postponed entry the user ticks is worked on, a cancelled one never', async () => {
  const t = talk(); t.f.list = [{ id: '1', text: 'HELD', status: 'held' }, { id: '2', text: 'GONE', status: 'cancelled' }];
  const { text } = await t.f.work(['1', '2'], {}, {}); assert.match(text, /HELD/); assert.doesNotMatch(text, /GONE/);
});
test('agy models', () => {
  const m = parseModels('gemini-4-neon-high\tGemini Neon (High)\ngemini-4-neon-low\tGemini Neon (Low)\nplain\tPlain\n');
  assert.deepEqual(m, [{ id: 'gemini-4-neon', name: 'Gemini Neon', efforts: ['low', 'high'] }, { id: 'plain', name: 'Plain', efforts: [] }]);
});
test('a late yes for one request does not allow the next', async () => {
  const got = [], t = talk(async (cb) => { for (const q of ['a', 'b']) got.push(await cb.onApproval({ kind: 'search', detail: q })); return { text: 'ok' }; });
  t.f.say(null, '찾아봐'); await tick(); t.f.permit(t.of('permit').at(-1)[1].id, true); await tick();
  t.f.say(null, '허용'); await tick(); assert.deepEqual(got, [true]);
  t.f.settled = 0; const now = t.of('permit').at(-1)[1].id;
  t.f.say(null, '허용', null, now - 1); await tick(); assert.deepEqual(got, [true], 'spoken while the first card was open');
  t.f.say(null, '허용', null, now); await t.f.running; assert.deepEqual(got, [true, true]);
});
test('words about two entries are asked one after the other', async () => {
  const t = talk(async () => { await tick(); return { text: 'ok' }; }); t.f.list = [{ id: '1', text: 'A', status: 'agreed' }, { id: '2', text: 'B', status: 'agreed' }];
  t.f.say(null, '크게', '1'); t.f.say(null, '흰색', '2'); await t.f.running;
  assert.equal(t.asked.length, 2); assert.match(t.asked[0], /only entry 1\.[^]*크게$/); assert.match(t.asked[1], /only entry 2\.[^]*said: 흰색$/);
});
test('stop pressed before the agent has started stops the work', async () => {
  const t = talk(); let release; t.f.running = new Promise((r) => { release = r; }); t.f.agent.work = async (_o, cb) => ({ interrupted: cb.cancelled() });
  const w = t.f.work([], {}, {}); t.f.stop(); release(); assert.equal((await w).interrupted, true);
});
test('an error with one entry does not swallow what was said about the next', async () => {
  let n = 0; const t = talk(async () => { await tick(); if (!n++) throw new Error('x'); return { text: 'ok' }; }); t.f.list = [{ id: '1', text: 'A', status: 'agreed' }, { id: '2', text: 'B', status: 'agreed' }];
  t.f.say('a', '크게', '1'); t.f.say('b', '흰색', '2'); await t.f.running;
  assert.equal(t.asked.length, 2); assert.equal(t.of('error').length, 1); assert.deepEqual(t.of('answer').map((x) => x[1]), ['b']);
});
test('taking the end back, a list that changed since we asked, and a lost request never start work', async () => {
  const A = [{ id: '1', text: 'A', status: 'agreed' }], list = (l, end) => `네.\n<ui>${JSON.stringify({ marks: [], list: l, end })}</ui>`;
  let go; const t = talk(() => new Promise((r) => { go = r; })); t.f.list = A;
  t.f.say(null, '피드백 끝'); t.f.say(null, '글쎄 그걸로 가 볼까'); await tick(); t.f.say(null, '아니요 아직'); go({ text: list([], 'work') }); await t.f.running; await tick();
  assert.equal(t.of('finish').length, 0, 'taken back'); assert.equal(t.of('tell').length, 2, 'and not asked again');
  for (const [l, now] of [[[{ id: '2', text: 'B', status: 'agreed' }], false], [[{ id: '1', text: 'A!', status: 'agreed' }], false], [[], true]]) {
    const u = talk(async () => ({ text: list(l, 'work') })); u.f.list = A; u.f.say(null, '피드백 끝'); u.f.say(null, '글쎄 그걸로 가 볼까'); u.f.say(null, '바로 작업해'); await u.f.running; await tick();
    assert.deepEqual(u.of('finish'), [['finish', now]], JSON.stringify(l));
  }
  const v = talk(async () => { throw new Error('gone'); }); v.f.list = A; v.f.say(null, '1번은 취소해 줘. 피드백 끝.'); await v.f.running; await tick();
  assert.equal(v.of('error').length, 1); assert.equal(v.of('tell').length, 0, 'does not go on to the end');
  const w = talk(async (cb) => ({ text: String(await cb.onApproval({ kind: 'edit', detail: 'D:/work/app/a.js' })) })); w.f.say(null, '고쳐'); await w.f.running; assert.equal(w.of('permit').length, 0, 'no edits while we talk');
});
test('the arrow is drawn where the mouse was in the picture; a mark made meanwhile waits for the next question; stopping takes a picture back', async (c) => {
  const capture = require('../src/main/capture'), at = [], image = { resize: () => ({ toBitmap: () => [1] }) }; let go;
  c.mock.method(capture, 'grab', async () => ({ image, display: { bounds: {} }, rect: { x: 500, y: 200, width: 100, height: 100 }, width: 200, height: 200 })); c.mock.method(capture, 'locate', () => ({ display: { id: 1, bounds: {} } }));
  const t = talk(() => new Promise((r) => { go = r; })); t.f.sharing = true; t.f.dir = require('fs').mkdtempSync(require('path').join(os.tmpdir(), 'pt-'));
  t.f.ui = new Proxy(t.f.ui, { get: (o, k) => (k === 'compose' ? async (v, p) => { at.push([v.id, p]); return { png: Buffer.from('x'), marks: !p }; } : o[k]) });
  t.f.point = { x: 550, y: 230 }; t.f.say(null, '이거'); await tick(); assert.deepEqual(at[0][1], { x: 100, y: 60 });
  go({ text: 'ok' }); await t.f.running;
  const first = await t.f.stroke(null, '1'); t.f.say(null, '여기'); await tick(); const second = await t.f.stroke(null, '1'); assert.notEqual(second, first, 'same view, but that picture is on its way');
  go({ text: 'ok' }); await t.f.running; assert.deepEqual(t.f.views.map((v) => v.id), [second]);
  t.f.say(null, '저기'); await tick(); const n = t.asked.length; t.f.share(false); t.f.share(true); assert.equal(t.f.views.length, 0); go({ text: '', interrupted: true }); await tick();
  assert.equal(t.asked.length, n + 1, 'asked again with a new picture'); go({ text: 'ok' }); await t.f.running; require('fs').rmSync(t.f.dir, { recursive: true });
});

test('Orca: finds the open chat of a session, sends once, and says so when it cannot know', async () => {
  const env = require('../src/main/agents/env'), said = []; let answers = [];
  env.output = async (name, args) => { said.push([name, ...args]); const a = answers.shift(); if (a instanceof Error) throw a; return typeof a === 'string' ? a : JSON.stringify(a); };
  const orca = require('../src/main/agents/orca'), own = 'orca_session_id:3540ecf3-47c3-4876-b825-81bf5d6b3595';
  const refusal = { ok: false, error: { code: 'agent_provider_id', message: `abc is the agent's own conversation id, not its Orca session ID. Address it as ${own}.` } }, shown = (kind, n) => ({ ok: true, result: { kind, places: Array(n).fill({}) } });
  answers = [refusal, shown('chat', 1)]; assert.equal(await orca.find('abc'), own); assert.deepEqual(said, [['orca', 'agent', 'show', 'abc', '--json'], ['orca', 'agent', 'show', own, '--json']]);
  for (const a of [[refusal, shown('chat', 0)], [refusal, shown('terminal', 1)], [{ ok: false, error: { code: 'agent_unknown', message: own } }], [{ ok: false, error: { code: 'runtime_unavailable', message: '' } }], [new Error('"orca" is not installed.')], ['no json']]) { answers = a; assert.equal(await orca.find('abc'), null); }
  const took = (delivery) => ({ ok: true, result: { status: 'accepted', receipt: { delivery } } }), no = (code, data) => ({ ok: false, error: { code, message: code, data } });
  answers = [took('admitted_submitted')]; assert.equal(await orca.send(own, 'a\nb'), 'started'); assert.deepEqual(said.at(-1), ['orca', 'agent', 'send', own, 'a\nb', '--json']);
  answers = [took('admitted_queued')]; assert.equal(await orca.send(own, 'x'), 'waiting');
  for (const a of [no('runtime_timeout'), no('operation_unknown'), no('runtime_unavailable', { orchestrationRequestId: 'r' }), new Error('orca gave no answer.'), '']) { answers = [a, a, a, a]; await assert.rejects(orca.send(own, 'x'), /^Error: unsure$/); }
  answers = [no('runtime_unavailable', { orchestrationRequestId: 'r7' }), took('admitted_queued')]; assert.equal(await orca.send(own, 'y'), 'waiting');
  assert.deepEqual(said.at(-1), ['orca', 'agent', 'send', own, 'y', '--retry-request', 'r7', '--json'], 'asks about the first one, never sends a second');
  const cut = no('operation_unknown', { orchestrationRequestId: 'r8' }), sends = () => said.filter((x) => x[4] === 'z').map((x) => x[6] || 'new');
  answers = [cut, cut, cut, cut]; const mine = {}; await assert.rejects(orca.send(own, 'z', mine), /unsure/); answers = [took('admitted_queued')]; assert.equal(await orca.send(own, 'z', mine), 'waiting');
  assert.deepEqual(sends(), ['new', 'r8', 'r8', 'r8', 'r8'], 'the user sends the same list again: still the same number');
  answers = [cut, cut, cut, cut]; await assert.rejects(orca.send(own, 'z', mine), /unsure/); answers = [no('retry_not_replayable'), took('admitted_submitted')]; assert.equal(await orca.send(own, 'z', mine), 'started'); assert.equal(sends().at(-1), 'new', 'no receipt: once more');
  answers = [cut, cut, cut, cut]; await assert.rejects(orca.send(own, 'z', mine), /unsure/); answers = [took('admitted_submitted')]; await orca.send(own, 'z', {}); assert.equal(sends().at(-1), 'new', 'the same words approved in another feedback are new work');
  for (const a of [no('runtime_unavailable'), no('agent_unavailable'), new Error('spawn ENAMETOOLONG')]) { answers = [a]; await assert.rejects(orca.send(own, 'x'), (e) => e.message !== 'unsure'); }
});
test('a list for Orca goes there with the places of its pictures, and the talk can go on when Orca refuses', async () => {
  const t = talk(); t.f.list = [{ id: '1', text: 'Bigger title', status: 'agreed', shot: 'a.png' }, { id: '2', text: 'Not this', status: 'held' }];
  let closed = 0; t.f.agent.close = async () => { closed++; }; t.f.agent.handOver = async () => assert.fail('the Codex app must not get it too'); t.f.sharing = true; t.f.from.set('a.png', { target: t.f.targets[0], marks: true });
  const sent = [], r = await t.f.handOver(['1'], null, async (x) => { sent.push(x); return 'waiting'; });
  assert.equal(r.handed, 'waiting'); assert.deepEqual(r.files, ['a.png']); assert.equal(sent.length, 1); assert.match(sent[0], /a\.png[^]*1\. Bigger title/); assert.doesNotMatch(sent[0], /Not this/);
  await assert.rejects(t.f.handOver(['1'], null, async () => { throw new Error('no'); })); assert.equal(closed, 0);
});
test('"start now" said while a "cancel that" is still being answered waits for the changed list', async () => {
  let go; const A = { id: '1', text: 'A', status: 'agreed' }, t = talk(() => new Promise((r, no) => { go = { r, no }; }));
  const say3 = async () => { t.f.list = [A, { id: '2', text: 'B', status: 'agreed' }]; t.f.say(null, '피드백 끝'); t.f.say(null, '1번은 취소해'); await tick(); t.f.ending = { open: true, list: new Map([['1', 'A'], ['2', 'B']]) }; t.f.say(null, '바로 작업해'); await tick(); };
  await say3(); assert.equal(t.of('finish').length, 0, 'not before the answer');
  go.r({ text: '네.\n<ui>{"marks":[],"list":[{"id":1,"text":"A","status":"cancelled"}]}</ui>' }); await t.f.running; await tick();
  assert.deepEqual(t.of('finish'), [['finish', true]]); assert.equal(t.f.list[0].status, 'cancelled');
  await say3(); go.no(new Error('gone')); await tick(); assert.deepEqual(t.of('finish').at(-1), ['finish', false], 'no answer: they look at the list first');
});
test('the last words before the end button still reach the list, and are reported when they do not', async () => {
  let go; const t = talk(() => new Promise((r, no) => { go = { r, no }; })); t.f.list = [{ id: '1', text: 'A', status: 'agreed' }];
  t.f.say(null, '1번은 취소해'); await tick(); const last = t.f.wrapUp(); assert.ok(last);
  go.r({ text: '네.\n<ui>{"marks":[],"list":[{"id":1,"text":"A","status":"cancelled"}],"end":"work"}</ui>' }); await last;
  assert.equal(t.f.list[0].status, 'cancelled'); assert.ok(!t.f.lost); assert.equal(t.of('finish').length + t.of('tell').length, 0, 'and nothing else happens');
  await t.f.resume(); t.f.say(null, '크게'); await tick(); const again = t.f.wrapUp(); go.no(new Error('gone')); await again; assert.ok(t.f.lost);
  await t.f.resume(); assert.equal(t.f.wrapUp(), null, 'nothing was being answered');
});
test('settings: the web, the list instead of a question, pictures only with marks', async (c) => {
  for (const [web, want] of [['allow', true], ['off', false]]) {
    let got; const t = talk(async (cb) => { got = [await cb.onApproval({ kind: 'search', detail: 'x' }), web === 'allow' ? await cb.onApproval({ kind: 'edit', detail: 'D:/work/app/a' }) : false]; return { text: 'ok' }; });
    t.f.set = { web }; t.f.say(null, '찾아봐'); await t.f.running; assert.deepEqual(got, [want, false]); assert.equal(t.of('permit').length, 0);
  }
  const l = talk(async () => ({ text: 'ok' })); l.f.set = { finish: 'list' }; l.f.say(null, '피드백 끝'); assert.deepEqual(l.of('finish'), [['finish', false]]);
  const capture = require('../src/main/capture'), grab = c.mock.method(capture, 'grab', async () => null), m = talk(async () => ({ text: 'ok' }));
  m.f.sharing = true; m.f.set = { shots: 'marked' }; m.f.say(null, '이거'); await m.f.running; assert.equal(grab.mock.callCount(), 0); assert.match(m.asked[0], /marked nothing/);
});
test('marks for two entries go with the words about their own entry', async (c) => {
  const capture = require('../src/main/capture'), image = { resize: () => ({ toBitmap: () => [1] }) }, sent = [];
  c.mock.method(capture, 'grab', async () => ({ image, display: { bounds: {} }, rect: { x: 0, y: 0, width: 100, height: 100 }, width: 100, height: 100 })); c.mock.method(capture, 'locate', () => ({ display: { id: 1, bounds: {} } }));
  const t = talk(async (_cb, q) => { sent.push(q.images.length); return { text: 'ok' }; }); t.f.sharing = true; t.f.dir = require('fs').mkdtempSync(require('path').join(os.tmpdir(), 'pt-'));
  const used = []; t.f.ui = new Proxy(t.f.ui, { get: (o, k) => (k === 'compose' ? async (v) => { used.push(v.id); return { png: Buffer.from('x'), marks: true }; } : o[k]) });
  t.f.list = [{ id: '1', text: 'A', status: 'agreed' }, { id: '2', text: 'B', status: 'agreed' }];
  const a = await t.f.stroke('1', '1'), b = await t.f.stroke('2', '1'); assert.notEqual(a, b, 'the same screen, but a picture for each');
  t.f.say(null, '크게', '1', 0, [a]); t.f.say(null, '흰색', '2', 0, [b]); await t.f.running;
  assert.deepEqual(used, [a, b]); assert.deepEqual(sent, [1, 1]); require('fs').rmSync(t.f.dir, { recursive: true });
});
test('several screens: every one goes along, what was marked as it was then; one they took away is not sent any more', async (c) => {
  const capture = require('../src/main/capture'), image = { resize: () => ({ toBitmap: () => [1] }) }, seen = [], display = (t) => ({ id: +t.displayId, bounds: { x: 100 * (t.displayId - 1), y: 0, width: 100, height: 100 } });
  c.mock.method(capture, 'grab', async (t) => ({ image, display: display(t), rect: display(t).bounds, width: 200, height: 200 })); c.mock.method(capture, 'locate', (t) => ({ display: display(t), rect: display(t).bounds }));
  let answer = 'ok'; const t = talk(async (_cb, q) => { seen.push(q); return { text: answer }; }); t.f.sharing = true; t.f.dir = require('fs').mkdtempSync(require('path').join(os.tmpdir(), 'pt-'));
  const drawn = new Set(); t.f.ui = new Proxy(t.f.ui, { get: (o, k) => (k === 'compose' ? async (v) => ({ png: Buffer.from('x'), marks: drawn.has(v.id) }) : o[k]) });
  const [A, B, C] = ['1', '2', '3'].map((displayId) => ({ displayId, name: `Screen ${displayId}` })); t.f.targets = [A, B];
  drawn.add(await t.f.stroke(null, '2', { x: 5, y: 5 })); answer = '네.\n<ui>{"marks":[{"n":1,"pic":1,"x":20,"y":20,"w":40,"h":40},{"n":2,"pic":2,"x":20,"y":20,"w":40,"h":40}],"list":[{"id":1,"text":"크게","status":"agreed"}]}</ui>';
  t.f.say(null, '이거 크게', null, 0, null, false, false, [{ n: 1, x: 10, y: 10, w: 20, h: 20, on: '1' }]); await t.f.running;
  assert.equal(seen[0].images.length, 2); assert.match(seen[0].text, /1\. "Screen 1", 200x200 px\.\n2\. "Screen 2", 200x200 px\. It contains the user's pen marks/); assert.match(seen[0].text, /Frame 1 is now at x 20, y 20, 40 wide and 40 high on image 1\./);
  assert.deepEqual(t.of('marks')[0][1].map((m) => [m.n, m.on, m.x, m.w]), [[1, '1', 10, 20], [2, '2', 10, 20]], 'each on its own display'); assert.equal(t.f.list[0].shot, seen[0].images[1], 'the entry keeps the picture they marked');
  drawn.add(await t.f.stroke(null, '1', { x: 5, y: 5 })); const { stops } = t.f; assert.equal(t.f.show([A, B, C]).length, 0); assert.equal(t.f.stops, stops, 'one more takes nothing back');
  assert.equal(t.f.show([B]).length, 1); assert.equal(t.f.stops, stops + 1); assert.equal(t.f.views.length, 0);
  t.f.say(null, '저것도'); await t.f.running; assert.equal(seen[1].images.length, 1); assert.match(seen[1].text, /just changed what they show you\. From now on you see: "Screen 2"/); assert.match(seen[1].text, /Last image: 200x200/);
  t.f.say(null, '그것도'); await t.f.running; assert.doesNotMatch(seen[2].text, /just changed/); require('fs').rmSync(t.f.dir, { recursive: true });
});
test('a question is never the go-ahead, whatever words are in it', () => {
  for (const t of ['목록 말고 바로 작업해요?', '바로 작업해?', 'start now?', '바로 작업해요?!', 'Start now?!']) assert.equal(choice(t), null, t);
  assert.equal(choice('목록 볼래?'), 'list'); assert.equal(choice('목록 말고 바로 작업해'), 'work');
});
test('an answer that was cut off never starts the work: the "cancel that" before it may be missing', async () => {
  for (const text of ['', '네, 취소할', '네.\n<ui>{"marks":[],"list":[{"id":1,', '네.\n<ui>{"list":[{"id":1,"status":"cancelled"}]}</ui>', '네.\n<ui>{"end":"work"}</ui>']) {
    let go; const t = talk(() => new Promise((r) => { go = r; })); t.f.list = [{ id: '1', text: 'A', status: 'agreed' }];
    t.f.ending = { open: true, list: new Map([['1', 'A']]) }; t.f.say(null, '1번은 취소해'); await tick();
    t.f.running && (t.f.turn.ending = { open: true, list: new Map([['1', 'A']]) }); t.f.say(null, '바로 작업해'); go({ text }); await t.f.running; await tick();
    assert.deepEqual(t.of('finish').at(-1), ['finish', false], text);
    await t.f.resume(); t.f.say(null, '1번은 취소해'); await tick(); const last = t.f.wrapUp(); go({ text }); await last; assert.ok(t.f.lost, 'and after the end button they are told');
  }
});
test('"end feedback" ends at once when no question belongs to it, even while the AI is still answering', async () => {
  const t = talk(() => new Promise(() => {})); t.f.set = { finish: 'list' };
  t.f.say(null, '크게'); await tick(); t.f.say(null, '피드백 끝'); assert.deepEqual(t.of('finish'), [['finish', false]]);
});
test('a picture that is still being taken when the feedback ends goes nowhere', async () => {
  const capture = require('../src/main/capture'); let shot; const sent = [], t = talk((_cb, q) => { sent.push(q.images); return { text: '네.\n<ui>{"marks":[],"list":[]}</ui>' }; });
  t.f.sharing = true; const { grab } = capture; capture.grab = () => new Promise((r) => { shot = r; });
  try { t.f.say(null, '이거 크게'); await tick(); const last = t.f.wrapUp(); shot({ image: {}, width: 1, height: 1 }); await last; assert.deepEqual(sent, [[]]); assert.equal(t.of('compose').length, 0); } finally { capture.grab = grab; }
});
test('Codex: the late start and answer of a question we gave up do not become the next one\'s', async () => {
  const { server, Session } = require('../src/main/agents/codex'), s = new Session({ id: 'c', cwd: '.', title: '' }); s.id = 'c';
  const starts = [], calls = [], { call } = server; server.call = (m, p) => { calls.push([m, p.turnId]); return m === 'turn/start' ? new Promise((r) => { starts.push((id) => r({ turn: { id } })); }) : Promise.resolve({}); };
  const answer = (id, text) => { server.emit('item/completed', { threadId: 'c', turnId: id, item: { type: 'agentMessage', text } }); server.emit('turn/completed', { threadId: 'c', turn: { id, status: 'completed' } }); };
  try {
    const a = s.ask({ text: 'A', images: [] }); s.turn.giveUp(); assert.equal((await a).interrupted, true);
    const b = s.ask({ text: 'B', images: [] }); starts[0]('t1'); answer('t1', 'old'); starts[1]('t2'); await tick(); answer('t2', 'new');
    assert.deepEqual(await b, { text: 'new', interrupted: false });
    s.id = 'copy'; calls.length = 0; const w = s.ask({ text: 'W', images: [] }); s.turn.giveUp(); await w; s.id = 'c'; starts[2]('t9'); await tick();
    const late = s.ask({ text: 'X', images: [] }); s.id = 'c'; const closing = s.close(); starts[3]('t8'); await tick(); server.emit('turn/completed', { threadId: 'c', turn: { id: 't8', status: 'interrupted' } }); await closing; assert.equal((await late).interrupted, true, 'closed while it was still answering');
    const c = s.ask({ text: 'C', images: [] }); s.interrupt(); starts[4]('t3'); await tick(); assert.deepEqual(calls.at(-1), ['turn/interrupt', 't3'], 'stopped before it had a name');
    server.emit('turn/completed', { threadId: 'c', turn: { id: 't3', status: 'interrupted' } }); assert.equal((await c).interrupted, true);
  } finally { server.call = call; }
});
test('after the end button no new picture is taken, but the last words still count', async () => {
  const capture = require('../src/main/capture'); let shot, grabs = 0; const sent = [], t = talk((_cb, q) => { sent.push(q.images); return { text: '네.\n<ui>{"marks":[],"list":[]}</ui>' }; });
  t.f.sharing = true; const { grab } = capture; capture.grab = () => { grabs++; return new Promise((r) => { shot = r; }); };
  try {
    t.f.say(null, '이거 크게'); await tick(); t.f.shut = true; shot({ image: {}, width: 1, height: 1 }); await t.f.running; assert.deepEqual(sent, [[]], 'one that was being taken goes nowhere');
    t.f.say(null, '아니 작게'); await t.f.running; assert.equal(grabs, 1); assert.equal(sent.length, 2);
  } finally { capture.grab = grab; }
});
test('"start now" and "but not that one" in one turn never start the work', async () => {
  const t = talk(async () => ({ text: '네.\n<ui>{"marks":[],"list":[{"id":2,"text":"B","status":"cancelled"}]}</ui>' }));
  t.f.list = [{ id: '1', text: 'A', status: 'agreed' }, { id: '2', text: 'B', status: 'agreed' }]; t.f.ending = { open: true, list: new Map([['1', 'A'], ['2', 'B']]) };
  t.f.say(null, '바로 작업해 줘', '1', 0, undefined, true); t.f.say(null, 'B는 취소해 줘', '2'); await t.f.running;
  assert.equal(t.of('finish').length, 0); assert.equal(t.f.list[1].status, 'cancelled');
});
test('Claude: a picture that cannot be read fails before anything that may edit is started', async () => {
  const { Session } = require('../src/main/agents/claude'), s = new Session({ id: '0425e119-a19d-47c5-a099-61b01df42334', cwd: '.', title: '' }, { shots: '.' }); let started = 0; s._launch = async () => { started++; };
  await assert.rejects(s.work({ text: 'x', images: ['no-such.png'] }, {}), /ENOENT/); assert.equal(started, 0);
});
test('"start now" shows the list first whenever something they said may be missing from it', async () => {
  const A = { id: '1', text: 'A', status: 'agreed' }, B = { id: '2', text: 'B', status: 'agreed' }, make = (text) => { const t = talk(async () => ({ text })); t.f.list = [A, B]; return t; }, last = (t) => t.of('finish').at(-1);
  // A cancellation we could not read, with the end in the same words; then we ask, and they say start.
  let t = make('네.\n<ui>{"list":[{"id":2,"status":"cancelled"}],"end":true}</ui>');
  t.f.say(null, 'B는 취소해 줘. 이제 끝.'); await t.f.running; await tick(); t.f.say(null, '바로 작업해 줘'); assert.deepEqual(last(t), ['finish', false]); assert.ok(t.f.lost);
  // One turn: words about an entry, and "start".
  t = make('네.\n<ui>{"list":[],"end":"list"}</ui>'); const open = () => ({ open: true, list: new Map([['1', 'A'], ['2', 'B']]) }); t.f.ending = open();
  t.f.say(null, '아직 시작하지 말고 목록 먼저 보여줘', '2', 0, undefined, true); t.f.say(null, '바로 작업해 줘'); await t.f.running; await tick(); assert.deepEqual(last(t), ['finish', false]);
  // The button was pressed while "start now, no wait" was still being recognised.
  t = make(''); t.f.ending = open(); t.f.shut = true; t.f.say(null, '바로 작업해 줘'); assert.deepEqual(last(t), ['finish', false]);
  t = make(''); assert.equal(t.f.picks('바로 작업해 줘'), false, 'nobody asked'); t.f.ending = open(); assert.equal(t.f.picks('바로 작업해 줘'), true); assert.equal(t.f.picks('바로 작업에 들어갈까요'), false, 'our own question'); t.f.say(null, '바로 작업해 줘'); assert.deepEqual(last(t), ['finish', true], 'and without any of that it starts');
});

test('every language says who sums up the session', () => {
  for (const l of ['ko', 'en', 'ja', 'es', 'fr', 'de', 'pt']) assert.match(say(l).tidy('Codex'), /Codex/);
});
test('while the agent sums up a long conversation new words wait, and then both are asked together', async () => {
  const cbs = [], ends = [], t = talk((cb) => new Promise((r) => { cbs.push(cb); ends.push(r); })); let stops = 0;
  t.f.agent.interrupt = () => { stops++; ends.at(-1)({ text: '', interrupted: true }); };
  t.f.say(null, '크게'); await tick(); cbs[0].onActivity({ type: 'tidy' }); assert.equal(t.of('busy').at(-1)[1], 'tidy');
  t.f.say(null, '왜 답이 없어'); await tick(); assert.equal(stops, 0, 'stopped now it would begin again');
  cbs[0].onActivity({ type: 'reasoning' }); await tick(); assert.equal(stops, 1); assert.match(t.asked[1], /said: 크게\n왜 답이 없어$/);
  ends[1]({ text: 'ok' }); await t.f.running;
});
test('an AI that stops by itself is an error, and "start now" then shows the list first', async () => {
  const t = talk(async () => ({ text: '', interrupted: true })); t.f.list = [{ id: '1', text: 'A', status: 'agreed' }];
  t.f.ending = { open: true, list: new Map([['1', 'A']]) };
  t.f.say(null, '1번은 취소해 줘'); t.f.say(null, '바로 작업해 줘'); await t.f.running; await tick();
  assert.equal(t.of('error').length, 1); assert.deepEqual(t.of('finish').at(-1), ['finish', false]); assert.ok(t.f.lost);
});
test('no word about summing up after the answer failed', async (c) => {
  c.mock.timers.enable({ apis: ['setTimeout'] });
  const t = talk(async (cb) => { cb.onActivity({ type: 'tidy' }); throw new Error('gone'); });
  t.f.say(null, '크게'); await t.f.running; c.mock.timers.tick(2000);
  assert.equal(t.of('error').length, 1); assert.equal(t.of('tell').length, 0);
});
test('short answers in the other languages', () => {
  const { words } = require('../src/main/words');
  for (const [lang, { hear }] of Object.entries(words)) for (const kind in hear || {}) {
    if (kind === 'allow' || kind === 'deny' || kind === 'yes' || kind === 'no' || kind === 'end') for (const w of hear[kind]) assert.equal(intent(w, lang), kind, `${lang} ${w}`);
    if (kind === 'list' || kind === 'work') for (const w of hear[kind]) { assert.equal(choice(w, lang), kind, `${lang} ${w}`); assert.notEqual(choice(`${w}?`, lang), 'work', `${lang} ${w}?`); }
  }
  for (const [lang, text, kind] of [
    ['pt', 'Não aprovo.', 'allow'], ['pt', 'Não, autorizo não', 'allow'], ['es', 'No, permitir no', 'allow'], ['fr', 'Non, je n’autorise pas', 'allow'], ['de', 'Nein, nicht erlauben', 'allow'], ['ja', '許可しないで', 'allow'], ['de', 'Ich erlaube es nicht', 'allow'],
    ['es', 'No empieces el trabajo', 'end'], ['fr', 'Ne lance pas le travail', 'end'], ['pt', 'Não começa agora', 'end'], ['de', 'Noch nicht die Arbeit starten', 'end'], ['ja', '作業を始めないで', 'end'],
  ]) { assert.notEqual(intent(text, lang), kind, text); assert.notEqual(choice(text, lang), 'work', text); }
  for (const [lang, text, kind] of [['pt', 'Sim, pode autorizar.', 'allow'], ['es', '¡Sí, claro!', 'yes'], ['fr', 'Oui, d’accord.', 'yes'], ['de', 'Ja, bitte.', 'yes'], ['ja', 'はい、許可します。', 'allow'], ['fr', 'Non, ne pas autoriser.', 'deny'], ['es', 'No, no lo permitas.', 'deny'], ['de', 'Das war’s!', 'end'], ['fr', 'C’est tout, merci.', 'end'], ['ja', '以上です。', 'end']]) assert.equal(intent(text, lang), kind, text);
  assert.equal(choice('Commencez le travail tout de suite s’il vous plaît.', 'fr'), 'work'); assert.equal(choice('先にリストを見せてください。', 'ja'), 'list');
  assert.ok(doubts('Fang erst später an', 'de')); assert.ok(doubts('まだ始めないで', 'ja')); assert.ok(!doubts('Starte die Arbeit', 'de'));
  assert.ok(wantsEnd('Hazlo azul. Eso es todo.', 'es')); assert.ok(wantsEnd('青にしてください。以上です。', 'ja')); assert.ok(!wantsEnd('Mach es blau.', 'de'));
});
test('a question is no permission and no start, and long texts are read at once', () => {
  for (const [lang, t] of [['ko', '허용?'], ['en', 'Allow it?'], ['ja', '許可していい？'], ['es', '¿Lo permito?'], ['es', '¿Lo permito'], ['fr', 'J’autorise ?'], ['de', 'Erlauben?'], ['pt', 'Pode autorizar?']]) assert.notEqual(intent(t, lang), 'allow', t);
  assert.notEqual(choice('¿Aplica los cambios', 'es'), 'work');
  const at = Date.now(); for (const lang of ['es', 'fr', 'de', 'pt', 'ja']) for (const w of ['Sí, ', 'claro sí claro ', 'ok ', 'はい', 'ja bitte ']) for (const n of [6, 15, 200]) { const t = `${w.repeat(n)}pero no`; intent(t, lang); choice(t, lang); wantsEnd(t, lang); }
  assert.ok(Date.now() - at < 500);
});
test('words against starting are noticed in every language', () => {
  for (const [lang, t] of [['ko', '작업 시작하지는 마세요'], ['ko', '시작하지 말아 줘'], ['en', 'Never start the work'], ['en', 'You shouldn’t start'], ['ja', '作業は進めないで'], ['es', 'Ni se te ocurra empezar'], ['fr', 'Ne commence rien'], ['de', 'Nein, auf keinen Fall anfangen'], ['pt', 'De jeito nenhum']]) assert.ok(doubts(t, lang), t);
  for (const t of ['No-go now.', 'No start, please.', 'Start now. No, wait.']) assert.notEqual(choice(t, 'en'), 'work', t);
  for (const [lang, t] of [['ko', '아니 그냥 바로 작업해 줘'], ['en', 'Just start now'], ['en', 'Okay, start the work please']]) { assert.equal(choice(t, lang), 'work', t); }
});
test('words that were cut off in the middle show the list and never start the work', () => {
  const ready = () => { const t = talk(() => new Promise(() => {})); t.f.list = [{ id: '1', text: 'A', status: 'agreed' }]; t.f.ending = { open: true, list: new Map([['1', 'A']]) }; return t; };
  let t = ready(); t.f.say(null, '바로 작업해 줘', undefined, 0, undefined, false, true); assert.deepEqual(t.of('finish'), [['finish', false]]); assert.ok(t.f.lost, 'and they are told why');
  t = ready(); t.f.say(null, '바로 작업해 줘', undefined, 0, undefined, false, false); assert.deepEqual(t.of('finish'), [['finish', true]]);
});
test('Gradle runs whatever a project calls a task, so only checks and builds go without a click', () => {
  const c = (detail) => risky({ kind: 'command', detail }, 'D:/work/app');
  for (const ok of ['gradlew.bat test', './gradlew :app:assembleDebug --offline', '.\\gradlew build', './gradlew lintDebug testDebugUnitTest']) assert.equal(c(ok), false, ok);
  for (const no of ['gradlew.bat clean', './gradlew clean build', './gradlew installDebug', './gradlew uninstallAll', './gradlew publish', './gradlew', './gradlew -Pdrop=1 test']) assert.equal(c(no), true, no);
});
test('Codex: work that does not listen to "stop" ends with its program, a question does not', async (ctx) => {
  const { server, Session } = require('../src/main/agents/codex'), s = new Session({ id: 'c', cwd: '.', title: '' }), { call, stop } = server; let stopped = 0;
  server.stop = () => { stopped++; }; server.call = (m) => Promise.resolve({ turn: { id: 't' }, thread: { id: 'c' }, model: 'm', sandbox: { type: 'readOnly' } });
  ctx.mock.timers.enable({ apis: ['setTimeout'] }); const soon = () => new Promise((r) => setImmediate(r));
  try {
    s.id = 'c'; const a = s.ask({ text: 'A', images: [] }); await soon(); s.interrupt(); await soon(); ctx.mock.timers.tick(5001); assert.equal((await a).interrupted, true); assert.equal(stopped, 0);
    s.original = 'c'; const w = s.work({ text: 'W' }, { onApproval: () => true }); for (let i = 0; i < 5; i++) await soon(); s.interrupt(); await soon(); ctx.mock.timers.tick(5001); assert.equal((await w).interrupted, true); assert.equal(stopped, 1);
  } finally { Object.assign(server, { call, stop }); }
});
test('an AI that does not say how it is signed in may cost money', async () => {
  const claude = require('../src/main/agents/claude'), env = require('../src/main/agents/env'), { account } = claude, { billed } = require('../src/main/agents');
  try { env.find('claude'); } catch { return; } // it is asked only where it is installed
  try { for (const [a, want] of [[{ signedIn: undefined, plan: false }, 'maybe-billed'], [{ signedIn: true, plan: false }, 'billed'], [{ signedIn: true, plan: true }, ''], [{ signedIn: false, plan: false }, '']]) { claude.account = async () => a; assert.equal(await billed('claude'), want); } } finally { claude.account = account; }
});
test('words that were cut off never allow anything; the user is asked again', async () => {
  let got; const t = talk(async (cb) => { got = await cb.onApproval({ kind: 'search', detail: 'x' }); return { text: 'ok' }; });
  t.f.say(null, '찾아봐'); await tick(); const asked = t.of('tell').length, { id } = t.f.asking;
  t.f.say(null, '허용', null, id, null, false, true); assert.ok(t.f.asking, 'still open'); assert.equal(t.of('tell').length, asked + 1);
  t.f.say(null, '허용', null, id); await t.f.running; assert.equal(got, true);
});
test('"start now" shows the list first when something became a question since we asked', () => {
  const A = { id: '1', text: 'A', status: 'agreed' }, B = { id: '2', text: 'B', status: 'agreed' }, Q = { id: '3', text: 'Q', status: 'asking' };
  for (const [then, now] of [[[A, B, Q], true], [[A, { ...B, status: 'asking' }, Q], false], [[A, B, Q, { ...Q, id: '4' }], false], [[A, { ...B, status: 'cancelled' }, Q], true]]) {
    const t = talk(async () => ({ text: 'ok' })); t.f.list = [A, B, Q]; t.f.say(null, '피드백 끝'); t.f.list = then; t.f.say(null, '바로 작업하자'); assert.deepEqual(t.of('finish'), [['finish', now]], JSON.stringify(then));
  }
});
test('the last message of an answer decides about the list, not one in between', async () => {
  const ui = (status) => `네.\n<ui>${JSON.stringify({ marks: [], list: [{ id: '1', text: 'A', status }] })}</ui>`;
  const t = talk(async (cb) => { cb.onText(ui('agreed')); return { text: ui('cancelled') }; }); t.f.list = [{ id: '1', text: 'A', status: 'agreed' }];
  t.f.say(null, 'A는 빼 줘'); await t.f.running; assert.equal(t.f.list[0].status, 'cancelled'); assert.equal(t.of('answer').length, 1, 'said once');
});
test('pictures only with marks: a moved frame brings the screen it lies on, no other; and nothing is named while nothing is shared', async (c) => {
  const capture = require('../src/main/capture'), taken = [], display = (t) => ({ id: +t.displayId, bounds: { x: 100 * (t.displayId - 1), y: 0, width: 100, height: 100 } });
  c.mock.method(capture, 'grab', async (t) => { taken.push(t.name); return null; }); c.mock.method(capture, 'locate', (t) => ({ display: display(t), rect: display(t).bounds }));
  const [A, B] = ['1', '2'].map((displayId) => ({ displayId, name: `Secret ${displayId}` })), t = talk(async () => ({ text: 'ok' })); t.f.targets = [A, B]; t.f.set = { shots: 'marked' }; t.f.sharing = true;
  t.f.say(null, '여기', null, 0, null, false, false, [{ n: 1, x: 10, y: 10, w: 20, h: 20, on: '2' }]); await t.f.running; assert.deepEqual(taken, ['Secret 2']);
  t.f.share(false); t.f.show([A]); t.f.say(null, '그럼'); await t.f.running; assert.doesNotMatch(t.asked.at(-1), /Secret/);
  t.f.share(true); t.f.say(null, '이제'); await t.f.running; assert.match(t.asked.at(-1), /Secret 1/, 'told once it is shared');
});
test('an agent that had to begin anew gets the rules again', async () => {
  const t = talk(async () => ({ text: 'ok' })); let anew = false; t.f.agent.again = async () => anew;
  t.f.say(null, '하나'); await t.f.running; t.f.say(null, '둘'); await t.f.running; anew = true; t.f.say(null, '셋'); await t.f.running;
  assert.ok(t.asked[1].length < t.asked[0].length / 2); assert.ok(t.asked[2].length > t.asked[0].length / 2);
});
test('Codex: after its program ended the talk goes on in a new copy of the same chat', async (c) => {
  const { server, Session } = require('../src/main/agents/codex'), { call, start, proc } = server, s = new Session({ id: 'chat', cwd: '.', title: '' }); let n = 0; const forks = [];
  c.after(() => Object.assign(server, { call, start, proc }));
  server.start = async () => { server.proc ??= { n: ++n }; }; server.call = async (m, p) => { if (m === 'thread/fork' && p.sandbox) forks.push(p.threadId); /* the one without limits only looks how the chat is set */ return m === 'config/read' ? { config: {} } : { thread: { id: `copy${forks.length}` }, model: 'm' }; };
  await s.open(); assert.equal(await s.again(), false); server.proc = null; assert.equal(await s.again(), true); assert.equal(s.id, 'copy2'); assert.deepEqual(forks, ['chat', 'chat']); assert.equal(await s.again(), false);
});
test('Codex: a change is judged by its files; without them the user is asked', async (c) => {
  const { server, Session } = require('../src/main/agents/codex'), { call } = server, s = new Session({ id: 'x', cwd: 'D:/work/app', title: '' }), asked = []; c.after(() => { server.call = call; });
  server.call = async (m) => (m === 'turn/start' ? { turn: { id: 't' } } : { thread: { id: 'x' }, model: 'm', cwd: 'D:/work/app', sandbox: { type: 'readOnly' } }); s.id = s.original = 'x';
  const w = s.work({ text: 'W' }, { onApproval: (x) => { asked.push(x); return true; } }); await tick();
  server.emit('item/started', { threadId: 'x', turnId: 't', item: { type: 'fileChange', id: 'f1', changes: [{ path: 'D:/work/app/a.js' }, { path: 'D:/other/b.js' }] } });
  const ask = (itemId) => server.onRequest.get('x')('item/fileChange/requestApproval', { itemId, reason: 'to write the change' });
  await ask('f1'); await ask('f2'); server.emit('turn/completed', { threadId: 'x', turn: { id: 't', status: 'completed' } }); await w;
  assert.deepEqual(asked.map((x) => x.detail), ['D:/other/b.js', '']); assert.ok(asked.every((x) => risky(x, 'D:/work/app')));
});
test('a place in quotes may have spaces; big letters hide nothing', () => {
  const cwd = 'C:\\Users\\Kim Lee\\my app';
  for (const c of ['type "C:\\Users\\Kim Lee\\my app\\a.txt"', "cat 'C:/Users/Kim Lee/my app/src/a b.js'"]) assert.equal(risky({ kind: 'command', detail: c }, cwd), false, c);
  for (const c of ['type "C:\\Users\\Kim Lee\\other app\\a.txt"', 'type "C:\\Users\\Kim Lee\\my app\\..\\x.txt"', 'cat "a b" "C:\\Users\\Kim Lee\\my app\\a;C:\\Windows\\x"', 'cat "~/x y"', 'ESLINT --FIX .', 'PRETTIER -W .', 'SORT -O a.js a.js']) assert.equal(risky({ kind: 'command', detail: c }, cwd), true, c);
});
test('words the voice took itself because nothing more came are heard, but allow and start nothing', async () => {
  let got; const t = talk(async (cb) => { got = await cb.onApproval({ kind: 'command', detail: 'npm test' }); return { text: 'ok' }; });
  t.f.say(null, '시험해 줘'); await new Promise((r) => setTimeout(r, 20));
  t.f.say(null, '허용', null, t.f.asking.id, null, false, 'late'); assert.ok(t.f.asking, 'still open'); t.f.say(null, '허용', null, t.f.asking.id); await t.f.running; assert.equal(got, true);
  const e = talk(async () => ({ text: 'ok' })); e.f.list = [{ id: '1', text: 'A', status: 'agreed' }];
  e.f.say(null, '피드백 끝'); e.f.say(null, '바로 작업하자', null, 0, null, false, 'late'); assert.deepEqual(e.of('finish'), [['finish', false]]); assert.ok(!e.f.look && !e.f.lost, 'nothing is missing');
});
test('an entry that only an earlier message of the answer had does not stay; what was there before does', async () => {
  const ui = (list) => `네.\n<ui>${JSON.stringify({ marks: [], list })}</ui>`, A = { id: '1', text: 'A', status: 'agreed' }, B = { id: '2', text: 'B', status: 'agreed' };
  const t = talk(async (cb) => { cb.onText(ui([B])); return { text: ui([]) }; }); t.f.list = [A];
  t.f.say(null, 'B도'); await t.f.running; assert.deepEqual(t.f.list.map((x) => x.id), ['1']);
});
test('they skip the wait while the agent begins anew: nothing is asked any more', async () => {
  let on; const t = talk(async () => ({ text: 'ok' })); t.f.agent.again = () => new Promise((r) => { on = r; });
  t.f.say(null, '이거'); await new Promise((r) => setTimeout(r, 20)); t.f.pause(); on(true); await t.f.running; assert.equal(t.asked.length, 0);
});
test('a way out of the project through a link, or up again in the middle of a path, needs a click', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gariki-')), inside = path.join(dir, 'project'), out = path.join(dir, 'other');
  fs.mkdirSync(inside); fs.mkdirSync(out); fs.symlinkSync(out, path.join(inside, 'link'), 'junction');
  try {
    assert.equal(risky({ kind: 'edit', detail: path.join(inside, 'link', 'new.js') }, inside), true); assert.equal(risky({ kind: 'edit', detail: path.join(inside, 'src', 'new.js') }, inside), false);
    fs.mkdirSync(path.join(inside, 'src')); fs.symlinkSync(path.join(dir, 'gone'), path.join(inside, 'dead'), 'junction');
    for (const c of ['cat src/../../other/x', 'cat link/notes.txt', 'cat "link/my notes.txt"', 'rg --file=link/x a', 'cat dead/x']) assert.equal(risky({ kind: 'command', detail: c }, inside), true, c);
    for (const c of ['cat src/x...js', 'cat src/../README.md', 'rg -F "src/../README.md" .', 'git diff main..dev', 'npm run test:unit', 'ls src/*.js']) assert.equal(risky({ kind: 'command', detail: c }, inside), false, c);
    assert.equal(risky({ kind: 'edit', detail: path.join(inside, 'src', 'x.js'), unsure: true }, inside), true, 'not every place is known');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('what an earlier message of the answer took back stays taken back, and a broken off answer changes nothing', async () => {
  const ui = (list) => `네.\n<ui>${JSON.stringify({ marks: [], list })}</ui>`, A = { id: '1', text: 'A', status: 'agreed' }, B = { id: '2', text: 'B', status: 'agreed' };
  const t = talk(async (cb) => { cb.onText(ui([{ ...A, status: 'cancelled' }])); return { text: ui([]) }; }); t.f.list = [A, B];
  t.f.say(null, 'A는 빼 줘'); await t.f.running; assert.deepEqual(t.f.list.map((x) => x.status), ['cancelled', 'agreed']);
  const e = talk(async (cb) => { cb.onText(ui([B])); throw new Error('gone'); }); e.f.list = [A]; e.f.say(null, 'B도'); await e.f.running; assert.deepEqual(e.f.list, [A]); assert.deepEqual(e.of('list').at(-1), ['list', [A]]);
});
test('they correct themselves while the agent begins anew: it is asked once, with both', async () => {
  let on; const t = talk(async () => ({ text: 'ok' })); t.f.agent.again = () => (on ? null : new Promise((r) => { on = r; }));
  t.f.say(null, '빨간색으로'); await tick(); t.f.say(null, '아니, 파란색으로'); on(true); await t.f.running; assert.equal(t.asked.length, 1); assert.match(t.asked[0], /빨간색으로[^]*파란색으로/);
});
