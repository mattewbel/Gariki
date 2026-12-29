const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gariki-'));
require.cache[require.resolve('electron')] = { exports: { app: { getPath: () => root } } };
const history = require('../src/main/history');
test.after(() => fs.rmSync(root, { recursive: true }));

test('the history keeps only what the user chose, and what they delete is gone', () => {
  const file = path.join(root, '1-2.png'); fs.writeFileSync(file, 'x');
  const talk = { agent: 'codex', session: 's', cwd: 'D:/p', log: [{ who: 'me', text: '파랗게', item: '1' }], list: [{ id: '1', text: '버튼을 파랗게', status: 'agreed', shot: file }, { id: '2', text: 'b', status: 'cancelled' }] };
  assert.equal(history.keep(undefined, 'off', talk), undefined); assert.equal(history.keep(undefined, 'text', { log: [], list: [] }), undefined); assert.deepEqual(history.list(), []);
  const a = history.keep(undefined, 'text', talk), b = history.keep(undefined, 'photo', talk);
  assert.notEqual(a, b, 'two in the same moment'); assert.equal(history.shot(a, '1'), null); assert.ok(fs.existsSync(history.shot(b, '1')));
  assert.ok(!fs.readFileSync(path.join(root, 'history', a, 'record.json'), 'utf8').includes('1-2.png'));
  fs.rmSync(file); history.keep(b, 'photo', { ...talk, ids: ['1'], outcome: 'here' }); // the talk's own pictures are gone by the time the work is done
  assert.ok(fs.existsSync(history.shot(b, '1'))); assert.deepEqual(history.list().map((x) => [x.title, x.count, x.outcome]), [['버튼을 파랗게', 1, 'here'], ['버튼을 파랗게', 1, undefined]]);
  const second = path.join(root, '2-2.png'), old = history.shot(b, '1'), { writeFileSync } = fs; fs.writeFileSync(second, 'y');
  fs.writeFileSync = (f, ...x) => { writeFileSync(f, ...x); if (String(f).includes('record.json')) throw new Error('ENOSPC'); };
  try { history.keep(b, 'photo', { ...talk, list: [{ ...talk.list[0], shot: second }] }); } finally { fs.writeFileSync = writeFileSync; }
  assert.equal(history.get(b).outcome, 'here', 'a failed save costs nothing'); assert.deepEqual(fs.readdirSync(path.dirname(old)).sort(), ['1-2.png', 'record.json']);
  history.keep(b, 'photo', { ...talk, list: [{ ...talk.list[0], shot: second }] }); assert.ok(!fs.existsSync(old), 'a picture no entry shows any more'); assert.ok(fs.existsSync(history.shot(b, '1')));
  fs.writeFileSync = (f, ...x) => { writeFileSync(f, ...x); if (String(f).includes('record.json')) throw new Error('ENOSPC'); };
  try { const c = history.keep(undefined, 'photo', { ...talk, list: [{ ...talk.list[0], shot: second }] }); assert.equal(c, undefined, 'so that the next call tries again'); history.keep(c, 'photo', { ...talk, list: [{ ...talk.list[0], shot: second }] }); } finally { fs.writeFileSync = writeFileSync; }
  assert.equal(fs.readdirSync(path.join(root, 'history')).length, 2, 'nothing hidden is left of a talk that could not be saved');
  assert.throws(() => history.remove('../x')); history.remove(b); assert.deepEqual(history.list().map((x) => x.id), [a]); history.clear(); assert.ok(!fs.existsSync(path.join(root, 'history')));
});
