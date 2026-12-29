const { desktopCapturer, screen } = require('electron');

const MAC = process.platform === 'darwin';
let dwm;
function win() {
  return (dwm ??= (() => {
    const koffi = require('koffi');
    koffi.struct('RECT', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
    return {
      bounds: koffi.load('dwmapi.dll').func('int32 __stdcall DwmGetWindowAttribute(intptr hwnd, uint32 attr, _Out_ RECT *r, uint32 size)'),
      owner: koffi.load('user32.dll').func('uint32 __stdcall GetWindowThreadProcessId(intptr hwnd, _Out_ uint32 *pid)'),
      iconic: koffi.load('user32.dll').func('bool __stdcall IsIconic(intptr hwnd)'),
      style: koffi.load('user32.dll').func('intptr __stdcall GetWindowLongPtrW(intptr hwnd, int index)'),
    };
  })());
}
const hwndOf = (sourceId) => Number(sourceId.split(':')[1]);
const mac = MAC && require('./mac').windows;
// Helper windows such as game overlays: click-through (0x20) or kept out of the taskbar (0x80).
const helper = (sourceId) => mac ? mac.helper(hwndOf(sourceId)) : (Number(win().style(hwndOf(sourceId), -20)) & 0xa0) !== 0;

// The program a window belongs to. Windows gives the number of a closed window to another one, which must not be shared in its place.
function owner({ windowId }) { if (mac) return windowId ? mac.owner(hwndOf(windowId)) : 0; const pid = [0]; return windowId && win().owner(hwndOf(windowId), pid) ? pid[0] : 0; }

function windowRect(sourceId) {
  if (mac) return mac.rect(hwndOf(sourceId));
  const hwnd = hwndOf(sourceId), r = {};
  if (win().bounds(hwnd, 9 /* extended frame bounds */, r, 16) !== 0 || dwm.iconic(hwnd)) return null;
  return screen.screenToDipRect(null, { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top });
}

// Where the target is now, in screen coordinates (DIP), cut to the display it is on. Null: closed, minimized or unplugged.
function locate(target) {
  if (target.displayId) { const d = screen.getAllDisplays().find((x) => String(x.id) === target.displayId); return d ? { display: d, rect: d.bounds } : null; }
  const w = windowRect(target.windowId);
  if (!w || (target.owner && owner(target) !== target.owner)) return null;
  const display = screen.getDisplayMatching(w), b = display.bounds;
  const x = Math.max(w.x, b.x), y = Math.max(w.y, b.y);
  const rect = { x, y, width: Math.min(w.x + w.width, b.x + b.width) - x, height: Math.min(w.y + w.height, b.y + b.height) - y };
  return rect.width > 20 && rect.height > 20 ? { display, rect, full: w } : null;
}

// Every call takes a picture of all screens, or of all windows, so those who ask for the same at the same time share one.
const calls = new Map();
function sources(type, size) {
  const k = `${type} ${size.width} ${size.height}`;
  if (!calls.has(k)) calls.set(k, desktopCapturer.getSources({ types: [type], thumbnailSize: size }).finally(() => calls.delete(k)));
  return calls.get(k);
}

// From macOS 15 on, pictures of a whole screen show our own windows although they are protected. So they turn (almost) invisible while one is taken.
// `ours`: gives our windows, set by main.js.
let ours = () => [], hidden = 0;
const SEEN = MAC && Number(require('os').release().split('.')[0]) >= 24;
async function without(target, f) {
  if (!SEEN || !target.displayId) return f();
  const all = ours();
  hidden++; for (const w of all) w.setOpacity(0.01); // not 0: they must still take the mouse, or a press would go through to what lies beneath
  try { await new Promise((r) => setTimeout(r, 60)); return await f(); } finally { if (!--hidden) for (const w of ours()) w.setOpacity(1); }
}

// `max`: the long edge in pixels, see shotSize in settings.js.
async function grab(target, max) {
  const at = locate(target);
  if (!at) return null;
  // A window is captured by itself, so whatever lies on top of it is never sent.
  const { display, rect, full = display.bounds } = at, f = display.scaleFactor;
  const size = { width: Math.round(full.width * f), height: Math.round(full.height * f) };
  const all = await without(target, () => sources(target.windowId ? 'window' : 'screen', size));
  if (target.owner && owner(target) !== target.owner) return null; // closed while the picture was taken
  const src = all.find((s) => (target.windowId ? s.id.split(':')[1] === target.windowId.split(':')[1] : s.display_id === target.displayId));
  if (!src || src.thumbnail.isEmpty()) return null;
  const real = src.thumbnail.getSize(), kx = real.width / full.width, ky = real.height / full.height;
  let image = src.thumbnail.crop({ x: Math.round((rect.x - full.x) * kx), y: Math.round((rect.y - full.y) * ky), width: Math.floor(rect.width * kx), height: Math.floor(rect.height * ky) });
  const s = image.getSize(), scale = Math.min(1, max / Math.max(s.width, s.height));
  if (scale < 1) image = image.resize({ width: Math.round(s.width * scale), height: Math.round(s.height * scale), quality: 'best' });
  return { image, display, rect, ...image.getSize() };
}

// Cheap "is this still the same view" test, so several strokes on one view become one screenshot.
function similar(a, b) {
  if (!a || !b || JSON.stringify([a.rect, a.display.bounds]) !== JSON.stringify([b.rect, b.display.bounds])) return false;
  const px = (s) => s.image.resize({ width: 48, height: 27 }).toBitmap();
  const p = px(a), q = px(b);
  let d = 0;
  for (let i = 0; i < p.length; i++) d += Math.abs(p[i] - q[i]);
  return d / p.length < 3;
}

// On a Mac without windows on another desktop or filling a screen of their own: we could not tell where they are. The whole screen shows those.
async function targets(ownIds) {
  const s = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 200 } });
  return s.filter((x) => !ownIds.includes(x.id) && !x.thumbnail.isEmpty() && (x.id.startsWith('screen') || (!helper(x.id) && (!mac || mac.rect(hwndOf(x.id)))))).map((x) => (x.id.startsWith('screen')
    ? { displayId: x.display_id, name: x.name, thumb: x.thumbnail.toDataURL() }
    : { windowId: x.id, owner: owner({ windowId: x.id }), name: x.name, thumb: x.thumbnail.toDataURL() }));
}

// What the window's own recorder calls this target.
async function sourceId(target) {
  if (target.windowId) return target.windowId;
  if (SEEN) return null; // our own windows would be in it all the time
  return (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })).find((s) => s.display_id === target.displayId)?.id;
}

module.exports = { hide: (f) => { ours = f; }, owner, locate, grab, similar, targets, sourceId };
