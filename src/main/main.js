const { app, BrowserWindow, ipcMain, session, globalShortcut, shell, clipboard, dialog, screen, nativeTheme, Notification, powerMonitor, systemPreferences, Menu } = require('electron');
const { randomUUID } = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const settings = require('./settings');
const capture = require('./capture');
const voice = require('./voice');
const offline = require('./offline');
const { words } = require('./words');
const history = require('./history');
const { encode, url } = require('./picture');
const update = require('./update');
const { HOLD, holdWatch, SHORTCUT, KEYS } = require('./keys');
const { risky, describe, intent } = require('./permit');
const { readOut } = require('./protocol');
const { Feedback } = require('./feedback');
const { listSessions, check, billed, installed, version, login, openSession, ownModel, models, orca, codex, codexRoom, lookAgain } = require('./agents');
const macTrouble = () => MAC && require('./mac').trouble();

const UI = path.join(__dirname, '..', 'ui');
const MAC = process.platform === 'darwin';
const ICON = MAC ? undefined : path.join(__dirname, '..', '..', 'build', 'icon.ico'); // a Mac takes the one of the app
const shotsRoot = () => path.join(app.getPath('userData'), 'shots');
let home, overlay, fb, following, holding, working, handed, quitting, leaving, pair, asking, opening, taken = [], waiting = new Map(), skip = null;
let base = '', pads = new Map(), spots = new Map(), covered = ''; // see cover()

// Windows names our notifications and our place in the Start menu by this. From the first name of the app: keep it, or an update installs a second app.
// Only the installed app: a copy started from the source would take that place, and Windows then shows "Electron" instead of Gariki.
if (!MAC && app.isPackaged) app.setAppUserModelId('app.gariki.desktop');

// null -> talk -> review -> work -> null. A second click, or "keep talking" and "approve" at once, must not start two things.
let phase = null;
async function step(from, to, f) {
  if (phase !== from) throw new Error('busy');
  phase = 'moving';
  try { const r = await f(); phase = to; return r; } catch (e) { phase = from; throw e; }
}

if (!app.requestSingleInstanceLock()) app.quit();
for (const e of ['second-instance', 'activate']) app.on(e, () => { const w = overlay ? null : home; w?.show(); w?.focus(); }); // activate: a click on the Dock

// What went wrong lately, for someone who tells us about a problem. In memory only, and without the name of the Windows account.
const troubles = [];
const nameless = (m) => String(m).replaceAll(os.homedir(), '~').replaceAll(os.homedir().replaceAll('\\', '/'), '~').slice(0, 300);
const trouble = (where, m) => { troubles.push(`${new Date().toTimeString().slice(0, 8)} ${where}: ${nameless(m)}`); if (troubles.length > 12) troubles.shift(); };

