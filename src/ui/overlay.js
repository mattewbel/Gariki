// This window covers one screen (`base`). Every other screen they show has a clear window with only a canvas and the marks; this program draws in all of them.
const face = (win, ink, marks) => ({ win, ink, g: ink.getContext('2d'), marks }), main = face(window, $('#ink'), $('#marks')), pads = new Map();
let base = '', marks = [];
const faces = () => [[base, main], ...pads];
let color = PEN.blue, line = WIDTH.m, tool = 'pointer', shape = 'pen', held = false, strokes = [], drawing = null, busy = false, state = 'connecting', aloud = true, caps = true, wantMic = true, soundless = false, unheard = false, muted = false, sharing = true, turns = false, unsent = [], warned = false, costKnown = true, bothKnown = true, agentLine = false, S, list = [], log = [], one = null, permit = null, used = null;

/* ---------- pen ---------- */
function trace(c, s, k = 1) {
  const p = s.pts.map(([x, y]) => [x * k, y * k]), [a, b] = [p[0], p.at(-1)];
  c.beginPath();
  if (s.tool === 'circle') c.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, 7);
  else if (s.tool === 'rect') c.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
  else if (s.tool === 'arrow') {
    const t = Math.atan2(b[1] - a[1], b[0] - a[0]), n = 20 * k;
    c.moveTo(...a); c.lineTo(...b);
    for (const d of [-0.5, 0.5]) { c.moveTo(...b); c.lineTo(b[0] - n * Math.cos(t + d), b[1] - n * Math.sin(t + d)); }
  } else { c.moveTo(...a); for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(...p[i], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); c.lineTo(...b); }
}
function paint(c, list, k = 1) {
  c.lineCap = c.lineJoin = 'round';
  for (const s of list) {
    c.globalAlpha = s.sent && c.canvas.isConnected ? 0.35 : 1; // on the screen, not in a picture
    for (const [w, col] of [[line + 3.5, edgeOf(color)], [line, color]]) { trace(c, s, k); c.lineWidth = w * k; c.strokeStyle = col; c.stroke(); }
  }
  c.globalAlpha = 1;
}
function redraw() { for (const [id, { win, g }] of faces()) { const r = win.devicePixelRatio; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, win.innerWidth, win.innerHeight); paint(g, [...strokes, drawing].filter((s) => s?.on === id)); } }
function size({ win, ink }) { ink.width = win.innerWidth * win.devicePixelRatio; ink.height = win.innerHeight * win.devicePixelRatio; redraw(); }

function setTool(t) {
  tool = t; held = false; closePops();
  if (t !== 'pointer') shape = t;
  for (const [, f] of faces()) f.win.document.body.classList.toggle('draw', t !== 'pointer');
  for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === shape);
  $('#mouse').setAttribute('aria-pressed', t === 'pointer'); $('#draw').setAttribute('aria-pressed', t !== 'pointer');
  $('#draw .ic').style.setProperty('--i', $(`[data-tool=${shape}] .ic`).style.getPropertyValue('--i'));
  for (const [, f] of faces()) hit(f, t !== 'pointer');
}
// In mouse mode only our own controls take the mouse; everything else goes to the app underneath.
let leaving = 0;
function hit(f, on) { if (on !== f.hit) { f.hit = on; pt.call('hit', on, f.win.name); } }
pt.on('hold', (on) => {
  if (on ? tool !== 'pointer' : !held) return;
  if (!on) lift();
  setTool(on ? shape : 'pointer'); held = on;
});

// Pen and mouse work the same on every screen. `f`: the window of one, `id()`: which screen it covers now.
function wire(f, id) {
  const { win, ink } = f;
  win.addEventListener('mousemove', (e) => { if (tool !== 'pointer' || drag) return; const on = !!e.target.closest?.('.hit'); hit(f, on); if (f !== main) return; if (on) { clearTimeout(leaving); leaving = 0; } else leaving ||= setTimeout(closePops, 700); }); // a menu may stand away from its button
  win.addEventListener('resize', () => { size(f); if (strokes.some((s) => s.on === id())) drop(strokes.filter((s) => s.on !== id())); });
  win.addEventListener('keydown', onKey);
  ink.onpointerdown = (e) => {
    closePops();
    if (tool === 'pointer' || e.button !== 0) return;
    strokes = strokes.filter((s) => !s.sent); setMarks([]);
    ink.setPointerCapture(e.pointerId); drawing = { tool, entry: one, part, on: id(), pts: [[e.clientX, e.clientY]] };
  };
  ink.onpointermove = (e) => { if (!drawing) return; for (const c of e.getCoalescedEvents?.() || [e]) drawing.pts.push([c.clientX, c.clientY]); redraw(); };
  ink.onpointerup = lift;
  ink.onpointercancel = () => { drawing = null; redraw(); };
  size(f);
}
function lift() {
  const s = drawing; drawing = null;
  if (!s) return;
  const xs = s.pts.map((p) => p[0]), ys = s.pts.map((p) => p[1]), [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (r - l + b - t <= 6) Object.assign(s, { tool: 'circle', pts: [[l - 20, t - 20], [l + 20, t + 20]] }); // only a click: a ring around that place
  strokes.push(s); s.ready = pt.call('stroke', s.entry, s.on, { x: (l + r) / 2, y: (t + b) / 2 }).then((v) => { s.view = v; }, () => {});
  redraw();
}
// Which screens are shown now. What stood on one that is gone goes, and so do the marks where a window moved.
function setScreens({ base: b, others, moved, gone = [] }) {
  base = b;
  for (const [id, f] of pads) if (!others.includes(id) || f.win.closed) pads.delete(id);
  for (const id of others) {
    if (pads.has(id)) continue;
    const win = open('about:blank', id); if (!win) continue;
    win.document.write('<!doctype html><title>Gariki</title><link rel="stylesheet" href="base.css"><link rel="stylesheet" href="overlay.css"><canvas id="ink"></canvas><div id="marks"></div>'); win.document.close();
    const f = face(win, win.document.querySelector('#ink'), win.document.querySelector('#marks')); pads.set(id, f); wire(f, () => id);
    win.document.body.classList.toggle('draw', tool !== 'pointer'); hit(f, tool !== 'pointer');
  }
  const on = [base, ...others]; if (drawing && !on.includes(drawing.on)) drawing = null;
  if (strokes.some((s) => !on.includes(s.on))) drop(strokes.filter((s) => on.includes(s.on))); else redraw();
  setMarks(marks.filter((k) => on.includes(k.on) && !moved.includes(k.on) && !gone.includes(k.of) && !(gone.length && k.moved))); // one they moved may stand on what is gone
}
// The picture under a mark that was taken back must not be sent either.
let dropped = Promise.resolve();
function drop(keep) {
  const before = strokes; strokes = keep; redraw();
  dropped = Promise.all(before.map((s) => s.ready)).then(() => pt.call('views', strokes.filter((s) => !s.sent).map((s) => s.view)));
}
const clearAll = () => { setMarks([]); drop([]); }, undo = () => drop(strokes.slice(0, -1));

// `point`: where the mouse was while the user spoke, drawn only when they did not use the pen.
pt.on('compose', async ({ id, view, point, png, width, height, x, y, w }) => {
  const list = strokes.filter((s) => s.view === view && !s.sent);
  if (!list.length && !point) return pt.call('composed', id, null);
  const bmp = await createImageBitmap(new Blob([png])), c = new OffscreenCanvas(width, height), q = c.getContext('2d'), k = width / w;
  q.drawImage(bmp, 0, 0);
  if (list.length) { q.translate(-x * k, -y * k); paint(q, list, k); } else drawMouse(q, point);
  let out = await c.convertToBlob({ type: 'image/png' }); if (out.size > 1.5e6) out = await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 }); // as in main/picture.js
  pt.call('composed', id, { marks: !!list.length, png: new Uint8Array(await out.arrayBuffer()) });
});

