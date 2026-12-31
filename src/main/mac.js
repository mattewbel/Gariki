// What macOS tells only through its own libraries: where a window is, whose it is, and which keys are down.
// None of this needs a permission: names and pictures of windows would, and those come from Electron.
const LIB = '/System/Library/Frameworks';
let os, trouble = '';
// Without these libraries windows cannot be shared and the held key gives no pen. The rest goes on.
const NONE = { windows: () => null, flags: () => 0, key: () => false, button: () => false };
function api() {
  try { return (os ??= load()); } catch (e) { trouble = e.message; return (os = NONE); }
}
function load() {
    const koffi = require('koffi'), cg = koffi.load(`${LIB}/CoreGraphics.framework/CoreGraphics`), cf = koffi.load(`${LIB}/CoreFoundation.framework/CoreFoundation`);
    koffi.struct('CGRect', { x: 'double', y: 'double', width: 'double', height: 'double' });
    const text = cf.func('void *CFStringCreateWithCString(void *alloc, const char *s, uint32 encoding)'), key = (s) => text(null, s, 0x08000100 /* UTF-8 */);
    return {
      windows: cg.func('void *CGWindowListCopyWindowInfo(uint32 option, uint32 window)'),
      rect: cg.func('bool CGRectMakeWithDictionaryRepresentation(void *dict, _Out_ CGRect *rect)'),
      flags: cg.func('uint64 CGEventSourceFlagsState(int32 state)'),
      key: cg.func('bool CGEventSourceKeyState(int32 state, uint16 key)'),
      button: cg.func('bool CGEventSourceButtonState(int32 state, uint32 button)'),
      count: cf.func('long CFArrayGetCount(void *array)'), at: cf.func('void *CFArrayGetValueAtIndex(void *array, long index)'),
      get: cf.func('void *CFDictionaryGetValue(void *dict, void *key)'), number: cf.func('bool CFNumberGetValue(void *number, long type, _Out_ int64 *value)'),
      yes: cf.func('bool CFBooleanGetValue(void *boolean)'), free: cf.func('void CFRelease(void *object)'),
      keys: { pid: key('kCGWindowOwnerPID'), layer: key('kCGWindowLayer'), bounds: key('kCGWindowBounds'), shown: key('kCGWindowIsOnscreen') },
    };
}
// Null: there is no such window any more. `shown`: not minimized, hidden, or on another desktop.
function info(id) {
  const o = api(), list = o.windows(8 /* this window only */, id);
  if (!list) return null;
  try {
    const w = o.count(list) > 0 && o.at(list, 0);
    if (!w) return null;
    const number = (k) => { const v = o.get(w, k), out = [0]; return v && o.number(v, 4 /* 64 bit */, out) ? Number(out[0]) : 0; }, shown = o.get(w, o.keys.shown), box = o.get(w, o.keys.bounds), rect = {};
    return { pid: number(o.keys.pid), layer: number(o.keys.layer), shown: !!shown && o.yes(shown), rect: box && o.rect(box, rect) ? rect : null };
  } finally { o.free(list); }
}
// The same three questions as for Windows, see capture.js. macOS counts in the same units as Electron.
const windows = {
  owner: (id) => info(id)?.pid || 0,
  helper: (id) => (info(id)?.layer ?? 1) !== 0, // menus, the Dock and floating tools
  rect: (id) => { const w = info(id); return w?.shown ? w.rect : null; },
};

// For holdWatch in keys.js. The four keys that go with others have a flag; the rest are asked one by one.
const FLAG = { Shift: 0x20000, Control: 0x40000, Alt: 0x80000, Meta: 0x100000 };
const held = (name) => (Number(api().flags(0)) & FLAG[name]) !== 0;
const SIDES = new Set([0x36, 0x37, 0x38, 0x39, 0x3a, 0x3b, 0x3c, 0x3d, 0x3e, 0x3f]); // the keys with a flag themselves, Caps Lock and fn
function others(name) {
  if (Object.keys(FLAG).some((k) => k !== name && held(k))) return true;
  for (let b = 0; b < 3; b++) if (api().button(0, b)) return true;
  for (let k = 0; k < 127; k++) if (!SIDES.has(k) && api().key(0, k)) return true;
  return false;
}
const clicks = () => api().button(0, 0);
module.exports = { trouble: () => trouble, windows, held, others, clicks };