const web = { preload: path.join(__dirname, '..', 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false };
const send = (w, name, ...a) => { if (w && !w.isDestroyed()) w.webContents.send(name, ...a); };

const unsaved = () => !quitting && !leaving && (working || (['moving', 'review'].includes(phase) && !!fb?.list.length));
function openHome() {
  home = new BrowserWindow({ width: 760, height: 720, minWidth: 560, minHeight: 520, show: false, icon: ICON, title: 'Gariki', backgroundColor: '#12151C', autoHideMenuBar: true, webPreferences: { ...web, autoplayPolicy: 'no-user-gesture-required' } });
  if (!MAC) home.removeMenu();
  home.loadFile(path.join(UI, 'home.html'));
  home.once('ready-to-show', () => home.show());
  home.on('close', (e) => { if (unsaved()) { e.preventDefault(); send(home, 'closing', working); } });
  home.on('closed', () => { home = null; app.quit(); });
}

// A clear window that covers one display.
const clear = (display) => ({ ...display.bounds, transparent: true, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false, skipTaskbar: true, hasShadow: false, show: false, icon: ICON, ...(MAC && { type: 'panel', enableLargerThanScreen: true, roundedCorners: false, hiddenInMissionControl: true }), title: 'Gariki', webPreferences: { ...web, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
function lay(w) {
  w.setAlwaysOnTop(true, 'screen-saver');
  w.setContentProtection(true); // Keeps our own toolbar and marks out of the screenshots.
  w.setIgnoreMouseEvents(true, { forward: true });
  if (MAC) w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true }); // also over an app that fills the screen
}
// Alt+F4 is the end button: it first waits for words that are still being recognised, and tells of those that were not sent.
const ending = (e) => { if (!quitting) { e.preventDefault(); send(overlay, 'key', 'end'); } };
function openOverlay() {
  base = covered = ''; spots = new Map();
  const { display } = fb.targets.map(capture.locate).find(Boolean);
  overlay = new BrowserWindow(clear(display)); lay(overlay);
  // On the other displays the page opens windows of its own, so that one program draws in all of them.
  overlay.webContents.setWindowOpenHandler(({ frameName }) => { const d = displayOf(frameName); return d ? { action: 'allow', overrideBrowserWindowOptions: clear(d) } : { action: 'deny' }; });
  overlay.webContents.on('did-create-window', (w, { frameName }) => {
    const d = displayOf(frameName); if (!d) return w.destroy(); // unplugged meanwhile
    pads.get(frameName)?.destroy(); pads.set(frameName, w); lay(w); w.setBounds(d.bounds); w.showInactive();
    w.on('close', ending);
  });
  overlay.loadFile(path.join(UI, 'overlay.html'));
  overlay.once('ready-to-show', () => { overlay?.setBounds(display.bounds); if (settings.all().me === 'voice') overlay?.showInactive(); else overlay?.show(); }); // who types gets the keyboard at once
  overlay.on('close', ending); // destroy() does not come by here
  overlay.webContents.on('render-process-gone', () => finish(false, true)); // what they said last may be lost
  overlay.on('closed', () => { clearInterval(following); overlay = null; });
  cover(); following = setInterval(cover, 500);
  const s = settings.all(), { hold } = s;
  taken = Object.keys(KEYS).filter((k) => k !== 'keySend' || s.talk === 'turn').filter((k) => !globalShortcut.register(s[k], () => send(overlay, 'key', KEYS[k]))).map((k) => s[k]);
  if (HOLD[hold]) holding = setInterval(holdWatch(hold, (on) => send(overlay, 'hold', on)), 30);
}

// They left the PC: nothing listens or looks before they say so. `left`: when that was.
let left = 0;
const rest = () => { fb.muted = true; fb.share(false); };
const displayOf = (id) => screen.getAllDisplays().find((d) => String(d.id) === id);
// The window with the toolbar covers one display (`base`), and stays there as long as something of it is shown. Every other display they show something of gets a clear window (`pads`) for the pen and the marks.
// Marks belong to a place on the screen: where something moved they are wrong.
function cover(gone = []) { // gone: what is not shown any more, as in the marks
  const shown = new Map(), moved = new Set();
  for (const t of fb.targets) {
    const at = capture.locate(t), was = spots.get(t), display = at?.display || (was && displayOf(was.on)); // a minimized window keeps its place
    if (!display) continue;
    const on = String(display.id), rect = at ? JSON.stringify([on, at.rect]) : was.rect;
    if (was && was.rect !== rect) moved.add(was.on).add(on);
    shown.set(on, display); spots.set(t, { on, rect });
  }
  if (!shown.size) { // the only display they showed was unplugged: the toolbar must stay in reach
    if (displayOf(base)) return;
    const d = screen.getPrimaryDisplay(); moved.add(base); shown.set(String(d.id), d); ui.gone();
  }
  if (!shown.has(base)) [base] = shown.keys();
  for (const [id, w] of pads) if (id === base || !shown.has(id)) { pads.delete(id); w.destroy(); }
  const now = JSON.stringify([base, ...[...shown].map(([id, d]) => [id, d.bounds])]);
  for (const [id, w] of [[base, overlay], ...pads]) if (!fits(w, shown.get(id).bounds)) w.setBounds(shown.get(id).bounds);
  if (now !== covered || moved.size || gone.length) send(overlay, 'screens', { ...screens(), moved: [...moved], gone });
  covered = now;
}
// Between monitors with different scaling Windows may need to be told twice, and may round by a pixel.
const fits = (w, b) => { const a = w.getBounds(); return ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) < 3); };
const screens = () => ({ base, others: [...new Set([...spots.values()].map((s) => s.on))].filter((id) => id !== base && displayOf(id)) });

function closeOverlay() {
  clearInterval(following); clearInterval(holding);
  for (const done of waiting.values()) done(null); // pictures the overlay will not draw any more
  waiting.clear();
  globalShortcut.unregisterAll();
  voice.close();
  for (const w of pads.values()) w.destroy(); // none of them stays behind
  pads.clear(); overlay?.destroy();
}