function drawMouse(c, { x, y }) {
  c.lineJoin = 'round';
  for (const [w, col] of [[7, edgeOf(color)], [3.5, color]]) { c.beginPath(); c.arc(x, y, 25, 0, 7); c.lineWidth = w; c.strokeStyle = col; c.stroke(); }
  c.beginPath(); [[0, 0], [0, 23], [6, 17], [10, 26], [14, 24], [10, 16], [18, 16]].forEach(([a, b], i) => c[i ? 'lineTo' : 'moveTo'](x + a, y + b)); c.closePath();
  c.lineWidth = 4; c.strokeStyle = edgeOf(color); c.stroke(); c.fillStyle = color; c.fill();
}

/* ---------- the last seconds as a video, for an agent that can watch one ---------- */
// Two recorders that start one after the other: the older one always holds the last 6 to 12 seconds. In memory only, and gone when sharing stops.
let film = null, filming = null;
async function startFilm() {
  if (!film || !sharing || filming) return;
  const mine = (filming = { reel: [], stop() { clearInterval(this.tick); this.media?.getTracks().forEach((t) => t.stop()); for (const r of this.reel) if (r.state !== 'inactive') r.stop(); this.reel = []; } });
  try {
    const media = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: film, maxWidth: 1280, maxHeight: 1280, maxFrameRate: 5 } } });
    mine.media = media; if (filming !== mine) return mine.stop();
    const add = () => { const r = new MediaRecorder(media, { mimeType: 'video/mp4;codecs=avc1', videoBitsPerSecond: 1200000 }); r.start(); mine.reel.push(r); if (mine.reel.length > 2) mine.reel.shift().stop(); };
    add(); mine.tick = setInterval(add, 6000);
  } catch { if (filming !== mine) return; stopFilm(); film = null; caption('#ai', L.filmFail, true); }
}
function stopFilm() { const f = filming; filming = null; f?.stop(); }
pt.on('clip', async ({ id }) => {
  const reel = filming?.reel || [], r = reel.shift();
  if (!r || r.state === 'inactive') return pt.call('composed', id, null);
  const data = new Promise((done) => { r.ondataavailable = (e) => done(e.data); });
  r.stop(); if (!reel.length) { stopFilm(); startFilm(); }
  pt.call('composed', id, new Uint8Array(await (await data).arrayBuffer()));
});

/* ---------- what the AI shows ---------- */
// "Which one?" can be answered with a click on its number. Held, the number takes the frame along, and a corner changes its size: "I mean here". The AI hears of that with the next words.
const PAD = 5, SMALL = 14;
function markOf(k, i, { win }) {
  const many = marks.length > 1, number = el(many ? 'button' : 'b', { className: 'hit', textContent: k.n }), corners = ['ne', 'se', 'sw'].map((c) => el('i', { className: `hit ${c}` })), e = el('div', { className: 'mark' }, number, ...corners);
  if (many) number.ariaLabel = L.pickMark(k.n);
  const put = () => Object.assign(e.style, px({ left: k.x - PAD, top: k.y - PAD, width: k.w + PAD * 2, height: k.h + PAD * 2 }));
  const pull = (handle, act) => {
    handle.onpointerdown = (ev) => { if (ev.button) return; drag = { x: ev.clientX, y: ev.clientY, was: { ...k } }; handle.setPointerCapture(ev.pointerId); };
    handle.onpointermove = (ev) => { if (!drag?.was || (!drag.moved && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 4)) return; drag.moved = true; act(drag.was, ev.clientX - drag.x, ev.clientY - drag.y); put(); };
    handle.onpointerup = handle.onpointercancel = () => {
      const d = drag; drag = null;
      if (!d?.moved) return;
      k.moved = true; k.told = false; caption('#me', L.markMoved);
      number.moved = true; setTimeout(() => { number.moved = false; }); // the click that follows belongs to the drag
    };
  };
  pull(number, (was, dx, dy) => { k.x = clamp(was.x + dx, 0, win.innerWidth - was.w); k.y = clamp(was.y + dy, 0, win.innerHeight - was.h); });
  for (const [c, h] of ['ne', 'se', 'sw'].map((x, n) => [x, corners[n]])) pull(h, (was, dx, dy) => {
    const right = was.x + was.w, bottom = was.y + was.h;
    if (c === 'sw') { k.x = clamp(was.x + dx, 0, right - SMALL); k.w = right - k.x; } else k.w = clamp(was.w + dx, SMALL, win.innerWidth - was.x);
    if (c === 'ne') { k.y = clamp(was.y + dy, 0, bottom - SMALL); k.h = bottom - k.y; } else k.h = clamp(was.h + dy, SMALL, win.innerHeight - was.y);
  });
  if (many) number.onclick = () => { if (!number.moved) picked(L.pickMark(k.n)); };
  e.style.setProperty('--n', i); put();
  return e;
}
function setMarks(m) { if (drag?.was) drag = null; marks = m; for (const [id, f] of faces()) f.marks.replaceChildren(...m.map((k, i) => k.on === id && markOf(k, i, f)).filter(Boolean)); }
pt.on('marks', (m) => setMarks(m.length ? m : marks.filter((k) => k.moved && !k.told))); // frames they moved for their next words stay until then
let shown = new Map();
const bubble = (e) => el('p', { className: e.who, textContent: e.text });
function drawList(now) {
  list = now;
  if (list.length && !shown.size && S.autoList) $('#panel').hidden = false; // opens by itself with the first entry
  $('#rows').replaceChildren(...(list.length ? list.map((x) => el('button', { className: `r ${x.status}${shown.get(x.id) === x.status + x.text ? '' : ' fresh'}`, title: L.oneOpen, ariaPressed: String(one === x.id), onclick: () => openOne(x.id) }, el('b', { textContent: L[x.status] }), el('span', { textContent: x.text }))) : [el('p', { className: 'none', textContent: L.emptyList })]));
  shown = new Map(list.map((x) => [x.id, x.status + x.text]));
  $('#count').textContent = list.filter((x) => x.status !== 'cancelled').length || '';
  if (one && !list.some((x) => x.id === one)) openOne(one); // the AI took it back: its window closes
  if (one) drawOne();
}
function drawTalk(e) {
  if (e) log.push(e);
  for (const [box, l] of [['#talk', log], ['#oneTalk', log.filter((x) => one && x.item === one)]]) {
    $(box).replaceChildren(...(l.length ? l.map(bubble) : [el('p', { className: 'none', textContent: box === '#talk' ? L.noTalk : L.oneHint })]));
    const s = box === '#talk' ? $(box) : $('#one .body'); if (e) s.scrollTop = s.scrollHeight;
  }
}
pt.on('log', drawTalk);
function tab(talk) { $('#rows').hidden = talk; $('#talk').hidden = !talk; $('#tabList').ariaSelected = String(!talk); $('#tabTalk').ariaSelected = String(talk); if (talk) $('#talk').scrollTop = 1e6; }

