// The guide that lies in the Mac zip: every language is whole and calls the app's buttons by their names.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

test('the Mac guide is whole in every language of the app and names its buttons as the app does', () => {
  const src = path.join(__dirname, '..'), app = vm.createContext({ TEXT: {}, MAC: true }), langs = ['ko', 'en', 'ja', 'es', 'fr', 'de', 'pt'];
  for (const l of [...langs, 'mac']) vm.runInContext(fs.readFileSync(path.join(src, 'src/ui/lang', `${l}.js`), 'utf8'), app);
  const page = fs.readFileSync(path.join(src, 'build/mac-guide.html'), 'utf8'), G = vm.runInNewContext(`(${page.match(/const GUIDE = (\{[^]*?\n\});/)[1]})`);
  assert.deepEqual(Object.keys(G).sort(), Object.keys(app.TEXT).sort());
  const shape = (g) => JSON.stringify(Object.entries(g).map(([k, v]) => [k, Array.isArray(v) ? v.length : 1])), names = (g) => [...JSON.stringify(g).matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1]);
  for (const l of langs) {
    const t = app.TEXT[l]; assert.equal(shape(G[l]), shape(G.ko), l);
    assert.deepEqual(names(G[l]), [t.seeOpen, t.seeAgain, t.micTest, t.monitors, t.end, t.payPc, t.settings, t.tabs[6][1], t.report], l);
  }
});
