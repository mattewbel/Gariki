// The pen for as long as one key is held, in mouse mode. Windows tells nobody about a single held key, so we look.
// Nothing is recorded: only whether that key is down, and whether anything else is pressed with it.
// On a Mac Ctrl with a click is a right click, so there it is Option by itself.
const MAC = process.platform === 'darwin';
const HOLD = { Control: [0x11, 0xa2, 0xa3], Shift: [0x10, 0xa0, 0xa1], ...(MAC && { Alt: [] }) };
let user32;
const isDown = (vk) => ((user32 ??= require('koffi').load('user32.dll').func('int16 __stdcall GetAsyncKeyState(int vk)'))(vk) & 0x8000) !== 0;

// Returns the function to call every few milliseconds. `tell(true)` after the key was held alone for a moment,
// `tell(false)` when it is let go. Ctrl+C is meant for the app underneath and changes nothing. So does a click that came before the pen, but only until the button is up: the next one is for the pen.
function holdWatch(name, tell, down = isDown, now = Date.now) {
  const [key, ...sides] = HOLD[name], mac = MAC && down === isDown && require('./mac'), held = () => (mac ? mac.held(name) : down(key));
  const more = () => { if (mac) return mac.others(name); for (let vk = 1; vk < 255; vk++) if (vk !== key && !sides.includes(vk) && down(vk)) return true; return false; };
  const clicks = () => (mac ? mac.clicks() : down(1));
  let since = 0, on = false, other = false;
  return () => {
    if (!held()) { if (on) tell(false); since = 0; on = other = false; return; }
    if (on || other) return;
    if (clicks()) { since = 0; return; }
    since ||= now();
    other = more();
    if (!other && now() - since >= 120) { on = true; tell(true); }
  };
}

// A shortcut that works in every program needs two of Ctrl, Alt and Shift: Ctrl+C alone would be lost everywhere else.
const SHORTCUT = /^(Control\+Alt\+|Control\+Shift\+|Alt\+Shift\+|Control\+Alt\+Shift\+)([A-Z0-9]|F([1-9]|1\d|2[0-4]))$/;
// Setting name -> what the conversation window is told.
const KEYS = { keyPen: 'pen', keyMic: 'mic', keyUndo: 'undo', keyClear: 'clear', keyFold: 'fold', keySend: 'send' };
module.exports = { HOLD, holdWatch, SHORTCUT, KEYS };