// One entry by itself: while its window is open, everything the user says is about that entry.
let oneShot;
function openOne(id) { one = one === id ? null : id; $('#one').hidden = !one; document.body.classList.toggle('single', !!one); oneShot = null; drawList(list); drawTalk(); if (one) $('#one .body').scrollTop = 0; }
function drawOne() {
  const x = list.find((k) => k.id === one);
  $('#one h2').textContent = L.oneTitle(list.indexOf(x) + 1, L[x.status]); $('#oneText').textContent = x.text;
  if (x.shot === oneShot) return;
  oneShot = x.shot; $('#oneShot').hidden = !x.shot;
  if (x.shot) pt.call('shot', x.id).then((src) => { if (one === x.id) { $('#oneShot').hidden = !src; if (src) $('#oneShot').src = src; } });
}

/* ---------- permission while we talk ---------- */
pt.on('permit', (w) => {
  permit = w; $('#permit').hidden = !w; drawState();
  if (!w) return;
  $('#permitWhy').textContent = w.why; $('#permitKind').textContent = L.kinds[w.kind]; $('#permit pre').textContent = w.detail || ''; $('#permit pre').hidden = !w.detail;
  $('#permitHow').textContent = w.risky ? L.mustClick : voice.on ? L.canSay : L.canType;
});
$('#allow').onclick = () => pt.call('permit', permit?.id, true); $('#deny').onclick = () => pt.call('permit', permit?.id, false);

/* ---------- what it costs ---------- */
function drawUse(u) { if (u) used = u; if (used && S.showUse) $('#use').replaceChildren(...usageText(used).split(' · ').filter(Boolean).map((t) => el('span', { textContent: t }))); }
pt.on('usage', drawUse);
setInterval(() => { if (used && used.mode !== 'pc' && voice.on && state === 'listening') { used.seconds++; drawUse(); } }, 1000);

pt.on('list', drawList);
function caption(who, text, bad) {
  $(`${who} span`).textContent = text || ''; $(who).classList.toggle('bad', !!bad); drawCap();
}
// The answer stays until the user says something new.
function heard(t) { voice.hush(); next = null; unheard = false; if ($('#me span').textContent !== t) caption('#ai', ''); caption('#me', t); }
// Without sound, or when something went wrong, the words are all there is.
const drawCap = () => { $('#cap').hidden = !(caps || soundless || unheard || $('#cap .bad span:not(:empty)')); };
const keep = (t) => { unheard = !voice.on; if (t) { rest = voice.live ? '' : t; missed = !voice.on; } };
// One after the other: what the AI says while it looks something up is read to its end, then comes the answer. After 12 seconds that comes anyway.
let next = null, nextAt;
function read(id, t) {
  if (!aloud || !t) return;
  if (next || voice.reading) { if (!next) { clearTimeout(nextAt); nextAt = setTimeout(readNext, 12000); } next = { id, text: [next?.text, t].filter(Boolean).join(' ') }; return; }
  voice.expect(t); pt.call('voice:say', t, id);
}
function readNext() { clearTimeout(nextAt); const n = next; next = null; if (n && aloud) { voice.expect(n.text); pt.call('voice:say', n.text, n.id); } }
pt.on('tell', (id, t) => { agentLine = true; read(id, t); keep(t); caption('#ai', t); });
// `views`: the pictures this answer is about. Marks for another entry wait for theirs.
pt.on('answer', (id, t, views) => { agentLine = true; read(id, t); keep(t); caption('#ai', t); for (const s of strokes) if (s.asked && (s.view == null || views.includes(s.view))) s.sent = true; for (const k of marks) if (k.told) k.moved = k.told = false; redraw(); });
pt.on('error', (m) => { next = null; voice.expect(''); caption('#ai', `${L.failed}: ${friendly(m)}${troubleOf(m) === 'limit' ? ` ${L.listSafe}` : ''}`, true); });
pt.on('models', () => { if (voice.on) return; if (offer || wanted) { wanted = false; offer = { ...offer, state: 'ready' }; drawOffer(); } else if (S.voiceMode === 'pc') { soundless = false; caption('#ai', L.modelsHere); } });
pt.on('unspoken', () => { unheard = true; drawCap(); }); // the free voice could not say it
pt.on('gone', () => caption('#me', L.gone, true));
pt.on('screens', (s) => { if (S) setScreens(s); }); // before that the first answer of the main program tells
// How long they have been waiting, as soon as it is long enough to wonder.
// `looks`: it began to look things up for these words. `sight`: what it looks at.
let since = 0, agent, looks = false, sight = '';
pt.on('busy', (b, what) => { if (!busy || busy === 'wake' || b === 'tidy') since = Date.now(); if (!b) { looks = false; sight = ''; } if (b === 'search') { looks = true; sight = what || sight; } busy = b; drawState(); });
setInterval(() => { if (busy) drawState(); }, 1000);