// From here on nothing listens or looks: the window that had the microphone and the screen is gone, and 'voice:open' refuses.
// `now`: the user said to start at once, with what was agreed. `cut`: their last words were still being recognised.
async function finish(now, cut) {
  if (phase !== 'talk') return;
  phase = 'moving';
  const f = fb, was = new Map(f.list.map((x) => [x.id, x.status + x.text]));
  let waited = false;
  closeOverlay(); home?.show(); home?.focus();
  // A "cancel that" said right before the end must not get lost: the answer to it still changes the list.
  const last = f.wrapUp();
  if (last) {
    const slow = setTimeout(() => { waited = true; send(home, 'review', { ...review(), settling: { said: f.inbox.at(-1)?.text || f.turn?.said || '', stage: f.stage } }); }, 200);
    await Promise.race([last, new Promise((r) => { skip = r; setTimeout(r, 120000); })]); // or until they do not want to wait
    clearTimeout(slow); skip = null; if (f.running) f.lost = true;
  }
  if (cut || f.missed) f.lost = true; // missed: the AI could not answer their last words
  f.pause(); remember(); note(f);
  f.orca = await f.seekOrca; // looked up while they talked, so this is quick
  phase = 'review';
  send(home, 'review', { ...review(), now: now === true && !f.lost, lost: !!f.lost, fresh: waited ? f.list.filter((x) => was.get(x.id) !== x.status + x.text).map((x) => x.id) : [] });
}
// A chat that exists in Orca only, or in the Antigravity app only: the work can go nowhere else.
const orcaOnly = (f) => !!f.info.home && !!f.info.orca, appOnly = (f) => !!f.info.home && !f.info.orca;
const seekOrca = (f) => (!appOnly(f) && (settings.all().orca || f.info.home) ? orca.find(idOf(f), f.info.orca) : Promise.resolve(null));
// The user's own session: a new one may have got its id only while we talked, and a Codex chat is talked to through a copy.
const idOf = (f) => f.agent.original || f.agent.id;
const remember = () => { try { settings.set({ last: settings.all().history === 'off' ? null : { agent: fb.info.agent, id: idOf(fb), targets: fb.targets, talk: fb.info.chosen } }); } catch { /* a full disk must not stop the feedback */ } };

// Into the history, as far as the user wants one. Called again when we know what became of the list.
const note = (f, more) => { f.record = history.keep(f.record, settings.all().history, { agent: f.info.agent, session: idOf(f), name: f.info.title, cwd: f.info.cwd, screen: f.targets.map((t) => t.name).join(', '), log: f.log, list: f.list, ...more }); };

// Something only the overlay can make. Null when it does not answer in time.
function fromOverlay(name, o) {
  return new Promise((resolve) => {
    const id = randomUUID(), t = setTimeout(() => { waiting.delete(id); resolve(null); }, 4000);
    waiting.set(id, (r) => { clearTimeout(t); resolve(r); });
    send(overlay, name, { id, ...o });
  });
}
// Draws the user's strokes into a screenshot, or without any the place of their mouse (`point`, in picture pixels).
async function compose(v, point) {
  const png = encode(v.image);
  const r = await fromOverlay('compose', { point, view: v.id, png, width: v.width, height: v.height, x: v.rect.x - v.display.bounds.x, y: v.rect.y - v.display.bounds.y, w: v.rect.width, h: v.rect.height });
  return r?.png ? { png: Buffer.from(r.png), marks: r.marks } : { png, marks: false };
}

// What this feedback has used so far.
const usage = () => ({ mode: voice.mode(), seconds: Math.round(voice.seconds()), answers: fb.answers, tokens: fb.tokens });

// The screen as it is now, for the user to compare. Taken only when they press the button, kept in memory only, and never sent.
async function picture({ target, size }) {
  if (target.displayId) { home?.setContentProtection(true); await new Promise((r) => setTimeout(r, 150)); } // our own window does not belong in it
  try { return (await capture.grab(target, size))?.image || null; } catch { return null; } finally { if (target.displayId) home?.setContentProtection(false); }
}

