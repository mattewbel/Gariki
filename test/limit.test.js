const test = require('node:test');
const assert = require('node:assert');
const codex = require('../src/main/agents/codex');

const win = (usedPercent, resetsAt, windowDurationMins = 10080) => ({ usedPercent, resetsAt, windowDurationMins });
const room = (r, more = {}) => { codex.server.call = async () => ({ ordinaryUsageAllowed: true, ...more, rateLimits: { primary: null, secondary: null, credits: { hasCredits: false, unlimited: false }, rateLimitReachedType: null, ...r } }); return codex.room(); };

test('what is left of the plan: the fullest window counts, and it is over when Codex says so', async () => {
  assert.deepStrictEqual(await room({ primary: win(20, 100, 300), secondary: win(93, 900) }), { out: false, left: 7, back: 900000, paid: false });
  // Both are used up: nothing works before the later one starts again.
  assert.deepStrictEqual(await room({ primary: win(100, 100, 300), secondary: win(100, 900) }, { ordinaryUsageAllowed: false }), { out: true, left: 0, back: 900000, paid: false });
  // Only the short one: its own time, not that of the week.
  assert.strictEqual((await room({ primary: win(100, 100, 300), secondary: win(40, 900) }, { ordinaryUsageAllowed: false })).back, 100000);
  // Codex still allows it, although the rounded number says 100.
  assert.strictEqual((await room({ primary: win(100, 100) })).out, false);
  // An older Codex does not say whether it allows it.
  assert.strictEqual((await room({ primary: win(100, 100) }, { ordinaryUsageAllowed: undefined })).out, true);
  assert.strictEqual((await room({ primary: win(60, 100), rateLimitReachedType: 'rate_limit_reached' }, { ordinaryUsageAllowed: null })).out, true);
});

test('credits: bought ones are named, an unlimited plan is never used up, and no window at all is no warning', async () => {
  assert.strictEqual((await room({ primary: win(100, 100), credits: { hasCredits: true, unlimited: false } }, { ordinaryUsageAllowed: false })).paid, true);
  assert.deepStrictEqual(await room({ primary: win(100, 100), credits: { hasCredits: true, unlimited: true } }, { ordinaryUsageAllowed: false }), { out: false, left: 100, back: 100000, paid: false });
  assert.deepStrictEqual(await room({ credits: null }), { out: false, left: 100, back: 0, paid: false });
});