/* ---------- talking ---------- */
const here = (spoken) => ({ to: permit?.id || 0, entry: one, part, dark: !sharing || (!!spoken && Date.now() < dim) }); // dark: no picture goes with what they say now, even if they share again before it is sent
let part = 0; // goes up when they share again, so that a mark finds the words of its time
let dim = 0; // until then spoken words count as dark: they were in the middle of them when they pressed "share", or began them before
const taken = () => { const at = saidTo ?? here(true); saidTo = null; if (voice.pending !== Infinity) dim = 0; return at; }; // Infinity: they are already saying the next words
let saidTo = null; // the permission card and the entry that were open when the user began to speak
// `about`: tells which marks belong to these words, when words about several entries go out one after the other. `alone`: none of them, they wait for the next words.
let asking = Promise.resolve(); // the last words on their way to the main program
const ask = (...a) => (asking = handOn(...a));
async function handOn(id, text, { alone, typed, at = typed ? here() : taken(), entry = at.entry, to = at.to, dark = at.dark, about, more, rough } = {}) {
  rest = ''; clearTimeout(voice.again); // the answer before this one is not wanted twice
  agentLine = looks = false; sight = ''; heard(text);
  lift();
  for (let d; d !== dropped;) await Promise.all([(d = dropped), ...strokes.map((s) => s.ready)]); // the view under the last stroke must be ready
  if (alone) about = () => false;
  else if (dark) { about = (s) => s.view == null; for (const s of strokes) if (s.view != null && s.entry === entry) s.left = true; } // a mark that has a picture waits for words that may have one,
  else if (!about && strokes.some((s) => s.left && s.entry !== entry)) about = (s) => !s.left || s.entry === entry; // about the same entry
  const mine = about ? strokes.filter(about) : strokes;
  for (const s of mine) s.asked = true;
  const moves = marks.filter((k) => k.moved), moved = (alone || dark) && moves.length ? null : moves; for (const k of moved || []) k.told = true;
  if (aloud && !voice.on && !soundless && !warned) connect(); // the answer will be spoken
  return pt.call('say', id, text, entry, to, !!typed, about && mine.filter((s) => !s.sent && s.view != null).map((s) => s.view), more, rough, moved?.map(({ n, x, y, w, h, on }) => ({ n, x, y, w, h, on })), dark);
}
// In turns, what the user says is kept, with the entry it is about, until they say that it is the AI's turn. Only the answer to a permission card goes at once.
function said(id, text, rough) {
  if (!turns) return ask(id, text, { rough });
  const u = { text, rough, ...taken() }; // a card that opens later was not what they meant
  unsent.push(u); caption('#ai', ''); caption('#me', textOf(unsent)); drawTurn();
  if (permit) pt.call('short', text).then((yes) => { if (yes && unsent.includes(u)) { unsent = unsent.filter((x) => x !== u); drawTurn(); ask(id, text, { at: u, rough }); } });
}
const textOf = (l) => l.map((u) => u.text).join(' ');
async function sendAll(typed) {
  const all = unsent; unsent = []; drawTurn();
  const groups = []; for (const u of all) { const g = groups.findLast(([v]) => v.entry === u.entry); if (g?.[0].dark === u.dark) g.push(u); else groups.push([u]); }
  groups.sort(([a], [b]) => !a.entry - !b.entry); // general words last: "start now" must not come before "but not that one"
  const seen = groups.filter(([u]) => !u.dark), first = all.find((u) => !u.dark); // only words said while they shared get marks
  for (const g of groups) await ask(null, textOf(g), { typed, at: g[0], rough: all.some((u) => u.rough === true) || (all.some((u) => u.rough) && 'late'), more: g !== groups.at(-1), about: !g[0].dark && groups.length > 1 ? (s) => (seen.find(([u]) => u.entry === s.entry && u.part === s.part) || seen.findLast(([u]) => u.entry === s.entry) || (!s.left && !groups.some(([u]) => u.entry === s.entry) && seen.find(([u]) => u === first))) === g : undefined });
}
async function sendTurn() {
  if (!turns || $('#sendTurn').disabled) return;
  $('#sendTurn').disabled = true; await voice.settled(); $('#sendTurn').disabled = false; // the last words may still be on their way
  sendAll();
}
function drawTurn() { $('#sendTurn').classList.toggle('ready', unsent.length > 0); $('#sendTurn').hidden = !turns || (S.me !== 'voice' && !wantMic && !unsent.length); } // who only types ends each turn with Enter
const voice = new Voice({
  onLevel: (v) => drawBars($('#level').children, v),
  onState: (s, m, unread) => { if (s === 'down') { rest = [unread || rest, next?.text].filter(Boolean).join(' '); next = null; return again(m) || down(m); } state = s; if (s === 'idle') wantMic = false; if (s === 'listening') { lived = true; offer = null; drawOffer(); if ($('#ai span').textContent === L.relink) caption('#ai', before); } drawState(); if (s === 'idle') caption('#ai', L.idle(S.quiet)); },
  onHeard: (t) => { heard(textOf([...unsent, { text: t }])); },
  onPoint: () => { if (!sharing) dim = Infinity; saidTo ??= here(true); saidTo.dark ||= !sharing; pt.call('point'); },
  // The caption shows the agent's own words; the voice model's words only when it speaks by itself.
  onSaid: (t) => { if (t == null) { agentLine = false; if (!voice.heard.trim()) { saidTo = null; if (!voice.pending) dim = 0; } } else if (!agentLine && !busy) caption('#ai', t); },
  onAsk: (id, text, rough) => { const at = saidTo; said(id, text, rough); if (voice.pending) saidTo = at; }, // the next words were begun before these were understood
  onEcho: () => caption('#me', L.echo, true),
  onWeak: () => caption('#me', L.weak, true),
  onMute: () => { unheard = true; drawCap(); },
  onRead: () => readNext(),
  waits: () => busy && !permit, // nobody there to answer: let the call end
});