const ui = {
  compose,
  clip: async () => { const b = await fromOverlay('clip'); return b && Buffer.from(b); },
  marks: (m) => send(overlay, 'marks', m),
  list: (l) => send(overlay, 'list', l),
  busy: (b, what) => { send(overlay, 'busy', b, what); if (phase === 'moving') send(home, 'wait', b); },
  error: (m) => { trouble('answer', m); send(overlay, 'error', m); },
  gone: () => send(overlay, 'gone'),
  log: (e) => send(overlay, 'log', e),
  permit: (w) => send(overlay, 'permit', w),
  finish,
  count: () => { if (fb) for (const w of [overlay, home]) send(w, 'usage', usage()); },
  tell: (id, text) => send(overlay, 'tell', id, text),
  answer: (id, text, views) => send(overlay, 'answer', id, text, views),
};
// The window asks for it when it is the turn of these words, see read() there. Only what is really spoken goes to the voice service.
function aloud(id, text) { if (text && overlay && settings.all().ai === 'voice' && !voice.speak(id, text)) send(overlay, 'speak', id, text, readOut(text)); }

async function approve({ ids, model, effort, place }) {
  const f = fb, id = idOf(f), keep = new Set(); // kinds of request the user allowed for the whole job
  f.stopped = false;
  // They approved sending it to the place we showed them. If Orca was opened or closed since, they look again first.
  const chat = await seekOrca(f), s = settings.all();
  const moved = chat !== f.orca && !orcaOnly(f); f.orca = chat;
  if (orcaOnly(f) && !chat) throw new Error('orca-closed');
  if (moved || !places(f).includes(place)) throw new Error(`moved:${JSON.stringify(places(f))}`);
  if (place) {
    const r = await f.handOver(ids, () => s.openApp && shell.openExternal(`codex://threads/${encodeURIComponent(id)}`).catch(() => {}), place === 'orca' && ((text) => orca.send(chat, text, (f.open ??= {}))));
    if (r.paste) { clipboard.writeText(r.paste); await shell.openExternal(place === 'agy' ? 'antigravity://' : `claude://resume?session=${encodeURIComponent(id)}`).catch(() => {}); } // the Antigravity app has no address for a conversation
    f.keep = r.files;
    note(f, { ids, outcome: r.interrupted ? 'stopped' : place });
    if (fb === f) { fb = null; await f.close(); }
    return { ...r, paste: undefined, files: undefined };
  }
  pair = f.seen && { target: f.seen.target, size: f.set.shotSize, before: f.seen.image }; // the last picture of the talk
  const r = await f.work(ids, { model: model || '', effort: effort || '' }, {
    onText: (t) => send(home, 'work-text', t),
    onActivity: (a) => send(home, 'work-step', { type: a.type, detail: String(a.command || a.changes?.map((c) => path.basename(c.path)).join(', ') || '').slice(0, 200) }),
    onApproval: (w) => {
      const danger = risky(w, f.info.cwd), why = describe(w, f.info.cwd, settings.all().lang);
      if (!danger && (s.permits === 'risky' || keep.has(w.kind))) return true;
      return new Promise((resolve) => {
        const ask = randomUUID();
        waiting.set(ask, (ok, always) => { if (ok && always && !danger) keep.add(w.kind); resolve(!!ok); });
        send(home, 'work-ask', ask, { what: String(w.detail || w.kind) + (w.at ? `\n${w.at}` : ''), kind: w.kind, risky: danger, why });
      });
    },
  }).catch((e) => { if (e.message !== 'in-use') { note(f, { ids, outcome: 'failed' }); throw e; } f.held = true; throw new Error(`moved:${JSON.stringify(places(f))}`); });
  note(f, { ids, outcome: r.interrupted ? 'stopped' : r.error ? 'failed' : 'here', text: r.text, results: r.results });
  if (fb === f) { fb = null; await f.close(); }
  return { ...r, pair: !!pair };
}

