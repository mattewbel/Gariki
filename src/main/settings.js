const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');
const { words } = require('./words');

// me, ai: how each side talks, 'voice' | 'chat'. captions: also show the words while the AI speaks. models: per agent, '' = what the session used.
// mic: '' = the Windows default. hold: the key that gives the pen while it is held, '' = none. talk: 'auto' = the AI answers when the user pauses, 'turn' = when they say so.
// bar: the toolbar lies ('h') or stands ('v'). barAt: per shape, where the user put it, as a share of the screen. see: what Antigravity gets, 'photo' | 'video'.
// last: the session and the screens of the last feedback. spent: how long plan calls have lasted so far, and how many percent of the weekly Codex limit went in that time.
// length, asks, note: how the AI talks, see protocol.js. finish: 'ask' = asks aloud how to end, 'list' = always shows the list. micOn: listen from the start.
// mouth: who reads the answers in a call on the plan, 'pc' = the voice of this PC | 'plan'.
// speed, pause: the voice of this PC, and how many seconds of silence end a sentence there. quiet: minutes until a silent call ends.
// penColor (a name or '#rrggbb'), penWidth, penTool, autoList: the overlay. noticeSeen: for which 'agent/voice' they read what leaves this PC. manySeen: they read that several screens use more. mouse: tell the AI where the mouse is. shots: 'always' | 'marked' = only with pen marks. shotSize: long edge in pixels. history: what stays on this PC of a conversation, 'off' | 'text' | 'photo'.
// Per agent: hide = not in the list; efforts = for the talk; workModels, workEfforts = for work done here ('' = what the session uses); places = 'app' | 'here'.
// orca: send to a chat that is open there. web: 'ask' | 'allow' | 'off' while we talk. permits: 'ask' | 'risky' = what work done here has to ask about.
// notify: 'all' | 'ask' | 'none'. attach: send the pictures along with the work.
const EACH = (v) => ({ codex: v, claude: v, agy: v });
const NEW = { length: 'normal', asks: 'normal', note: '', finish: 'ask', micOn: true, speed: 1.05, pause: 0.9, quiet: 3, penColor: 'blue', penWidth: 'm', penTool: 'pen', autoList: true, mouse: true, shots: 'always', shotSize: 2000, history: 'text', hide: [], efforts: EACH('low'), workModels: EACH(''), workEfforts: EACH(''), places: EACH('app'), orca: true, web: 'ask', permits: 'ask', openApp: true, notify: 'all', attach: true, theme: 'system', showUse: true };
const DEFAULTS = { ...NEW, lang: '', voiceMode: 'subscription', mouth: 'pc', me: 'voice', ai: 'voice', captions: true, voice: 'noeul', pcVoice: 'F1', apiKey: '', noticeSeen: [], manySeen: false, guideSeen: false, typing: false, capSize: 'm', mic: '', talk: 'auto', bar: 'h', barAt: {}, folded: false, see: 'photo', keyPen: 'Control+Alt+D', keyMic: 'Control+Alt+M', keyUndo: 'Control+Alt+Z', keyClear: 'Control+Alt+X', keyFold: 'Control+Alt+B', keySend: 'Control+Alt+S', hold: process.platform === 'darwin' ? 'Alt' : 'Control', last: null, models: { codex: '', claude: '', agy: '' }, spent: { sec: 0, percent: 0 } };
const API_VOICES = ['noeul', 'sandeul', 'gleam', 'meridian', 'halo', 'vesper'];
const file = () => path.join(app.getPath('userData'), 'settings.json');
let cache;

function all() {
  if (!cache) {
    let saved = {};
    for (const f of [file(), `${file()}.new`]) try { saved = JSON.parse(fs.readFileSync(f, 'utf8')); break; } catch { /* first run, or one that was cut off while it was written, see save() */ }
    cache = { ...DEFAULTS, ...saved };
    if (saved.answer === 'captions' && !saved.ai) cache.ai = 'chat'; // the setting from before 0.2
    if (!API_VOICES.includes(cache.voice)) cache.voice = DEFAULTS.voice; // names from before 0.2 did not exist
    if (!saved.history && saved.shotSize === 1600) cache.shotSize = DEFAULTS.shotSize; // the default before 0.9; 2000 reads small text better
    // The language of Windows, not of the pieces of Chromium that came with us.
    cache.lang ||= app.getPreferredSystemLanguages().map((l) => l.slice(0, 2)).find((l) => words[l]) || 'en';
  }
  return cache;
}
function set(patch) {
  for (const k of Object.keys(patch)) if (k in DEFAULTS && k !== 'apiKey') all()[k] = patch[k];
  save();
}
// Back to how it was installed, but not what they already read or measured, nor their language and key.
function reset() {
  const { lang, apiKey, noticeSeen, manySeen, guideSeen, last, spent } = all();
  cache = { ...DEFAULTS, lang, apiKey, noticeSeen, manySeen, guideSeen, last, spent };
  save();
}
// In two steps: a write that is cut off must not leave half a file.
function save() { fs.writeFileSync(`${file()}.new`, JSON.stringify(cache, null, 2)); try { fs.renameSync(`${file()}.new`, file()); } catch { fs.copyFileSync(`${file()}.new`, file()); } } // a virus scanner may hold the old one for a moment

// The key is encrypted for this Windows account and never goes back to a window.
function setApiKey(key) {
  if (key && !safeStorage.isEncryptionAvailable()) throw new Error('The key cannot be encrypted on this computer, so it was not saved.');
  all().apiKey = key ? safeStorage.encryptString(key.trim()).toString('base64') : '';
  save();
}
const apiKey = () => (all().apiKey ? safeStorage.decryptString(Buffer.from(all().apiKey, 'base64')) : '');
const forWindow = () => { const { apiKey: k, ...rest } = all(); return { ...rest, hasApiKey: !!k }; };

module.exports = { API_VOICES, DEFAULTS, all, set, reset, setApiKey, apiKey, forWindow };