function drawState() {
  // Three things the user can always tell apart: is it hearing me, does it see my screen, is it at work.
  $('#state').hidden = !permit && !busy; $('#state').className = permit ? 'waiting' : ''; 
  const s = permit || !busy ? 0 : Math.floor((Date.now() - since) / 1000), text = permit ? L.waiting : s >= 25 && !['tidy', 'wake'].includes(busy) && !looks ? L.slow : busy === 'tidy' ? L.stage.tidy(NAMES[agent]) : L.stage[busy] || '';
  if ($('#stateText').textContent !== text) $('#stateText').textContent = text; // it is read aloud when it changes
  $('#stateWhat').textContent = permit || !looks ? '' : sight; $('#later').hidden = !!permit || !looks || s < 8;
  $('#stateTime').textContent = s >= 8 || (s && busy === 'tidy') ? L.time(Math.floor(s / 60), s % 60) : '';
  const mic = voice.mic && state === 'listening' ? 'On' : wantMic && (voice.on || state === 'connecting') ? 'Wait' : 'Off';
  $('#mic').className = `wide ${{ On: 'live', Wait: 'soon', Off: 'off' }[mic]}`; $('#micText').textContent = L[`mic${mic}`]; $('#mic').setAttribute('aria-pressed', mic !== 'Off');
  $('#share').className = `wide ${sharing ? 'live' : 'off'}`; $('#shareText').textContent = sharing ? L.sharingOn : L.sharingOff; $('#share').setAttribute('aria-pressed', sharing);
  $('#miniMic').className = $('#mic').className; $('#miniShare').className = $('#share').className; $('#mini').setAttribute('aria-label', [L.unfold, $('#micText').textContent, $('#shareText').textContent].join(', '));
  drawTurn(); drawCap();
}
// Brings the voice in line with the microphone button and the sound button. Neither: no call, and nothing is used.
// One change at a time: two at once would open the microphone twice. roomAsked: the start screen looked at the limit, as it does for a voice.
let roomAsked = false, turn = Promise.resolve();
const connect = () => (turn = turn.then(adjust));
async function adjust() {
  try {
    if (!wantMic && !aloud) voice.close(); else if (voice.on) await voice.listen(wantMic); else {
      // A later call must not go on with credits they bought, unless they said so.
      const r = (lived || back || !roomAsked) && !credits && S.voiceMode === 'subscription' ? await pt.call('room').catch(() => null) : null;
      if ((!wantMic && !aloud) || $('#end').disabled) return;
      if (r?.out) return down('');
      await voice.open(S.voiceMode, wantMic);
    }
  } catch (e) {
    const m = why(e);
    if (again(m)) return;
    hadMic = wantMic; wantMic = false; soundless = m !== 'no-mic'; // without a microphone the AI can still speak
    $('#typing').hidden = false; // the way that is left
    caption('#ai', { 'no-mic': L.noMic, 'no-key': L.noKey, 'no-models': L.noModels, 'models-soon': L.modelsSoon }[m] || (m === 'closed' ? L.noVoice : `${L.noVoice} (${friendly(m)})`), true);
    if (m !== 'no-mic') noVoice(m);
  }
  drawState();
}
// A call lasts two hours at most, and a line can break: it comes back by itself, with the microphone as it was. Three times in a minute, then the user is told.
let lived = false, back = false, broke = [], relink, before = '', rest = '', missed = false, credits = false; // before: the caption until then; rest: an answer the voice still has to read, `missed`: and only we can give it to it; credits: they agreed to use credits they bought
function again(m) {
  broke = broke.filter((t) => Date.now() - t < 60000);
  if (!lived || S.voiceMode === 'pc' || /^no-/.test(m) || ![undefined, 'offline'].includes(troubleOf(m)) || broke.length > 2 || $('#end').disabled) return false;
  broke.push(Date.now()); state = 'connecting'; soundless = missed = true; if ($('#ai span').textContent !== L.relink) before = $('#ai span').textContent; caption('#ai', L.relink, true); drawState();
  clearTimeout(relink); relink = setTimeout(async () => {
    if (state !== 'connecting' || voice.on || $('#end').disabled) return;
    soundless = false; await connect();
    if (!voice.live || !rest || !missed) return;
    if (aloud) { voice.expect(rest); pt.call('voice:say', rest); } rest = '';
  }, broke.length * 1000);
  return true;
}
// They switched something off meanwhile: then nothing comes back by itself.
function noRelink() { clearTimeout(relink); if ($('#ai span').textContent === L.relink) caption('#ai', before); }
let unread = ''; // what the AI said last, when nobody could read it out
function down(m) {
  unread = rest || ($('#ai span').textContent === L.relink ? before : '');
  state = 'down'; rest = ''; hadMic = wantMic; wantMic = false; drawState(); caption('#ai', `${L.down} ${unread}`.trim(), true);
  if (S.voiceMode !== 'pc') { soundless = true; noVoice(m, true); }
}
// The limit may run low while they talk, or was low before they went on with one press.
let toldLow = false;
async function lookRoom() {
  if (toldLow || !(agent === 'codex' || (voice.on && S.voiceMode === 'subscription'))) return;
  const r = await pt.call('room').catch(() => null); if (!r) return;
  const low = r.left <= 10;
  if (low && !r.out) caption('#me', L.low(r.left) + backAt(r), true);
  toldLow = low;
}
setTimeout(lookRoom, 5000); setInterval(lookRoom, 300000);
// The voice is gone. If that is because the plan or the credits are used up, or its files are missing, they learn it here and can go on with the free voice of this PC.
// `open`: the call was running. A line that only broke comes back with the microphone button, or with the next answer.
let offer = null, wanted = false, hadMic = false, asked = false; // asked: the card says that the microphone button goes on with their credits; offer: { why, state: 'list' | 'ready' | 'get' | 'busy' | 'fail', percent, mb }; wanted: they asked for the files here
async function noVoice(m, open) {
  const sub = S.voiceMode === 'subscription', r = sub ? await pt.call('room').catch(() => null) : null;
  if (voice.on) return; // they were faster
  const out = troubleOf(m) === 'limit' || !!(r?.out && (open || !r.paid)), both = out && sub && agent === 'codex' && !r?.paid;
  const pays = out && !!r?.paid;
  if (open && !out) { soundless = false; return; }
  // It stands in the card: the caption goes on with what the AI says.
  const told = out ? (both ? L.downBoth : sub ? L.downLimit : L.downCredit) + backAt(r) + (pays ? ` ${L.outPaid}` : '') : '';
  if (out) { if ($('#ai').classList.contains('bad')) caption('#ai', open ? unread : ''); $('#typing').hidden = false; }
  if (S.voiceMode === 'pc' && !['no-models', 'models-soon'].includes(m)) return;
  const s = await pt.call('spare');
  asked = pays; // only now do they read it
  offer = { why: told, state: both ? 'list' : s.ready ? 'ready' : s.busy ? 'busy' : 'get', mb: s.mb }; drawOffer();
}
function drawOffer() {
  $('#offer').hidden = !offer; if (!offer) return;
  const { state: s, percent = 0, mb } = offer, [text, go] = { list: ['', L.offerList], ready: [L.offerPc, L.offerGo], get: [L.offerGet, L.offGet(mb)], busy: [L.getting(percent), L.offStop], fail: [L.offFail, L.gettingAgain] }[s];
  if ($('#offer span').textContent !== text) $('#offer span').textContent = text; if ($('#offer b').textContent !== (offer.why || '')) $('#offer b').textContent = offer.why || ''; // it is read aloud when it changes
  $('#offerGo').textContent = go; $('#offerNo').textContent = s === 'list' ? L.close : L.offerNo;
}
$('#offerNo').onclick = () => { offer = null; drawOffer(); pt.call('focus'); if (!$('#typing').hidden) $('#text').focus(); };
$('#offerGo').onclick = async () => {
  const s = offer.state;
  if (s === 'list') { offer = null; drawOffer(); return $('#end').click(); }
  if (s === 'busy') return pt.call('offline:cancel');
  if (s === 'ready') {
    offer = null; drawOffer(); S.voiceMode = 'pc'; costKnown = true; soundless = false; warned = false;
    wantMic = hadMic; muted = !wantMic; pt.call('muted', muted); drawUse(await pt.call('voice:pc')); caption('#ai', ''); return connect();
  }
  wanted = true; offer = { ...offer, state: 'busy', percent: 0 }; drawOffer();
  try { await pt.call('offline:get'); } catch (e) { wanted = false; if (offer) { offer.state = /abort/i.test(why(e)) ? 'get' : 'fail'; drawOffer(); } }
};
pt.on('offline', (p) => { if (offer?.state !== 'busy') return; if (p == null) offer.state = 'get'; else offer.percent = p; drawOffer(); });
// The start screen told them what the voice costs and who gets it only if a voice was on there. Else the first press says so, and the second one starts it.
// `ai`: will the answers be spoken. bothKnown: they also know that then the answers go there, if they do.
function mayCost(ai = aloud) { const both = ai && (S.voiceMode === 'api' || (S.voiceMode === 'subscription' && S.mouth !== 'pc')); if (costKnown && (!both || bothKnown)) return true; costKnown = true; bothKnown ||= both; caption('#ai', `${S.voiceMode === 'api' ? `${L.apiPay}. ` : ''}${L.noticeVoice(both)} ${L.pressAgain}`, true); return false; }
function toggleMic() {
  if (!wantMic && !mayCost()) return;
  if (!wantMic) { warned = false; credits ||= asked; } // they go on after all; the screen stays off until they share it again
  noRelink();
  wantMic = !wantMic; muted = !wantMic; soundless = false; pt.call('muted', muted);
  if (muted && state === 'connecting') voice.close(); // off means off, also while it is still opening
  if (wantMic || (aloud && voice.on)) connect(); else { voice.close(); drawState(); } // one that only speaks opens with the next question
}
// Sound and captions: at least one of them is always on.
function setAnswer(ai, captions) {
  if (ai !== 'voice') next = null;
  aloud = ai === 'voice'; caps = captions || !aloud; $('#speaker').muted = !aloud; if (!aloud) voice.hush();
  for (const [b, on] of [['#aloud', aloud], ['#capt', caps]]) { $(b).classList.toggle('off', !on); $(b).setAttribute('aria-pressed', on); }
  $('#capt').disabled = !aloud; // without sound the words are all there is, so they stay
  $('#aloudText').textContent = aloud ? L.soundOff : L.soundOn;
  drawCap();
}
function pickAnswer(ai, captions) { setAnswer(ai, captions); soundless = false; pt.call('settings:set', { ai, captions }); if (voice.on) connect(); }

