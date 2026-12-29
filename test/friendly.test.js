const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// i18n.js is a script for the windows; here it gets just enough of one.
const file = path.join(__dirname, '../src/ui/i18n.js');
const friendly = new Function('document', `${fs.readFileSync(file, 'utf8')}; L = { missing: (a) => 'missing ' + a, tooLong: 'too long', noCredit: 'credit', tooOld: 'old', limit: 'limit', signIn: 'sign in', offline: 'offline' }; return friendly;`)({});

test('what the AIs say about everyday trouble gets words that help, and everything else stays as it is', () => {
  for (const [said, shown] of [
    ['"claude" is not installed.', 'missing Claude Code'],
    ['too-long', 'too long'],
    ['Opus requires usage credits', 'credit'],
    ['Invalid request: unknown variant `thread/queue/add`, expected one of `initialize`', 'old'],
    ["error: unknown option '--permission-prompt-tool'", 'old'],
    ['Error: flags provided but not defined: -app-data-dir', 'old'],
    ['Not logged in · Please run /login', 'sign in'],
    ['API Error: Unable to connect to API (ENOTFOUND)', 'offline'],
    ['stream disconnected before completion: error sending request for url', 'offline'],
    ['Context limit reached · /compact or /clear to continue', 'Context limit reached · /compact or /clear to continue'],
    ['The AI stopped before it answered.', 'The AI stopped before it answered.'],
  ]) assert.strictEqual(friendly(said), shown);
  for (const said of ["You've hit your session limit · resets 1am (Asia/Seoul)", "You've hit your usage limit. Try again at 5:41 PM.", "You've hit your limit · resets 3pm", 'RESOURCE_EXHAUSTED: Individual quota reached.', 'You exceeded your current quota, please check your plan and billing details.', 'Your workspace is out of credits.']) assert.strictEqual(friendly(said), `limit (${said})`); // with the time it starts again
});