const api = {
  'settings:get': () => ({ ...settings.forWindow(), version: app.getVersion(), offline: offline.ready(), offlineMB: Math.round(offline.TOTAL / 1e6) }),
  'settings:set': (p) => { settings.set(p.history === 'off' ? { ...p, last: null } : p); // no history: not even which session it was
    if ('theme' in p) nativeTheme.themeSource = p.theme; return settings.forWindow(); },
  'settings:reset': () => { settings.reset(); nativeTheme.themeSource = settings.all().theme; return settings.forWindow(); },
  'settings:key': (k) => { settings.setApiKey(String(k || '')); return settings.forWindow(); },
  // Both windows can ask for it, and each of them shows how far it is. null: it is over.
  'offline:get': async () => {
    const tell = (p) => { for (const w of [home, overlay]) send(w, 'offline', p); };
    await offline.download(tell).finally(() => tell(null));
    send(overlay, 'models'); return true;
  },
  'offline:cancel': () => offline.cancel(),
  'offline:remove': () => offline.remove(),
  spare: () => ({ ready: offline.ready(), busy: offline.downloading(), mb: Math.round(offline.TOTAL / 1e6) }),
  room: () => codexRoom(),
  voices: () => voice.voices(),
  'voice:pick': (id) => voice.pickVoice(String(id)),
  'voice:sample': (id) => voice.sample(String(id)),
  models: (agent) => models(agent),
  own: (info) => (asking = { id: info.id, answer: ownModel(info).catch(() => ({})) }).answer,
  check: (agent) => check(agent),
  login: (agent) => login(agent),
  past: () => history.list(),
  'past:get': (id) => history.get(String(id)),
  'past:shot': (id, item) => { const f = history.shot(String(id), String(item)); return f && fs.existsSync(f) ? url(f) : null; },
  'past:remove': (id) => history.remove(String(id)),
  'past:clear': () => { history.clear(); settings.set({ last: null }); },
  install: (agent) => shell.openExternal({ codex: 'https://learn.chatgpt.com/docs/codex/cli', claude: 'https://code.claude.com/docs/en/setup', agy: 'https://antigravity.google/download' }[agent]),
  'key:set': (name, key) => {
    if (!KEYS[name] || !SHORTCUT.test(key)) throw new Error('key-bad');
    if (Object.keys(KEYS).some((k) => k !== name && settings.all()[k] === key) || !globalShortcut.register(key, () => {})) throw new Error('key-taken');
    globalShortcut.unregister(key); // it only works during a conversation
    settings.set({ [name]: key });
    return settings.forWindow();
  },
  // The user went on with something else while the agent worked. `asks`: it needs their answer.
  nudge: (title, body, asks) => {
    const { notify } = settings.all();
    if (!home || home.isFocused() || notify === 'none' || (notify === 'ask' && !asks)) return;
    home.flashFrame(true);
    const n = new Notification({ title: String(title), body: String(body), ...(ICON && { icon: ICON }) });
    n.on('click', () => { home?.show(); home?.focus(); });
    n.show();
  },
  'update:install': () => update.install(() => !phase && !offline.downloading()),
  sessions: (limit) => listSessions(limit, settings.all().hide),
  // On a Mac the user has to allow pictures of the screen first. The first look at them makes macOS ask, and puts us in its list.
  access: () => ({ screen: !MAC || systemPreferences.getMediaAccessStatus('screen') === 'granted' }),
  'access:open': async () => { await capture.targets([]).catch(() => {}); await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'); },
  restart: () => { app.relaunch(); app.quit(); },
  targets: async () => (api.access().screen ? capture.targets([home, overlay, ...pads.values()].filter(Boolean).map((w) => w.getMediaSourceId())) : []),
  installed: () => installed(),
  recheck: () => lookAgain(),
  folder: async () => (await dialog.showOpenDialog(home, { properties: ['openDirectory', 'createDirectory'] })).filePaths[0],

  // A session without an id is a new one: the agent makes it now.
  // `paid`: they know that this agent bills an API key. info.talk: { model, effort } as the start screen showed them; info.chosen: the same, if they chose them there.
  // `over`: what they answered when the plan was used up: 'pc' = the voice of this PC, 'quiet' = no plan voice, 'go' = as it is.
  // `tidy`: what they answered when the session is nearly full: 'first' = sum it up before the talk.
  'start:stop': () => { if (opening) { opening.off = true; return opening.agent?.close().catch(() => {}); } },
  start: ({ session: info, targets, paid, tidy, over }) => step(null, 'talk', async () => {
    const o = (opening = {}); let tokens = 0;
    if (fb) await fb.close();
    fb = pair = null;
    own(targets);
    if (!info.cwd || !fs.existsSync(info.cwd)) throw new Error('no-folder');
    const pay = !paid && await billed(info.agent);
    if (pay) throw new Error(pay);
    const { me, ai, voiceMode } = settings.all(), speaks = voiceMode === 'subscription' && (me === 'voice' || ai === 'voice');
    const plan = !over && (speaks || info.agent === 'codex') && await codexRoom();
    if (o.off) throw new Error('stopped');
    if (plan?.out) throw new Error(`out:${JSON.stringify({ ...plan, speaks, ready: offline.ready() })}`);
    if (info.id && asking?.id === info.id) await asking.answer; // one look at a session at a time
    if (o.off) throw new Error('stopped');
    const dir = path.join(shotsRoot(), randomUUID());
    fs.mkdirSync(dir, { recursive: true });
    const s = { ...settings.all() }, agent = openSession(info, { shots: dir, model: info.talk?.model ?? s.models[info.agent], effort: info.talk?.effort ?? s.efforts[info.agent], video: s.see === 'video', web: s.web });
    o.agent = agent; agent.onUsage = (n) => { tokens += n; };
    try {
      await agent.open();
      if (o.off) throw 0; // before the summary, which cannot be taken back
      if (tidy === 'first') { if ((await agent.compact()).interrupted) throw new Error('The session was not compacted.'); } else if (!tidy && await agent.tight?.()) throw new Error('tight');
      if (o.off) throw 0;
      if (!targets.some(capture.locate)) throw new Error('window-gone'); // closed while we waited
    } catch (e) { await agent.close().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); throw o.off ? new Error('stopped') : e; } // it may hold a copy of the conversation
    Object.assign(s, settings.all()); // what they switched off while it opened stays off
    fb = new Feedback({ agent, targets, dir, lang: s.lang, ui, set: s });
    Object.assign(fb, { info, tokens, kind: info.agent, cwd: info.cwd, quiet: over === 'quiet' && speaks });
    fb.muted = !s.micOn || fb.quiet; fb.credits = over === 'go';
    if (o.locked) rest();
    remember();
    fb.seekOrca = seekOrca(fb);
    voice.reset(); if (over === 'pc') voice.use('pc');
    openOverlay();
    home.hide();
    if (info.id) fb.warm(); // a new session has nothing to read yet
  }).finally(() => { opening = null; }),
  overlay: async () => { const f = await film(); return { back: !!fb.back, busy: fb.stage, noFilm: !f && !!fb.agent.video && fb.set.see === 'video', settings: { ...settings.forWindow(), voiceMode: voice.mode() }, quiet: !!fb.quiet, credits: !!fb.credits, list: fb.list, log: fb.log, usage: usage(), agent: fb.info.agent, title: fb.info.title, sharing: fb.sharing, muted: !!fb.muted, taken, film: f, targets: fb.targets, screens: screens() }; }, // nothing to wait for after `sharing` and `muted`: the PC may be locked meanwhile
  hit: (on, pad) => (pad ? pads.get(pad) : overlay)?.setIgnoreMouseEvents(!on, { forward: true }),
  focus: () => overlay?.focus(),
  stroke: (entry, on, at) => fb.stroke(entry, on, at),
  // Another screen or window, one more, or one less, while they talk. -> { lost: pictures that are gone, film }
  show: async (list) => {
    if (phase !== 'talk' || !list.length) throw new Error('closed');
    const same = (a) => (b) => (a.displayId ? a.displayId === b.displayId : a.windowId === b.windowId && a.owner === b.owner), next = list.map((t) => fb.targets.find(same(t)) || t);
    own(next.filter((t) => !fb.targets.includes(t)));
    const lost = fb.show(next);
    const gone = [...spots.keys()].filter((t) => !next.includes(t)).map((t) => t.windowId ?? t.displayId); spots = new Map([...spots].filter(([t]) => next.includes(t))); cover(gone); remember();
    return { lost, film: await film() };
  },
  views: (ids) => { fb.views = fb.views.filter((v) => ids.includes(v.id)); },
  composed: (id, r) => { waiting.get(id)?.(r); waiting.delete(id); },
  muted: (on) => { fb.muted = !!on; if (!on) fb.quiet = false; },
  // The user is speaking right now: remember where their mouse is.
  point: () => { if (settings.all().mouse && fb.sharing) fb.point = screen.getCursorScreenPoint(); },
  say: (id, text, item, to, typed, views, more, rough, moved, dark) => { if (typed) fb.point = null; fb.say(id, String(text), item && String(item), to, views, !!more, rough === 'late' ? rough : !!rough, moved, !!dark); },
  permit: (id, ok) => fb?.permit(id, ok),
  short: (text) => ['allow', 'deny', 'yes', 'no'].includes(intent(String(text), settings.all().lang)),
  picks: (text) => !!fb?.picks(String(text)),
  share: (on, at) => fb.share(on && !(at <= left)), // pressed before they left the PC: off stays off
  shut: () => { fb.shut = true; },
  'voice:open': (sdp, listen) => { if (phase !== 'talk') throw new Error('closed'); return voice.open(sdp, path.join(shotsRoot(), 'voice'), (...a) => send(overlay, ...a), !!listen); },
  'voice:ready': () => voice.ready(),
  'voice:pc': () => { voice.use('pc'); return usage(); },
  'voice:close': () => voice.close(),
  'voice:pcm': (pcm) => offline.hear(pcm),
  'voice:held': () => offline.held(),
  'voice:hush': () => voice.hush(),
  'voice:say': (text, id = null) => aloud(id, String(text)),

  finish: (cut) => finish(false, cut === true),
  skip: () => skip?.(),
  more: () => step('review', 'talk', async () => { fb.held = false; if (!fb.targets.some(capture.locate)) throw new Error('window-gone'); const from = Date.now(); await fb.resume(); fb.back = true; if (left > from) rest(); fb.seekOrca = seekOrca(fb); openOverlay(); home.hide(); if (fb.info.id) fb.warm(); }),
  shot: (id) => { const f = fb?.list.find((x) => x.id === id)?.shot; return f && fs.existsSync(f) ? url(f) : null; },
  // They put a misheard word right in the list before they approve it.
  reword: (id, text) => { if (phase !== 'review' || !String(text).trim()) return; fb.list = fb.list.map((x) => (x.id === id ? { ...x, text: String(text).trim().slice(0, 500) } : x)); note(fb); },
  discard: () => step('review', null, async () => { await fb.close(); fb = null; }),
  // The work belongs in the user's own session, in the app they use it in: it has their settings and permissions there.
  // Only an agent without such an app does it here, or when the user wants that.
  approve: ({ ids, model, effort, place }) => step('review', null, async () => {
    working = true; // from here on closing the window asks first: the list may be on its way
    handed = false;
    try { const r = await approve({ ids, model, effort, place }); handed = !!r.handed; return r; } finally { working = false; }
  }),
  compare: async () => {
    const after = pair && await picture(pair);
    return after && { before: pair.before.toDataURL(), after: after.toDataURL(), same: pair.before.toBitmap().equals(after.toBitmap()) };
  },
  // "Close and stop": take the list back like the stop button does. When it is with the other app already, this window stays and says so.
  quit: async () => {
    if (working) { fb?.stop(); for (let i = 0; i < 70 && working; i++) await new Promise((r) => setTimeout(r, 100)); if (handed) return; }
    leaving = true; home.close();
  },
  stop: () => fb?.stop(),
  allow: (id, ok, always) => { waiting.get(id)?.(!!ok, !!always); waiting.delete(id); },
  report: async () => {
    const s = settings.all(), have = await Promise.all(installed().map((a) => version(a).catch(() => `${a} ?`)));
    clipboard.writeText([`Gariki ${app.getVersion()} · ${MAC ? `macOS ${process.getSystemVersion()} ${process.arch}` : `Windows ${os.release()}`} · ${s.lang}`, `voice ${s.voiceMode}${offline.ready() ? ' (files here)' : ''} · me ${s.me} · ai ${s.ai} · ${s.talk} · screens ${screen.getAllDisplays().map((d) => `${d.size.width}x${d.size.height}@${d.scaleFactor}`).join(', ')}`, ...have, '', ...(MAC && macTrouble() ? [`macOS: ${nameless(macTrouble())}`] : []), ...(troubles.length ? troubles : ['no errors'])].join('\n'));
  },
  licenses: () => shell.openPath(path.join(app.getAppPath().replace('app.asar', 'app.asar.unpacked'), 'THIRD-PARTY.txt')),
};
// The windows they chose are the ones they saw then: what has closed since is not replaced by another one with its number.
function own(targets) { for (const t of targets) { if (!capture.locate(t)) throw new Error('window-gone'); t.owner ||= capture.owner(t); } }
// Only the first of several screens is recorded.
const film = async () => (fb.agent.video && fb.set.see === 'video' ? capture.sourceId(fb.targets[0]).catch(() => null) : null);
// Where the list can go, the usual place first: 'orca' when the session is open there, its own app ('codex', 'claude', 'agy'), or '': we do the work here.
// Not here while Orca has it open: two programs would write into one session.
function places(f) {
  const { agent } = f.info, own = ['codex', 'claude'].includes(agent) && app.getApplicationNameForProtocol(`${agent}://`) ? [agent] : [];
  if (f.info.home) return [f.info.orca ? 'orca' : 'agy'];
  if (f.held) return [agent]; // another program has the chat open
  if (f.orca) return ['orca', ...own];
  return settings.all().places[agent] === 'here' ? ['', ...own] : [...own, ''];
}
function review() {
  const { agent, title } = fb.info, a = fb.agent, s = settings.all();
  return { list: fb.list, title, agent, targets: fb.targets, id: idOf(fb), settings: settings.forWindow(), want: { model: s.workModels[agent], effort: s.workEfforts[agent] }, own: { model: a.model, effort: a.effort }, unasked: !!a.unasked, places: places(fb), orcaOff: orcaOnly(fb) && !fb.orca, usage: usage() };
}
for (const [name, f] of Object.entries(api)) {
  ipcMain.handle(name, async (e, ...a) => {
    if (!e.senderFrame?.url.startsWith('file:')) throw new Error('blocked');
    try { return await f(...a); } catch (x) { trouble(name, x.message); throw x; }
  });
}