/* ---------- toolbar ---------- */
for (const b of document.querySelectorAll('#bar button[data-tip]')) {
  const tip = $('#tip');
  b.onmouseenter = () => {
    // In the standing bar the words of these two do not fit, so they are in the tip.
    tip.replaceChildren([b.getAttribute('aria-label'), upright && b.matches('.wide') && b.querySelector('span').textContent].filter(Boolean).join(': '), b.dataset.key ? el('small', { textContent: b.dataset.key }) : '');
    beside(tip, b, 12); tip.classList.add('show');
  };
  b.onmouseleave = b.onmousedown = () => tip.classList.remove('show');
}
for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => setTool(b.dataset.tool);
$('#mouse').onclick = () => setTool('pointer'); $('#draw').onclick = () => setTool(shape);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
// Puts a tip or a menu next to a button of the bar, on the side with more room, and never off the screen.
function beside(box, button, gap) {
  const b = button.getBoundingClientRect(), bar = $('#dock').getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
  const [x, y] = upright
    ? [bar.left + bar.width / 2 < innerWidth / 2 ? bar.right + gap : bar.left - gap - w, box === $('#tip') ? b.top + (b.height - h) / 2 : b.top - 7]
    : [box === $('#tip') ? b.left + (b.width - w) / 2 : b.left - 7, bar.top > innerHeight / 2 ? bar.top - gap - h : bar.bottom + gap];
  const left = clamp(x, 6, innerWidth - w - 6), cap = words.getBoundingClientRect(); let top = clamp(y, 6, innerHeight - h - 6);
  // A menu stays off the words: the AI may just have asked something.
  if (box !== $('#tip') && cap.height && left < cap.right && left + w > cap.left && top < cap.bottom && top + h > cap.top) { const over = cap.top - gap - h, under = cap.bottom + gap; if (over >= 6) top = over; else if (under + h <= innerHeight - 6) top = under; }
  Object.assign(box.style, { left: `${left}px`, top: `${top}px` });
}
function closePops() { for (const p of document.querySelectorAll('.pop')) p.hidden = true; }
function pop(button, box, fill) { button.onclick = () => { const open = box.hidden; closePops(); box.hidden = !open; $('#tip').classList.remove('show'); if (open) { fill?.(); beside(box, button, 9); } }; }
pop($('#shapeMore'), $('#shapes')); pop($('#more'), $('#menu'));
$('#undo').onclick = undo; $('#clear').onclick = clearAll; $('#mic').onclick = toggleMic;
$('#aloud').onclick = () => { closePops(); if (!aloud && !mayCost(true)) return; pickAnswer(aloud ? 'chat' : 'voice', true); }; $('#capt').onclick = () => pickAnswer('voice', !caps);
function setShare(on) {
  if (on !== sharing && voice.live && (saidTo || voice.pending || voice.heard.trim() || (voice.mode !== 'pc' && Date.now() - voice.loud < 1500))) { dim = voice.pending ? Infinity : Date.now() + 3000; if (saidTo) saidTo.dark = true; }
  if (on && !sharing) part++;
  sharing = on; drawState(); if (on) startFilm(); else stopFilm();
}
let tries = 0; // a lock of the PC takes back what was still on its way
$('#share').onclick = () => { const on = !sharing, mine = ++tries; if (!on) setShare(false); pt.call('share', on, Date.now()).then(() => on && mine === tries && setShare(true)); }; // on: only when the main program lets the film begin
// Another screen or window, or several at once, while the talk goes on.
let targets = [], many = false, showing = Promise.resolve();
pop($('#screens'), $('#shown'), async () => {
  many = targets.length > 1; $('#manyAsk').hidden = true; $('#shownList').inert = false; $('#shownList').replaceChildren(el('p', { className: 'none', textContent: L.checking })); drawMany();
  const seen = await pt.call('targets').catch(() => []);
  if (!$('#shown').hidden) drawShown(seen);
});
function drawMany(seen) { $('#howMany').replaceChildren(...howMany(many, (v) => { many = v; $('#manyAsk').hidden = true; $('#shownList').inert = false; showing.then(() => { if (!many && targets.length > 1) pick([targets[0]], seen); return showing; }).then(() => drawShown(seen)); })); }
function drawShown(seen = []) { drawMany(seen); const top = $('#shownList').scrollTop; $('#shownList').replaceChildren(...tiles(seen, targets, many, (next) => pick(next, seen))); $('#shownList').scrollTop = top; beside($('#shown'), $('#screens'), 9); }
function pick(next, seen) {
  if (next.length < 2 || S.manySeen) return setShown(next, seen);
  $('#manyAsk').hidden = false; $('#shownList').inert = true; $('#manyOk').focus();
  const done = (ok) => { $('#manyAsk').hidden = true; $('#shownList').inert = false; if (!ok) return drawShown(seen); S.manySeen = true; pt.call('settings:set', { manySeen: true }); setShown(next, seen); };
  $('#manyOk').onclick = () => done(true); $('#manyNo').onclick = () => done(false);
}
// One change at a time: each one starts from what the one before it left.
function setShown(next, seen) {
  showing = showing.then(async () => {
    const was = film; stopFilm(); film = null; // what it holds is of the screens before
    try {
      const { lost, film: f } = await pt.call('show', next.map(({ displayId, windowId, owner, name }) => ({ displayId, windowId, owner, name })));
      targets = next; if (strokes.some((s) => lost.includes(s.view))) drop(strokes.filter((s) => !lost.includes(s.view)));
      film = f; startFilm(); caption('#me', L.shows(next.map(targetName).join(', ')));
    } catch { film = was; startFilm(); caption('#me', L.gone, true); if (!$('#shown').hidden) drawShown(seen); }
  });
}
const togglePanel = () => { $('#panel').hidden = !$('#panel').hidden; }; $('#lists').onclick = $('#fold').onclick = togglePanel;
new MutationObserver(() => { const open = !$('#panel').hidden; $('#lists').setAttribute('aria-label', open ? L.listClose : L.listOpen); $('#lists').setAttribute('aria-expanded', open); }).observe($('#panel'), { attributes: true, attributeFilter: ['hidden'] });
$('#tabList').onclick = () => tab(false); $('#tabTalk').onclick = () => tab(true); $('#oneClose').onclick = () => openOne(one);
$('#oneForm').onsubmit = (e) => { e.preventDefault(); const i = $('#oneForm input'), t = i.value.trim(); if (t) typed(t); i.value = ''; };
for (const i of document.querySelectorAll('input')) i.onfocus = () => pt.call('focus');
$('#type').onclick = () => { closePops(); if (one) return $('#oneForm input').focus(); $('#typing').hidden = !$('#typing').hidden; if (!$('#typing').hidden) { pt.call('focus'); $('#text').focus(); } };
$('#typing').onsubmit = (e) => { e.preventDefault(); const t = $('#text').value.trim(); if (t) typed(t); $('#text').value = ''; };
$('#later').onclick = () => ask(null, L.laterSay, { typed: true, alone: true }); // what they are still saying waits
const picked = (text) => { if (!unsent.length) return typed(text); unsent.push({ text, ...here() }); caption('#me', textOf(unsent)); drawTurn(); }; // part of what they are still saying: only they end their turn
function typed(text) { const alone = !unsent.length; unsent.push({ text, ...here() }); sendAll(alone); }
let torn = false; // words were lost when they ended, also if they ended once more after that
$('#end').onclick = async () => {
  $('#end').disabled = true; noRelink(); stopFilm(); wantMic = false; pt.call('shut'); // from this press on no new picture
  const settled = voice.settled(true); drawState(); // the microphone is off from here on
  torn = await settled || torn; await asking;
  for (let i = 0; i < 40 && (!i || busy === 'look'); i++) await new Promise((r) => setTimeout(r, 80)); // this window draws their marks into the picture, so it stays until that is done
  voice.close(); $('#end').disabled = false;
  if (!unsent.length || warned) return pt.call('finish', torn);
  // Only their words wait. Nothing new of the screen goes with them, and no voice starts again.
  warned = true; setShare(false); caption('#ai', L.unsent, true);
}; $('#sendTurn').onclick = sendTurn; $('#foldBar').onclick = () => fold(true);
const onKey = (e) => { if (e.key === 'Escape') { if (!$('#shown').hidden) closePops(); else if (one) openOne(one); else if (!$('#typing').hidden && !S.typing && S.me === 'voice') $('#typing').hidden = true; else setTool('pointer'); } if ((MAC ? e.metaKey : e.ctrlKey) && e.key === 'z' && e.target.tagName !== 'INPUT') undo(); };
// `held`: Ctrl of this very shortcut may have brought the pen already.
const ON_KEY = { end: () => $('#end').click(), mic: toggleMic, undo, clear: clearAll, send: sendTurn, fold: () => fold(!folded), pen: () => setTool(tool === 'pointer' || held ? shape : 'pointer') };
pt.on('key', (k) => ON_KEY[k]());
// Whoever stands at a locked PC is not talking to us.
pt.on('locked', () => { if (!S) return; tries++; hadMic = false; noRelink(); if (!wantMic && !sharing) return; voice.hush(); if (wantMic && !voice.mic) voice.close(); /* Windows is still opening the microphone */ if (wantMic) toggleMic(); if (sharing) $('#share').click(); caption('#ai', L.locked, true); });

let drag = null;
function movable(handle, box) {
  handle.onpointerdown = (e) => { if (e.target.closest('button')) return; const r = box.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; handle.setPointerCapture(e.pointerId); };
  handle.onpointermove = (e) => { if (!drag) return; const r = box.getBoundingClientRect(); Object.assign(box.style, { left: `${clamp(e.clientX - drag.dx, 0, innerWidth - r.width)}px`, top: `${clamp(e.clientY - drag.dy, 0, innerHeight - r.height)}px`, position: 'fixed', right: 'auto', bottom: 'auto', translate: 'none' }); place(); };
  handle.onpointerup = handle.onpointercancel = () => { drag = null; };
}
movable($('#panel .ph'), $('#panel')); movable($('#one .ph'), $('#one'));

/* ---------- where the toolbar is ---------- */
// The bar stands where the user put it. Captions, state and text box have a box of their own, so nothing that comes or goes can move it.
let at = null, upright = false, folded = false;
const dock = $('#dock'), words = $('#words'), px = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? `${v}px` : v]));
function home() {
  const w = dock.offsetWidth, h = dock.offsetHeight, saved = S.barAt[S.bar];
  at = saved ? { x: saved.x * innerWidth, y: saved.y * innerHeight } : upright ? { x: 20, y: (innerHeight - h - $('#use').offsetHeight) / 2 } : { x: (innerWidth - w) / 2, y: innerHeight - h - 56 };
  place();
}
function place() {
  if (!at) return;
  const w = dock.offsetWidth, h = dock.offsetHeight, GAP = 10, EDGE = 12, OUT = 9, x = clamp(at.x, 0, innerWidth - w - OUT), y = clamp(at.y, OUT, innerHeight - h); // OUT: the fold button stands out that far
  Object.assign(dock.style, px({ left: x, top: y }));
  const useH = $('#use').offsetHeight && $('#use').offsetHeight + 8, low = y + h + useH > innerHeight; $('#use').style.visibility = low && y < useH ? 'hidden' : ''; $('#use').classList.toggle('up', low);
  // Lying: words above the bar in the lower half of the screen, else below it. Standing: at its side, near the bottom.
  const above = y + h / 2 > innerHeight / 2, left = x + w / 2 < innerWidth / 2, use = above === low ? useH : 0;
  let lo = EDGE, hi = innerWidth - EDGE;
  if (upright) { if (left) lo = x + w + GAP; else hi = x - GAP; }
  const put = () => { const H = words.offsetHeight; return upright ? innerHeight - Math.min(56, innerHeight - y - h) - H : above ? y - GAP - use - H : y + h + GAP + use; };
  words.style.maxWidth = `${hi - lo}px`;
  const top = put(), bottom = top + words.offsetHeight;
  for (const p of [$('#one'), $('#permit'), $('#panel')]) { // the words keep clear of the open panels
    const r = p.getBoundingClientRect();
    if (p.hidden || !words.offsetHeight || r.bottom < top || r.top > bottom) continue;
    if (r.right < innerWidth / 2) lo = Math.max(lo, r.right + EDGE); else if (r.left > innerWidth / 2) hi = Math.min(hi, r.left - EDGE);
  }
  words.style.maxWidth = `${hi - lo}px`;
  const W = words.offsetWidth, wx = upright ? (left ? lo : hi - W) : x + w / 2 - W / 2;
  Object.assign(words.style, px({ left: clamp(wx, lo, Math.max(lo, hi - W)), top: clamp(put(), 0, innerHeight - words.offsetHeight) }));
}
// A narrow screen: standing it fits, whatever the settings say.
function narrow() { if (upright || folded || dock.offsetWidth <= innerWidth - 24) return; S.bar = 'v'; upright = true; document.body.classList.add('upright'); $('#mic').style.width = $('#share').style.width = ''; home(); }
function fold(on, keep = true) { folded = on; closePops(); $('#tip').classList.remove('show'); $('#bar').hidden = on; $('#mini').hidden = !on; narrow(); place(); if (keep) pt.call('settings:set', { folded: on }); }
// The point the user took hold of stays under the mouse. A press on the folded bar that does not move opens it.
for (const g of [$('#grip'), $('#mini')]) {
  g.onpointerdown = (e) => { if (e.button) return; const r = dock.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY }; g.setPointerCapture(e.pointerId); };
  g.onpointermove = (e) => { if (!drag || (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4)) return; drag.moved = true; $('#tip').classList.remove('show'); at = { x: e.clientX - drag.dx, y: e.clientY - drag.dy }; place(); };
  g.onpointerup = g.onpointercancel = () => {
    const d = drag; drag = null;
    if (!d?.moved) return;
    g.moved = true; setTimeout(() => { g.moved = false; }); // the click that follows belongs to the drag
    const r = dock.getBoundingClientRect(); at = { x: r.left, y: r.top };
    S.barAt = { ...S.barAt, [S.bar]: { x: r.left / innerWidth, y: r.top / innerHeight } }; pt.call('settings:set', { barAt: S.barAt });
  };
}
$('#mini').onclick = () => { if (!$('#mini').moved) fold(false); };
new ResizeObserver(place).observe(words); for (const e of [dock, $('#use'), $('#one'), $('#panel'), $('#permit')]) new ResizeObserver(place).observe(e);
addEventListener('resize', () => { if (at) { home(); narrow(); } });
// A button whose words change keeps the width of its longest ones.
function steady(button, span, texts) { const was = span.textContent, c = button.className; let w = 0; for (const [cls, t] of texts) { button.className = `wide ${cls}`; span.textContent = t; w = Math.max(w, button.offsetWidth); } button.style.width = `${w}px`; span.textContent = was; button.className = c; }