app.whenReady().then(() => {
  try { fs.rmSync(shotsRoot(), { recursive: true, force: true }); } catch (e) { trouble('shots', e.message); } // Screenshots of a session that ended in a crash. One that another program has open goes at the next start.
  nativeTheme.themeSource = settings.all().theme;
  const ours = (url) => url.startsWith('file:');
  // 'media' is the microphone; with a picture it would be a camera, which we never use. 'display-capture' is the chosen screen, for an agent that can watch a video.
  const mayFilm = (wc) => wc === overlay?.webContents && !!fb?.agent.video && fb.sharing;
  const may = (wc, p, d) => ours(d.requestingUrl) && (p === 'display-capture' ? mayFilm(wc) : p === 'media' && !d.mediaTypes?.includes('video'));
  session.defaultSession.setPermissionRequestHandler(async (wc, p, cb, d) => cb(may(wc, p, d) && (!MAC || p !== 'media' || await systemPreferences.askForMediaAccess('microphone').catch(() => false))));
  session.defaultSession.setPermissionCheckHandler((_wc, p, origin) => p === 'media' && ours(origin));
  app.on('web-contents-created', (_e, wc) => { wc.setWindowOpenHandler(() => ({ action: 'deny' })); wc.on('will-navigate', (e) => e.preventDefault()); });
  // Without these menus Cmd+C, Cmd+V and Cmd+Q do nothing on a Mac.
  if (MAC) Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]));
  capture.hide(() => [home, overlay, ...pads.values()].filter((w) => w && !w.isDestroyed()));
  // Opened where it was unpacked, macOS runs it from a hidden copy: permissions and "open again" would not hold.
  if (MAC && app.getPath('exe').includes('/AppTranslocation/')) { quitting = true; dialog.showMessageBoxSync({ message: words[settings.all().lang].say.move }); return app.quit(); }
  openHome();
  home.webContents.once('did-finish-load', () => update.start((s) => send(home, 'update', s))); // earlier, the page would miss the news
  for (const e of ['lock-screen', 'suspend']) powerMonitor.on(e, () => { left = Date.now(); if (opening) opening.locked = true; if (overlay) rest(); send(overlay, 'locked'); });
  // A Mac takes a program that says "not yet" for one that does not want it to shut down. So everything is let go here, and nobody waits.
  if (MAC) powerMonitor.on('shutdown', () => { if (quitting) return; quitting = true; if (fb) note(fb); fb?.close(); opening?.agent?.close(); offline.stop(); codex.stop(); });
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', (e) => {
  if (quitting) return;
  // "Quit" in the menu of a Mac comes here before any window is asked, so it does what closing that window does.
  if (MAC && phase === 'talk' && overlay) return ending(e);
  if (MAC && home && unsaved()) { e.preventDefault(); home.show(); return send(home, 'closing', working); }
  e.preventDefault(); quitting = true;
  if (fb) note(fb); // closed in the middle of a conversation
  // Give the session its settings back, but never hang on the way out.
  Promise.race([Promise.allSettled([voice.close(), fb?.close(), opening?.agent?.close(), offline.stop()]), new Promise((r) => setTimeout(r, 3000))]).then(() => codex.stop()).then(() => app.quit());
});