pt.call('overlay').then((o) => { S = o.settings; log = o.log; useLang(S.lang); for (const b of document.querySelectorAll('#bar button')) b.removeAttribute('title'); setAnswer(S.ai, S.captions); muted = o.muted; wantMic = S.me === 'voice' && !muted; roomAsked = (S.me === 'voice' || S.ai === 'voice') && !o.quiet; bothKnown = S.ai === 'voice'; costKnown = S.voiceMode === 'pc' || S.me === 'voice' || S.ai === 'voice'; drawList(o.list); tab(false); drawTalk(); drawUse(o.usage); film = o.film; agent = o.agent; if (o.busy) { busy = o.busy; since = Date.now(); } setShare(o.sharing); soundless = o.quiet; credits = o.credits; back = o.back; targets = o.targets; wire(main, () => base); setScreens({ ...o.screens, moved: [] }); $('#typing').hidden = !S.typing && S.me === 'voice' && !o.quiet; $('#cap').dataset.size = S.capSize; color = penOf(S.penColor); line = WIDTH[S.penWidth] || WIDTH.m; $('#use').hidden = !S.showUse;
  for (const [b, k] of [['#draw', 'keyPen'], ['#mic', 'keyMic'], ['#undo', 'keyUndo'], ['#clear', 'keyClear'], ['#foldBar', 'keyFold']]) $(b).dataset.key = keyLabel(S[k]);
  turns = S.talk === 'turn'; $('#sendTurn').title = keyLabel(S.keySend); upright = S.bar === 'v'; document.body.classList.toggle('upright', upright);
  setTool(S.penTool); setTool('pointer'); caption('#ai', o.taken.length ? L.takenKeys(o.taken.map(keyLabel).join(', ')) : S.me !== 'voice' || o.quiet ? L.helloChat(keyLabel(S.hold)) : muted ? L.helloMuted : turns ? L.helloTurn(keyLabel(S.keySend)) : L.hello(keyLabel(S.hold)));
  document.fonts.ready.then(() => { if (!upright) { steady($('#mic'), $('#micText'), [['live', L.micOn], ['soon', L.micWait], ['off', L.micOff]]); steady($('#share'), $('#shareText'), [['live', L.sharingOn], ['off', L.sharingOff]]); }
    fold(S.folded, false); home(); if (S.me !== 'voice' && !folded) $('#text').focus(); });
  if (o.noFilm) caption('#me', L.filmFail, true);
  if (wantMic) connect(); else drawState(); });
