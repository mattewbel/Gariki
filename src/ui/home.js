let starting = false, ran = false, S, all = [], failed = [], limit = 40, older = false, seen = [], many = false, picked = { targets: [] }, review, place = '', chose = {}, ticks = new Map(), only = '';
// Who each voice sounds like: its half of the list, its words in L.tones, its name. OpenAI and Supertonic do not say it for these, so it comes from measuring their pitch.
const VOICE = {
  juniper: ['female', 'open'], vale: ['female', 'bright'], maple: ['female', 'cheerful'], glimmer: ['female', 'savvy'], fathom: ['male', 'easy'], orbit: ['male', 'calm'], cove: ['male', 'composed'], ember: ['male', 'confident'], breeze: ['neutral', 'animated'],
  noeul: ['female', 'korean', 'Noeul'], sandeul: ['male', 'korean', 'Sandeul'], gleam: ['female', 'american', 'Gleam'], meridian: ['male', 'american', 'Meridian'], halo: ['female', 'british', 'Halo'], vesper: ['male', 'british', 'Vesper'],
  F1: ['female', 'mid'], F2: ['female', 'high'], F3: ['female', 'low'], F4: ['female', 'mid'], F5: ['female', 'lowCalm'], M1: ['male', 'lively'], M2: ['male', 'low'], M3: ['male', 'low'], M4: ['male', 'mid'], M5: ['male', 'lowest'],
};
// What the account calls the voices made for one language, and the countries it names.
const ACCENT = { ko: 'Korean', en: 'English', ja: 'Japanese', es: 'Spanish', fr: 'French', de: 'German', pt: 'Portuguese' }, REGION = { Spain: 'ES', Mexico: 'MX', Argentina: 'AR', Brazil: 'BR', Australia: 'AU', India: 'IN', Ireland: 'IE', 'United Kingdom': 'GB', 'United States': 'US' };
const COMPANY = { codex: 'OpenAI', claude: 'Anthropic', agy: 'Google' };
// Our own texts may hold **strong words**.
const rich = (t) => t.split('**').map((x, i) => (i % 2 ? el('b', { textContent: x }) : x));
const show = (id) => { stopTest(); stopTry(); for (const m of document.querySelectorAll('main')) m.hidden = m.id !== id; $('#gear').hidden = $('#history').hidden = !['pick', 'view'].includes(id); };
const ago = (t) => { const m = Math.round((t - Date.now()) / 60000), f = new Intl.RelativeTimeFormat(S.lang, { numeric: 'auto' }); return m > -1 ? L.now : m > -60 ? f.format(m, 'minute') : m > -1440 ? f.format(Math.round(m / 60), 'hour') : f.format(Math.round(m / 1440), 'day'); };
const confirmBox = (id) => new Promise((r) => { const d = $(id); d.returnValue = 'no'; d.onclose = () => r(d.returnValue === 'ok'); d.showModal(); });
const save = async (patch) => { S = { ...S, ...(await pt.call('settings:set', patch)) }; };

// What is left of the ChatGPT plan, which pays for the plan voice and for Codex. null: not known, or it does not matter.
let room = null;
const onPlan = (agent) => agent === 'codex' || (talks() && S.voiceMode === 'subscription');
const askRoom = (then) => pt.call('room').catch(() => null).then((r) => { room = r; then(); });
const namesOf = (l) => l.map((t) => targetName(t).slice(0, 40)).join(', ');
function note(bad) {
  const { session: s, targets: t } = picked, speaks = talks();
  $('#view .with').textContent = s ? (s.id ? `${NAMES[s.agent]} · ${s.title}` : s.about) : '';
  $('#note').textContent = bad || (t.length ? L.shows(namesOf(t)) : L.pickWhat);
  $('#note').className = bad ? 'bad' : '';
  const cost = speaks && ({ api: L.apiPay, pc: L.useFree }[S.voiceMode] || L.sub);
  $('#cost').textContent = [cost, s && L.aiUse(NAMES[s.agent]), s?.id && Date.now() - s.updated < 300000 && L.busyHint].filter(Boolean).join(' · '); // changed a moment ago: it may still be at work
  $('#low').textContent = !s || !room || !onPlan(s.agent) || room.left > 10 ? '' : (room.out ? L.outTitle + '.' : L.low(room.left)) + backAt(room) + (room.paid ? ` ${L.outPaid}` : '');
  $('#start').disabled = !s || !t.length || starting; $('#resume').disabled = starting;
}
// Step two. The windows may have changed since the list of step one was made.
function pickScreen(s) { picked.session = s; show('view'); note(); loadTargets(); drawTalk(); askRoom(note); }
// The model and the level for this talk: `s.talk` once they chose here, also the time before, else what the settings say.
const talkOf = (s) => (s.talk ??= S.last?.agent === s.agent && S.last.id === s.id ? S.last.talk : undefined) || { model: S.models[s.agent], effort: S.efforts[s.agent] };
// In Orca one session may hold several AIs, each with a conversation of its own: which of them to talk to.
const groupOf = (s) => { const g = all.map((x) => [x, ...(x.with || [])]).find((l) => l.some((x) => s.id && x.agent === s.agent && x.id === s.id)); return g || [s]; };
function drawWho(s) {
  const g = groupOf(s), name = (x) => { const l = g.filter((y) => y.agent === x.agent); return NAMES[x.agent] + (l.length > 1 ? ` ${l.indexOf(x) + 1}` : ''); }, now = g.findIndex((x) => x.agent === s.agent && x.id === s.id);
  $('#who').hidden = g.length < 2; if (g.length < 2) return;
  $('#whoAi').replaceChildren(...g.map((x, i) => el('label', { title: x.title }, radio('whoAi', i === now, () => { picked.session = x; note(); drawTalk(); $('#whoAi input:checked').focus(); }), name(x))));
  $('#whoHint').textContent = now ? L.whoHelper(s.title) : L.whoMain;
}
async function drawTalk() {
  drawWho(picked.session);
  const s = picked.session, m = $('#talkModel'), e = $('#talkEffort');
  let list = [], own = s.was || {}, wait = true; // until both answers are here
  const draw = () => {
    const now = talkOf(s), named = (id) => list.find((x) => x.id === id)?.name || id, other = now.model && now.model !== own.model ? now.model : '';
    m.replaceChildren(new Option(s.id ? L.asWas(named(own.model)) : L.asNew, ''), ...list.filter((x) => x.id !== own.model).map((x) => new Option(x.name, x.id)), ...(other && !list.some((x) => x.id === other) ? [new Option(other, other)] : [])); m.value = other;
    if (wait) m.append(Object.assign(new Option(L.checking), { disabled: true }));
    const known = list.find((x) => x.id === (other || own.model)), has = known?.efforts || ['low', 'medium', 'high'];
    e.replaceChildren(...(other || !s.id ? [] : [new Option(L.asWas(levelName(own.effort)), '')]), ...has.map((x) => new Option(levelName(x), x)));
    if (now.effort && !has.includes(now.effort) && !known) e.append(new Option(levelName(now.effort), now.effort));
    e.value = now.effort; if (e.selectedIndex < 0) e.selectedIndex = 0;
    e.hidden = e.previousElementSibling.hidden = !e.options.length;
    s.shown = { model: m.value, effort: e.value }; // the talk starts with what they see
    // What they get to see, when a video was wished for.
    const model = other || own.model || '', film = s.agent === 'agy' && (!model || /^gemini/.test(model));
    $('#sends').textContent = S.see !== 'video' ? '' : film ? `${L.opt.see[0]}: ${L.opt.see[1][1][1]}` : L.filmNo(s.agent === 'agy' ? named(model) : NAMES[s.agent]);
    m.onchange = e.onchange = async () => {
      s.talk = { model: m.value, effort: e.value }; draw(); s.talk.effort = e.value; // another model may not have that level
      const lowest = () => { const all = [...e.options].map((o) => o.value); return all.includes('low') ? 'low' : all.find(Boolean); }, slow = e.value !== lowest() && !e.hidden;
      if (!m.value && !slow) return;
      $('#slow [value=no]').hidden = !slow;
      if (await confirmBox('#slow') && slow) { s.talk = { ...s.talk, effort: lowest() }; draw(); }
    };
  };
  draw();
  [list, own] = await Promise.all([getModels(s.agent), s.was || pt.call('own', s).catch(() => ({}))]);
  s.was = own; wait = false; if (picked.session === s) draw();
}
// The session and the screens of the last feedback, ready to go on with one press.
function drawRecent() {
  const { last } = S, s = last && all.flatMap((x) => [x, ...(x.with || [])]).find((x) => x.agent === last.agent && x.id === last.id), before = last?.targets || (last?.target ? [last.target] : []); // one, before 1.1
  // Windows gives the number of a closed window to another one, so it counts only while this app has been running. Else the title, if just one window has it.
  const same = (was) => (was.displayId ? seen.find((x) => x.displayId === was.displayId) : ran && seen.find((x) => x.windowId === was.windowId && x.owner === was.owner)), named = (was) => { const l = seen.filter((x) => x.windowId && x.name === was.name); return l.length === 1 && l[0]; };
  const found = before.map((was) => same(was) || named(was)).filter(Boolean), sure = before.length > 0 && before.every(same), [t] = found;
  $('#recent').hidden = !s;
  if (!s) return;
  const [title, about, screen] = document.querySelectorAll('#recentBox b, #recentBox small');
  const talk = talkOf(s);
  title.textContent = s.title; about.textContent = [meta(s), talk.model || L.asSession, levelName(talk.effort) || L.asEffort].join(' · '); $('#recentCost').textContent = S.voiceMode === 'api' && (S.me === 'voice' || S.ai === 'voice') ? L.apiPay : ''; // one press from here starts it
  screen.textContent = t ? L.shows(namesOf(found)) : L.resumeGone;
  $('#recentBox img').hidden = !t; if (t) $('#recentBox img').src = t.thumb;
  $('#resume').textContent = sure ? L.resume : t ? L.resumeLook : L.resumePick;
  // Another window may have the same title, so they look at it before it is sent anywhere.
  $('#resume').onclick = () => { if (t) choose(found); if (!sure) return pickScreen(s); picked.session = s; drawTargets(); drawTalk(); start(); };
}
const meta = (s) => [s.home && !s.orca ? L.placeNames.agy : NAMES[s.agent], s.orca && 'Orca', s.cwd.split(/[\\/]/).filter(Boolean).pop(), ago(s.updated)].filter(Boolean).join(' · ');
const isOf = (s, a) => (a === 'orca' ? !!s.orca : s.agent === a);
function drawAgents() {
  const have = [...Object.keys(NAMES), 'orca'].filter((a) => all.some((s) => isOf(s, a)));
  if (!have.includes(only)) only = '';
  $('#agents').hidden = have.length < 2;
  $('#agents').replaceChildren(...['', ...have].map((a) => el('label', {}, radio('agent', a === only, () => { only = a; drawSessions(); }), a === 'orca' ? 'Orca' : NAMES[a] || L.all)));
}
function drawSessions() {
  const setup = () => el('button', { textContent: L.readyOpen, onclick: openReady }), q = $('#find').value.trim().toLowerCase(), hits = all.filter((s) => (!only || isOf(s, only)) && `${s.title} ${s.cwd}`.toLowerCase().includes(q));
  $('#sessions').replaceChildren(...hits.map((s) => el('button', { className: 's', title: `${s.title}\n${s.cwd}`, onclick: () => pickScreen(s) },
    el('b', { textContent: s.title }), el('small', { textContent: meta(s) }))));
  if (!hits.length) $('#sessions').append(el('p', { className: 'empty', textContent: all.length ? L.noMatch : L.noSessions }));
  if (failed.length) $('#sessions').append(el('p', { className: 'empty', textContent: L.notLoaded(failed.map((a) => NAMES[a]).join(', ')) }));
  if (failed.length || !all.length) $('#sessions').append(setup());
  if (older && limit < 1000) $('#sessions').append(el('button', { id: 'older', textContent: L.older, onclick: (e) => { e.target.disabled = true; limit *= 5; loadSessions(); } }));
}
function choose(list) { picked.targets = list; if (list.length > 1) many = true; }
function drawTargets() {
  $('#howMany').replaceChildren(...howMany(many, (v) => { many = v; if (!v) picked.targets = picked.targets.slice(0, 1); drawTargets(); note(); }));
  $('#targets').replaceChildren(...tiles(seen, picked.targets, many, async (next) => {
    // Once, before the first time: every screen is one more picture each time they speak.
    if (next.length > 1 && !S.manySeen) { if (!(await confirmBox('#many'))) return drawTargets(); await save({ manySeen: true }); }
    choose(next); note();
  }));
}
// Mac only: without this permission there is not one screen to choose. It counts from the next start on.
const seeText = () => el('div', {}, el('small', { textContent: L.seeNo }), el('div', { className: 'seeDo' }, el('button', { className: 'main', textContent: L.seeOpen, onclick: () => pt.call('access:open') }), el('button', { textContent: L.seeAgain, onclick: () => pt.call('restart') })));
const maySee = async () => !MAC || (await pt.call('access')).screen;
const loadTargets = () => pt.call('targets').then(async (t) => { seen = t; choose(picked.targets.map((x) => t.find((y) => keyOf(y) === keyOf(x) && (y.owner || 0) === (x.owner || 0))).filter(Boolean)); drawTargets(); note(); if (!(await maySee())) $('#targets').replaceChildren(seeText()); });
const loadSessions = () => pt.call('sessions', limit).then((r) => { ({ list: all, failed, more: older } = r); drawAgents(); drawSessions(); });
async function load() {
  if (!all.length) $('#sessions').replaceChildren(...Array.from({ length: 6 }, () => el('div', { className: 'sk' })));
  await Promise.all([loadSessions(), loadTargets()]);
  drawRecent();
}

/* ---------- a new session ---------- */
$('#fresh').onclick = async () => {
  const ais = (await pt.call('installed')).filter((a) => !S.hide.includes(a)), dirs = [...new Set(all.map((s) => s.cwd).filter(Boolean))], name = (d) => d.split(/[\\/]/).filter(Boolean).pop() || d;
  let ai = ais.includes(S.last?.agent) ? S.last.agent : ais[0];
  const ok = () => { $('#makeOk').disabled = !ai || !$('#makeDir').value; };
  const fill = (now) => { $('#makeDir').replaceChildren(...(dirs.length ? [] : [new Option(L.freshNoDir, '')]), ...dirs.map((d) => new Option(`${name(d)}  (${d})`, d))); if (now) $('#makeDir').value = now; ok(); };
  $('#makeNone').hidden = !!ais.length; $('#makeAi').replaceChildren(...ais.map((a) => el('label', {}, radio('makeAi', a === ai, () => { ai = a; }), NAMES[a])));
  $('#makePick').onclick = async () => { const d = await pt.call('folder'); if (!d) return; if (!dirs.includes(d)) dirs.unshift(d); fill(d); };
  fill();
  if (!(await confirmBox('#make'))) return;
  const cwd = $('#makeDir').value;
  pickScreen({ agent: ai, cwd, title: L.freshName(name(cwd)).replace(/["%\r\n]/g, ''), about: L.freshAbout(NAMES[ai], name(cwd)) });
};

const how = (side, v) => (v === 'chat' ? 'keyboard' : side === 'me' ? 'microphone' : 'volume');
function drawSettings() {
  useLang(S.lang);
  for (const box of document.querySelectorAll('.how')) {
    const { name } = box.dataset, side = name.replace('2', '');
    box.role = 'radiogroup';
    box.replaceChildren(...['voice', 'chat'].map((v) => el('label', {}, Object.assign(radio(name, S[side] === v, async () => { await save({ [side]: v }); drawSettings(); }), { value: v }), icon(side === 'ai' && v === 'chat' ? 'message-2' : how(side, v)), el('span', { textContent: v === 'voice' ? L.byVoice : L.byChat }))));
  }
  for (const c of document.querySelectorAll('#set input[type=checkbox][name]')) c.checked = S[c.name];
  $('input[name=typing]').disabled = S.me === 'chat'; $('input[name=captions]').disabled = S.ai === 'chat';
  $(`input[name=voiceMode][value=${S.voiceMode}]`).checked = true; for (const s of document.querySelectorAll('.langs')) s.value = S.lang;
  const api = S.voiceMode === 'api', sub = S.voiceMode === 'subscription', min = S.spent.sec / 60;
  $('#payHint').textContent = api ? L.payApiHint : sub ? L.paySubHint : L.payPcHint;
  $('#spent').hidden = !sub; $('#spent').textContent = min >= 1 ? L.spent(Math.round(min), (min * 0.05).toFixed(2), Math.round(S.spent.percent)) : L.spentNone;
  drawDownload(); drawMics(); drawKeys(); drawChoices();
  for (const [c, on] of [['pc', S.voiceMode === 'pc'], ['sub', sub], ['here', pcReads()]]) for (const e of document.querySelectorAll(`#set .${c}`)) e.hidden = !on;
  $('#keep').value = S.note; drawTabs();
  $('#keyForm').hidden = $('#keyNote').hidden = !api; $('#keyDel').hidden = !S.hasApiKey; $('#keyNote').textContent = `${S.hasApiKey ? `${L.keySaved}. ` : ''}${L.keyHint}`;
  drawAgents(); if (all.length) { drawSessions(); drawTargets(); drawRecent(); }
  note();
}

/* ---------- settings: voices, free voice files, models ---------- */
let getting = null; // percent of the running download
function drawOffline(message) {
  $('#offline').hidden = S.voiceMode !== 'pc';
  $('#offGet').hidden = S.offline; $('#offGet').textContent = getting == null ? L.offGet(S.offlineMB) : L.offStop;
  $('#offDel').hidden = !S.offline;
  $('#offNote').textContent = message || (S.offline ? L.offReady : getting == null ? L.offNeed : L.offBusy(getting));
}
// The answers are read by the voice of this PC: always without a plan call, and in one if they left it so.
const pcReads = () => S.voiceMode === 'pc' || (S.voiceMode === 'subscription' && S.mouth === 'pc');
async function getOffline() {
  if (getting != null) return pt.call('offline:cancel');
  getting = 0; got = ''; drawDownload();
  try { await pt.call('offline:get'); S.offline = true; got = 'done'; pt.call('nudge', L.gotDone, L.gotHint); } catch (e) { if (!/abort/i.test(why(e))) got = 'fail'; }
  getting = null; drawDownload(got === 'fail' ? L.offFail : '');
}
// The strip on top of every screen: the download goes on while they do something else. `got`: how it ended, until they close the strip.
let got = '';
function drawGetting() {
  const on = getting != null;
  $('#getting').hidden = !on && !got;
  $('#getting p').textContent = on ? L.getting(getting) : got === 'done' ? L.gotDone : L.offFail; $('#getting small').textContent = on ? L.gettingHint : got === 'done' ? L.gotHint : '';
  $('#getting progress').hidden = !on; $('#getting progress').value = getting || 0;
  $('#gettingGo').hidden = got === 'done'; $('#gettingGo').textContent = on ? L.offStop : L.gettingAgain; $('#gettingShut').hidden = on;
}
function drawDownload(message) { drawOffline(message); drawGetting(); if (!$('#ready').hidden) drawVoiceRow(); }
$('#gettingGo').onclick = () => getOffline(); $('#gettingShut').onclick = () => { got = ''; drawGetting(); };
let playing = null;
function stopSample() { playing?.stop(); playing = null; }
async function playSample(id, b) {
  const again = playing?.id === id; stopSample();
  if (again) return;
  const me = (playing = { id, stop() { b.classList.remove('on'); this.end?.(); } }); b.classList.add('on');
  try {
    // The free voices are heard from recordings that came with the app, so they play before the files are here.
    const a = new Audio(pcReads() ? `assets/voices/${S.lang}-${id}.webm` : await pt.call('voice:sample', id));
    if (playing !== me) return;
    if (pcReads()) a.playbackRate = S.speed / 1.05; // 1.05: how fast they were recorded
    me.end = () => a.pause(); a.onended = () => { if (playing === me) stopSample(); }; await a.play();
  } catch { if (playing === me) { stopSample(); voiceHint.textContent = L.playFail; } }
}
// One set of controls, shown in Settings and on the first check, whichever is open.
const voiceHint = el('p'), voiceSex = el('div', { className: 'seg', role: 'radiogroup' }), voiceList = el('div', { className: 'voices', role: 'radiogroup' }), voiceBox = el('div', {}, voiceSex, voiceList, voiceHint);
let sex = null; // which half is shown; it starts with the one the chosen voice belongs to
async function drawVoices() {
  const mode = S.voiceMode, mouth = S.mouth, own = (x) => !!x.accent?.startsWith(ACCENT[S.lang]); stopSample();
  voiceList.setAttribute('aria-label', L.voiceName); voiceHint.textContent = pcReads() ? L.voicePc : mode === 'api' ? L.voiceApi : L.voiceSub;
  let v;
  try { v = await pt.call('voices'); } catch { v = { list: [] }; voiceHint.textContent = L.voiceFail; }
  if (mode !== S.voiceMode || mouth !== S.mouth) return;
  // The account offers about forty voices. Show those made for this language and the all-round ones, not every foreign accent.
  const known = v.list.filter((x) => VOICE[x.id] || x.id === v.selected || own(x)).sort((a, b) => own(b) - own(a) || (Object.keys(VOICE).indexOf(a.id) + 1 || 99) - (Object.keys(VOICE).indexOf(b.id) + 1 || 99));
  const kindOf = (x) => VOICE[x.id]?.[0] || /\b(fe)?male\b/i.exec(x.about)?.[0].toLowerCase();
  const toneOf = (x) => (VOICE[x.id] ? L.tones[VOICE[x.id][1]] : own(x) ? [L.tones.own, REGION[/\((.+)\)/.exec(x.accent)?.[1]] && new Intl.DisplayNames(S.lang, { type: 'region' }).of(REGION[/\((.+)\)/.exec(x.accent)[1]])].filter(Boolean).join(', ') : x.about);
  sex ??= kindOf(v.list.find((x) => x.id === v.selected) || {}) === 'male' ? 'male' : 'female';
  voiceSex.setAttribute('aria-label', L.voiceName); voiceSex.hidden = !known.length;
  voiceSex.replaceChildren(...['female', 'male'].map((s) => el('label', {}, radio('sex', s === sex, () => { sex = s; drawVoices(); }), L[s])));
  const other = { female: 'male', male: 'female' }[sex], list = known.filter((x) => kindOf(x) !== other); // those of neither kind are in both halves
  voiceList.replaceChildren(...list.map((x) => {
    const title = x.name || VOICE[x.id]?.[2] || x.id;
    const b = x.sample ? el('button', { type: 'button', className: 'bare icon', title: L.play, ariaLabel: `${L.play}: ${title}` }, icon('player-play'), icon('player-stop')) : null;
    if (b) b.onclick = () => playSample(x.id, b);
    return el('div', { className: 'v' }, el('label', {}, radio('voiceId', x.id === v.selected, async (ev) => { try { await pt.call('voice:pick', x.id); } catch (er) { await drawVoices(); voiceHint.textContent = why(er); } }), el('b', { textContent: title }), el('span', { textContent: kindOf(x) === 'neutral' ? `${L.neutral}, ${toneOf(x)}` : toneOf(x) })), b);
  }));
}
const modelsOf = {};
const getModels = async (agent) => (modelsOf[agent] ??= await pt.call('models', agent).catch(() => null)) || [];
// The words for "as in the session" and the levels a model has. An unknown model has none we could name.
const levelName = (x) => L.efforts[x] || x;
// A model and its reasoning level, for talking ('models', 'efforts') or for working ('workModels', 'workEfforts').
function modelRow(a, label, models, efforts) {
  const m = el('select', { ariaLabel: `${NAMES[a]}, ${label}, ${L.workModel}` }), e = el('select', { ariaLabel: `${NAMES[a]}, ${label}, ${L.workEffort}` });
  const draw = (list) => {
    const known = list.some((x) => x.id === S[models][a]) || !S[models][a] ? list : [{ id: S[models][a], name: S[models][a] }, ...list];
    m.replaceChildren(new Option(L.asSession, ''), ...known.map((x) => new Option(x.name, x.id))); m.value = S[models][a];
    const has = list.find((x) => x.id === m.value)?.efforts || ['low', 'medium', 'high'], now = S[efforts][a];
    e.replaceChildren(new Option(L.asEffort, ''), ...[...new Set([...has, ...(now ? [now] : [])])].map((x) => new Option(levelName(x), x))); e.value = now;
    m.onchange = async () => { const left = list.find((x) => x.id === m.value)?.efforts, now = S[efforts][a]; await save({ [models]: { ...S[models], [a]: m.value }, ...(left && now && !left.includes(now) && { [efforts]: { ...S[efforts], [a]: '' } }) }); draw(list); };
  };
  e.onchange = () => save({ [efforts]: { ...S[efforts], [a]: e.value } });
  draw([]); getModels(a).then(draw);
  return el('div', { className: 'field' }, el('span', { textContent: label }), m, e);
}
async function drawAis() {
  const have = await pt.call('installed'), rows = [];
  for (const a of have.length ? have : Object.keys(NAMES)) {
    const show = el('input', { type: 'checkbox', checked: !S.hide.includes(a), onchange: async () => { await save({ hide: show.checked ? S.hide.filter((x) => x !== a) : [...S.hide, a] }); load(); } });
    const here = a === 'agy' || S.places[a] === 'here';
    const where = a === 'agy' ? null : el('div', { className: 'field' }, el('span', { textContent: L.where }), el('div', { className: 'seg', role: 'radiogroup', ariaLabel: L.where }, ...['app', 'here'].map((v) => el('label', {}, radio(`place-${a}`, S.places[a] === v, async () => { await save({ places: { ...S.places, [a]: v } }); await drawAis(); document.querySelector(`input[name=place-${a}]:checked`)?.focus(); }), L.placeNames[v === 'app' ? a : '']))));
    rows.push(el('dt', { textContent: NAMES[a] }), el('dd', { className: 'ai' }, el('label', { className: 'check' }, show, el('span', { textContent: L.showInList })), modelRow(a, L.forTalk, 'models', 'efforts'), where, here ? modelRow(a, L.forWork, 'workModels', 'workEfforts') : null));
  }
  rows.push(el('dt'), el('dd', {}, el('p', { textContent: L.aiModelHint })));
  $('[data-tab=ais]').replaceChildren(...rows);
}

// Either-or choices: one set of controls for each setting, shown in Settings and some of them on the first check, whichever is open.
// Their name, values and hint are in L.opt; the name goes to the element in front of them.
const LOOKS = { bar: (v) => el('i', { className: `shape ${v}` }), penWidth: (v) => { const i = el('i', { className: 'line' }); i.style.height = `${WIDTH[v]}px`; return i; } };
const boxes = {}, boxOf = (key) => (boxes[key] ??= el('div', {}, el('div', { className: 'seg', role: 'radiogroup' }), el('p')));
function drawChoice(key) {
  if (key === 'penColor') return drawPens();
  const [seg, p] = boxOf(key).children, [name, values, hint] = L.opt[key];
  seg.setAttribute('aria-label', name); p.textContent = (typeof hint === 'object' ? hint[S[key]] : hint) || ''; p.hidden = !p.textContent;
  seg.replaceChildren(...values.map(([v, label]) => el('label', {}, radio(`o-${key}`, S[key] === v, async () => { await save({ [key]: v }); p.textContent = (typeof hint === 'object' ? hint[v] : hint) || ''; p.hidden = !p.textContent; if (key === 'mouth') { sex = null; drawSettings(); drawVoices(); } }), LOOKS[key]?.(v), label)));
}
// Seven colours and one of their own. The AI's colour is there too, to say why it cannot be taken.
function drawPens(message = '') {
  const [seg, p] = boxOf('penColor').children, [name, values, hint] = L.opt.penColor, own = !PEN[S.penColor];
  const dot = (color) => { const i = el('i', { className: 'swatch' }); i.style.background = color; return i; }, take = async (v) => { await save({ penColor: v }); drawPens(); };
  const pick = el('input', { type: 'color', value: own ? penOf(S.penColor) : '#00a3a3', ariaLabel: L.penOwn, onchange: () => (nearAi(pick.value) ? drawPens(L.penNear) : take(pick.value)) });
  seg.className = 'pens'; seg.setAttribute('aria-label', name); p.textContent = message || hint; p.classList.toggle('warn', !!message);
  seg.replaceChildren(...values.map(([v, label]) => { const r = radio('o-penColor', S.penColor === v, () => take(v)); r.setAttribute('aria-label', label); return el('label', { title: label }, r, dot(PEN[v])); }),
    el('label', { className: `own${own ? ' on' : ''}`, title: L.penOwn }, pick, own ? dot(penOf(S.penColor)) : dot(''), el('span', { textContent: L.penOwn })),
    el('button', { type: 'button', className: 'bare taken', title: L.penAi, ariaLabel: L.penAi, onclick: () => drawPens(L.penAiWhy) }, dot('var(--coral)'), icon('ban')));
}
function drawChoices() {
  for (const d of document.querySelectorAll('[data-opt]')) (d.previousElementSibling || d.parentElement.previousElementSibling).textContent = L.opt[d.dataset.opt][0];
  for (const key of Object.keys(L.opt)) drawChoice(key);
}
let tab = 'talk';
function drawTabs() {
  $('#tabs').replaceChildren(...L.tabs.map(([k, name]) => el('label', {}, radio('tab', k === tab, () => { tab = k; openTab(); $('#set .scroll').scrollTop = 0; }), name)));
  openTab();
}
function openTab() {
  stopSample(); stopTest();
  for (const d of document.querySelectorAll('[data-tab]')) d.hidden = d.dataset.tab !== tab;
  if (tab === 'ais' && !$('#set').hidden) drawAis();
}

const talks = () => S.me === 'voice' || S.ai === 'voice';
function drawNotice(agent) {
  $('#notice p').replaceChildren(...rich(L.noticeSee(NAMES[agent], COMPANY[agent])));
  $('#notice ul').replaceChildren(...[talks() && (S.voiceMode === 'pc' ? L.noticePc : L.noticeVoice(S.ai === 'voice' && !pcReads())), S.history === 'photo' ? L.noticePhotos : L.noticeShots, S.history !== 'off' && L.noticePast].filter(Boolean).map((t) => el('li', {}, ...rich(t))));
}
// `p`: what they had picked. An answer to a question about one session never counts for another.
async function start(paid, tidy, p = { ...picked }) {
  // Once for each company that gets something: another AI or another voice is a new question.
  const seen = [].concat(S.noticeSeen || []), mine = `${p.session.agent}/${talks() ? S.voiceMode + (S.ai === 'voice' && !pcReads() ? '+' : '') : ''}`; // +: the answers go there too
  if (!seen.includes(mine)) { drawNotice(p.session.agent); if (!(await confirmBox('#notice'))) return; await save({ noticeSeen: [...seen.filter((x) => x !== true), mine] }); }
  if (starting) return;
  const { session: s, targets } = p, lock = (on) => { for (const q of ['#howMany', '#targets', '#who', '#brain', '#quick', '#gear', '#history']) $(q).inert = on; }; // else they see another choice than the one on its way
  const from = Date.now(), tick = tidy === 'first' && setInterval(() => { const n = Math.floor((Date.now() - from) / 1000); $('#start').textContent = `${L.tightNow} ${L.time(Math.floor(n / 60), n % 60)}`; }, 1000);
  if (tick) show('view');
  starting = true; lock(true); $('#start').disabled = $('#again').disabled = $('#resume').disabled = true; $('#start').textContent = L.starting;
  let bad;
  try { await pt.call('start', { session: { ...s, talk: s.shown, chosen: s.talk }, targets: targets.map(({ displayId, windowId, owner, name }) => ({ displayId, windowId, owner, name })), paid: paid === true, tidy, over: p.over }); S.last = S.history === 'off' ? null : { agent: s.agent, id: s.id, targets, talk: s.talk }; Object.assign(picked, { session: s, targets }); ran = true; ticks.clear(); chose = {}; } catch (e) { bad = why(e); }
  clearInterval(tick); starting = false; lock(false); $('#start').textContent = L.start; $('#again').disabled = false;
  if (bad === 'stopped') return note(); // they went back
  // The plan is used up: without it there is no plan voice, and Codex does not answer.
  if (bad?.startsWith('out:')) {
    const r = JSON.parse(bad.slice(4)), codex = s.agent === 'codex', go = (value, text, main) => el('button', { value, textContent: text, className: main ? 'main' : '', autofocus: !!main });
    room = r; note();
    $('#out p').textContent = (codex ? L.outCodex : L.outVoice(NAMES[s.agent])) + backAt(r) + (r.paid ? ` ${L.outPaid}` : '') + (codex || r.ready ? '' : ` ${L.outGet}`);
    $('#out form').replaceChildren(go('no', L.cancel), ...(r.paid ? [go('go', L.outGo)] : []), ...(codex && r.paid ? [] : [go('quiet', codex ? L.tightSkip : L.outQuiet)]), ...(codex ? [] : [r.ready ? go('pc', L.outPc, true) : go('get', L.offGet(S.offlineMB), true)]));
    await confirmBox('#out'); const over = $('#out').returnValue;
    if (over === 'get') { if (getting == null) getOffline(); return; }
    return over === 'no' ? undefined : start(paid, tidy, { ...p, over });
  }
  // An AI signed in with an API key bills every answer. When it does not say how it is signed in, they decide too.
  if (bad === 'billed' || bad === 'maybe-billed') { note(); const w = bad === 'billed' ? 'paid' : 'maybe'; for (const [q, k] of [['h2', 'Title'], ['p', 'Hint'], ['button[value=ok]', 'Yes']]) $(`#paid ${q}`).textContent = L[w + k]; if (await confirmBox('#paid')) return start(true, tidy, p); return; }
  // Nearly full: the AI would stop to sum the session up while they talk.
  if (bad === 'tight') { note(); $('#tight h2').textContent = L.tightTitle(NAMES[s.agent]); $('#tight ul').replaceChildren(...L.tightHint(NAMES[s.agent]).map((t) => el('li', {}, ...rich(t)))); await confirmBox('#tight'); const v = $('#tight').returnValue; if (v !== 'no') return start(paid, v, p); return; }
  if (bad) bad = { 'window-gone': L.gone, 'no-folder': L.noFolder }[bad] || friendly(bad);
  show(bad ? 'view' : 'pick'); note(bad);
}

// Agents write Markdown; this screen shows plain text.
const plain = (t) => t.replace(/\[([^\]\n]+)\]\([^)\n]+\)/g, '$1').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`\n]+)`/g, '$1').replace(/^(\s*)[-*] /gm, '$1• ').replace(/^#+ /gm, '');
const checked = () => [...document.querySelectorAll('#items input:checked')].map((x) => x.value);
const count = () => { const n = checked().length; $('#approve').textContent = review.settling ? L.waitGo : place ? L.goThere(n, ['claude', 'agy'].includes(place)) : L.approveN(n); $('#approve').disabled = !n || !!review.settling; };
function drawReview() {
  show('review'); $('#placeMoved').textContent = L.orcaOff; $('#placeMoved').hidden = !review.orcaOff;
  for (const p of document.querySelectorAll('#review .with, #work .with')) p.textContent = `${NAMES[review.agent]} · ${review.title}`;
  const fresh = review.fresh || [];
  $('#reviewNote').hidden = !review.lost && !fresh.length; $('#reviewNote').textContent = review.lost ? L.lost : L.freshNote(fresh.length); $('#reviewNote').className = review.lost ? 'bad' : '';
  drawWait(); $('#places').inert = $('#how').inert = !!review.settling; // the list that is still coming would take a choice back
  $('#more').disabled = $('#discard').disabled = !!review.settling;
  const row = (x, on) => {
    const off = on == null, img = el('img', { alt: '' }), pic = x.shot && !off ? el('button', { className: 'shot', title: L.seeShot, onclick: () => { $('#big img').src = img.src; $('#big').showModal(); } }, img) : null;
    // What the user ticked or cleared stays so while they talk on, as long as the entry says the same.
    const mine = ticks.get(x.id), tick = off ? null : el('input', { type: 'checkbox', checked: mine?.text === x.text && mine.status === x.status ? mine.on : on, value: x.id, disabled: !!review.settling, onchange: () => { ticks.set(x.id, { text: x.text, status: x.status, on: tick.checked }); count(); } });
    if (pic) { pic.setAttribute('aria-label', `${L.seeShot}: ${x.text}`); pt.call('shot', x.id).then((src) => { if (src) img.src = src; else pic.remove(); }); }
    // A word that was misheard is put right here, without asking the AI again.
    const words = el('span', { className: 'x', textContent: x.text, onclick: (e) => { if (words.isContentEditable) e.preventDefault(); }, // a click into the text must not tick the entry
      onkeydown: (e) => { if (!words.isContentEditable || e.isComposing) return; if (e.key === 'Escape') words.textContent = x.text; if (['Escape', 'Enter'].includes(e.key)) { e.preventDefault(); words.blur(); } },
      onblur: () => { words.contentEditable = 'false'; const t = words.textContent.trim().slice(0, 500), mine = ticks.get(x.id); if (t && t !== x.text) { x.text = t; pt.call('reword', x.id, t); if (mine) mine.text = t; } words.textContent = x.text; } });
    const edit = off ? null : el('button', { className: 'bare icon', title: L.reword, disabled: !!review.settling, onclick: () => { words.contentEditable = 'plaintext-only'; words.focus(); getSelection().selectAllChildren(words); getSelection().collapseToEnd(); } }, icon('pencil'));
    edit?.setAttribute('aria-label', `${L.reword}: ${x.text}`);
    return el('div', { className: `item ${x.status}${off ? ' off' : ''}` }, el('label', {}, tick, words), edit, fresh.includes(x.id) ? el('small', { className: 'new', textContent: L.freshTag }) : null, off ? el('small', { textContent: L[x.status] }) : null, pic);
  };
  const of = (...s) => review.list.filter((x) => s.includes(x.status)), ask = of('asking'), held = of('held'), off = of('cancelled'), out = of('agreed').map((x) => row(x, true));
  if (ask.length) out.push(el('h3', { textContent: L.unresolved }), ...ask.map((x) => row(x, false)));
  if (held.length) out.push(el('h3', { textContent: L.heldHint }), ...held.map((x) => row(x, false)));
  if (off.length) out.push(el('h3', { textContent: L.leftOut }), ...off.map((x) => row(x, null)));
  $('#items').replaceChildren(...(out.length ? out : [el('p', { className: 'empty', textContent: L.reviewNone })]));
  room = null; drawRoom(); if (review.agent === 'codex' && !review.settling) askRoom(drawRoom);
  place = review.places.includes(chose.place) ? chose.place : review.places[0]; if (chose.want) review.want = chose.want; // chosen before they talked on
  drawHow(); $('#items .new')?.parentElement.scrollIntoView({ block: 'nearest' });
}
const drawRoom = () => { $('#workLow').textContent = !room || review?.agent !== 'codex' || room.left > 10 ? '' : (room.out ? L.workOut : L.workLow(room.left)) + backAt(room) + (room.paid ? ` ${L.outPaid}` : ''); };
// Their last words are still being worked into the list: say what we wait for and how long, right above the button that cannot be pressed yet.
let waitTick;
function drawWait() {
  const s = review.settling, from = Date.now(), time = () => { const n = Math.floor((Date.now() - from) / 1000); $('#waitTime').textContent = L.time(Math.floor(n / 60), n % 60); };
  clearInterval(waitTick); $('#wait').hidden = !s; $('#waitSkip').disabled = false;
  if (!s) return;
  $('#waitSaid').textContent = s.said && L.waitSaid(s.said); $('#waitWhy').textContent = s.stage === 'tidy' ? L.waitTidy(NAMES[review.agent]) : ''; time(); waitTick = setInterval(time, 1000);
}
pt.on('wait', (stage) => { if (review?.settling && stage) $('#waitWhy').textContent = stage === 'tidy' ? L.waitTidy(NAMES[review.agent]) : ''; });
$('#waitSkip').onclick = () => { $('#waitSkip').disabled = true; pt.call('skip'); };
// The choices in one line, so that the box can stay closed.
const drawSum = () => { const of = (s) => $(s).selectedOptions[0]?.textContent; $('#howSum').textContent = [of('#workModel'), of('#workEffort')].filter(Boolean).join(' · '); };
// The user's own app works with the model and the permissions of the session. Only here there is something to choose.
async function drawHow() {
  const r = review, { own, want } = r, m = $('#workModel'), e = $('#workEffort');
  drawUse(r.usage); count();
  $('#where').hidden = r.places.length < 2;
  $('#places').replaceChildren(...r.places.map((v) => el('label', {}, radio('place', v === place, () => { place = chose.place = v; $('#placeMoved').hidden = true; drawHow().then(() => document.querySelector('input[name=place]:checked')?.focus()); }), L.placeNames[v])));
  $('#how').hidden = !!place; $('#placeHint').textContent = place || !r.unasked ? L.thereHint[place] : L.thereHint[''].replace(...L.asksHere);
  if (place) return;
  const draw = (list) => {
    const nameOfModel = (id) => list.find((x) => x.id === id)?.name || id, picks = list.filter((x) => x.id !== own.model);
    if (want.model && want.model !== own.model && !picks.some((x) => x.id === want.model)) picks.push({ id: want.model, name: want.model }); // the user may approve before the list is here
    m.replaceChildren(new Option(L.asWas(nameOfModel(own.model)), ''), ...picks.map((x) => new Option(x.name, x.id))); m.value = want.model === own.model ? '' : want.model;
    const levels = () => {
      const has = list.find((x) => x.id === (m.value || own.model))?.efforts || [], keep = !m.value || !has.length || has.includes(own.effort), wish = want.effort && (!has.length || has.includes(want.effort)) ? want.effort : '';
      e.replaceChildren(...(keep ? [new Option(L.asWas(levelName(own.effort)), '')] : []), ...[...new Set([...has, ...(wish ? [wish] : [])])].map((x) => new Option(levelName(x), x)));
      e.value = wish || (keep ? '' : ['high', 'medium'].find((x) => has.includes(x)) || has[0]);
      e.disabled = e.options.length < 2; drawSum();
    };
    const keep = () => { r.want = chose.want = { model: m.value, effort: e.value }; chose.place = place; };
    m.onchange = () => { levels(); keep(); }; e.onchange = () => { drawSum(); keep(); }; levels();
  };
  draw([]);
  const list = await getModels(r.agent);
  if (review === r && !place && !m.matches(':focus') && !e.matches(':focus')) draw(list);
}
const drawUse = (u) => { for (const p of document.querySelectorAll('.use')) p.textContent = S.showUse ? usageText(u) : ''; };
let busy = false;
async function approve() {
  const ids = checked(), end = (title, text, ...on) => { $('#workTitle').textContent = title; $('#result').textContent = plain(text); for (const b of ['stop', 'retry', 'first', 'again']) $(`#${b}`).hidden = !on.includes(b); };
  busy = true;
  $('#compare').hidden = true;
  show('work'); end(place ? L.sending : L.working, '', 'stop'); $('#step').textContent = L.starting; $('#stop').disabled = false;
  $('#todo').replaceChildren(...review.list.filter((x) => ids.includes(x.id)).map((x) => { const li = el('li', {}, el('i', { className: 'ic' }), el('span', { textContent: x.text })); li.dataset.id = x.id; return li; }));
  try {
    const r = await pt.call('approve', { ids, place, model: $('#workModel').value, effort: $('#workEffort').value });
    if (r.handed === 'copied') return place === 'agy' ? end(L.copiedAgy, L.handedAgy(review.title), 'first', 'again') : end(L.copied, L.handedCopied, 'first', 'again');
    if (r.handed) {
      end(L.handed, L.handedTo[place][r.handed], 'first', 'again');
      if (review.agent === 'codex') { const mine = review; askRoom(() => { if (room?.out && !room.paid && review === mine && !busy) $('#result').textContent += `\n\n${L.sentOut}${backAt(room)}`; }); } // it is in that chat, but nobody works on it
      return;
    }
    // Only what the agent said about each change; without a word about it an entry stays open.
    if (!r.interrupted) for (const li of $('#todo').children) { const k = r.results[li.dataset.id]; if (k) { li.className = `is-${k}`; li.querySelector('span').prepend(el('b', { textContent: L.results[k] })); } }
    const got = Object.values(r.results || {}), title = r.interrupted ? L.stopped : got.length ? `${L.done} (${Object.entries(L.results).map(([k, name]) => [name, got.filter((x) => x === k).length]).filter(([, n]) => n).map((x) => x.join(' ')).join(', ')})` : L.done;
    end(title, r.interrupted ? `${L.stoppedHint}\n\n${r.text}`.trim() : r.text, 'first', 'again');
    pt.call('nudge', title, review.title);
    if (r.pair) { for (const f of document.querySelectorAll('#compare figure')) f.hidden = true; $('#compareHint').textContent = L.compareAsk; $('#retake').textContent = L.compareNow; $('#compare').hidden = false; }
  } catch (e) {
    const to = /^moved:(.*)$/.exec(why(e)), title = why(e) === 'unsure' ? L.unsure : L.workFail;
    if (to || why(e) === 'orca-closed') { if (to) { review.places = JSON.parse(to[1]); [place] = review.places; } show('review'); drawHow(); $('#placeMoved').textContent = to ? L.placeMoved : L.orcaOff; $('#placeMoved').hidden = false; $('#placeMoved').scrollIntoView({ block: 'center' }); return; }
    end(title, title === L.unsure ? L.unsureHint(L.placeNames[place || review.agent]) : friendly(why(e)) + (place ? '' : `\n\n${L.stoppedHint}`), 'retry'); pt.call('nudge', title, review.title);
  }
  finally { busy = false; $('#step').textContent = ''; $('#ask').close(); }
}

let looking = 0;
async function compare() {
  const mine = ++looking; $('#retake').disabled = true;
  const r = await pt.call('compare').catch(() => null);
  if (mine !== looking) return;
  $('#retake').disabled = false;
  if (!r) return void ($('#compareHint').textContent = L.gone);
  for (const f of document.querySelectorAll('#compare figure')) f.hidden = false;
  $('#retake').textContent = L.retake;
  const [a, b] = document.querySelectorAll('#compare img'); a.src = r.before; b.src = r.after;
  $('#compareHint').textContent = r.same ? L.compareSame : L.compareHint; $('#compare').hidden = false;
}
$('#retake').onclick = compare;
for (const b of document.querySelectorAll('#compare .pic')) b.onclick = () => { $('#big img').src = b.firstChild.src; $('#big').showModal(); };

$('#find').oninput = drawSessions; $('#refresh').onclick = load; $('#again2').onclick = loadTargets; $('#viewBack').onclick = () => { if (starting) pt.call('start:stop'); show('pick'); }; $('#start').onclick = $('#again').onclick = () => start();
let from = 'pick';
$('#gear').onclick = async () => {
  from = document.querySelector('main:not([hidden])').id; S = { ...S, ...(await pt.call('settings:get')) }; drawVoices();
  $('#micHere').append(micBox); $('#voiceHere').append(voiceBox); $('#payHere').append($('#payBox')); for (const d of document.querySelectorAll('[data-opt]')) d.append(boxOf(d.dataset.opt));
  const agy = (await pt.call('installed')).includes('agy'); for (const e of document.querySelectorAll('.see')) e.hidden = !agy;
  show('set'); drawSettings();
};
$('#setBack').onclick = () => { stopSample(); drawRecent(); show(from); if (picked.session) drawTalk(); };
for (const r of document.querySelectorAll('input[name=voiceMode]')) r.onchange = async () => { await save({ voiceMode: r.value }); sex = null; drawSettings(); drawVoices(); };
for (const s of document.querySelectorAll('.langs')) { s.replaceChildren(...Object.entries(TEXT).map(([k, t]) => new Option(t.langName, k))); s.onchange = async () => { await save({ lang: s.value }); sex = null; drawSettings(); if ($('#ready').hidden) drawVoices(); else checkAll(); }; }
for (const c of document.querySelectorAll('#set input[type=checkbox][name]')) c.onchange = () => save({ [c.name]: c.checked });
$('#keep').onchange = () => save({ note: $('#keep').value.trim() });
$('#barHome').onclick = async () => { await save({ barAt: {} }); $('#barHome').textContent = L.barHomeDone; };
$('#reset').onclick = async () => { if (!(await confirmBox('#wipe'))) return; S = { ...S, ...(await pt.call('settings:reset')) }; sex = null; drawSettings(); drawVoices(); load(); };
$('#offGet').onclick = getOffline; $('#offDel').onclick = async () => { await pt.call('offline:remove'); S.offline = false; got = ''; drawDownload(); drawVoices(); };
// It may have been started in the toolbar while they talked: then nobody here waits for its end.
let away = false;
pt.on('offline', async (p) => {
  if (p != null) { if (getting == null) { away = true; got = ''; } if (p !== getting) { getting = p; drawDownload(); } return; }
  if (!away) return;
  away = false; S.offline = (await pt.call('spare')).ready; getting = null; got = S.offline ? 'done' : 'fail'; drawDownload();
});
$('#keyForm').onsubmit = async (e) => { e.preventDefault(); if (!$('#key').value.trim()) return $('#key').focus(); try { S = { ...S, ...(await pt.call('settings:key', $('#key').value)) }; $('#key').value = ''; drawSettings(); } catch (x) { $('#keyNote').textContent = why(x); } };
$('#keyDel').onclick = async () => { S = { ...S, ...(await pt.call('settings:key', '')) }; drawSettings(); };
$('#lic').onclick = () => pt.call('licenses');
$('#report').onclick = async () => { $('#report').disabled = true; await pt.call('report').finally(() => { $('#report').disabled = false; }); $('#report').textContent = L.reported; };
$('#approve').onclick = approve; $('#retry').onclick = () => show('review'); // as the user left it
$('#first').onclick = () => { show('pick'); load(); }; $('#stop').onclick = () => { $('#stop').disabled = true; pt.call('stop'); };
$('#more').onclick = async () => { try { await pt.call('more'); } catch (e) { $('#items').prepend(el('p', { className: 'empty', textContent: why(e) === 'window-gone' ? L.gone : why(e) })); } };
$('#discard').onclick = async () => { if (review.list.length && !(await confirmBox('#sure'))) return; await pt.call('discard'); show('pick'); load(); };
pt.on('review', (r) => {
  review = r; S = { ...S, ...r.settings }; drawSettings(); drawReview(); // voice or chat may have changed while they talked
  picked.targets = r.targets; // they may have changed what they show
  if (picked.session) picked.session = { ...picked.session, id: r.id }; // a new session has got its id by now
  // They said so. But only what was agreed, all of it and nothing else: if the ticks differ, they look first.
  if (r.now && !r.settling && place === (chose.place ?? place) && checked().length && checked().join() === r.list.filter((x) => x.status === 'agreed').map((x) => x.id).join()) approve();
});
pt.on('work-text', (t) => { $('#result').textContent = plain(t); });
// Every AI has its own words for what it does.
const STEPS = [[/tidy/, 'tidy'], [/edit|write|filechange|patch/i, 'edit'], [/exec|command|bash|shell/i, 'command'], [/fetch|url/i, 'fetch'], [/search|grep|glob/i, 'search'], [/read/i, 'read'], [/reason|think|message/i, 'think']];
pt.on('work-step', (s) => { if ($('#work').hidden || !busy) return; $('#step').textContent = [L.steps[STEPS.find(([re]) => re.test(s.type))?.[1] || 'tool'], s.detail].filter(Boolean).join(': '); });
pt.on('closing', async (atWork) => { if (document.querySelector('dialog[open]')) return; if (await confirmBox(atWork ? '#leave' : '#sure')) pt.call('quit'); });
pt.on('usage', drawUse);

/* ---------- permission while it works ---------- */
// Buttons only: after the feedback nothing listens or speaks any more.
let asks = Promise.resolve();
pt.on('work-ask', (id, a) => { asks = asks.then(async () => {
  if (!busy) return pt.call('allow', id, false);
  $('#askWhy').textContent = a.why; $('#askKind').textContent = L.kinds[a.kind]; $('#ask pre').textContent = a.what; $('#askKeep').checked = false; $('#askKeep').parentElement.hidden = a.risky;
  const done = confirmBox('#ask'); pt.call('nudge', L.askNudge, a.why || L.kinds[a.kind], true);
  const ok = await done;
  pt.call('allow', id, ok, $('#askKeep').checked);
}); });

/* ---------- what was talked about before ---------- */
let pastFrom = 'pick', record = null;
const when = (t) => new Intl.DateTimeFormat(S.lang, { dateStyle: 'medium', timeStyle: 'short' }).format(t), folder = (d) => (d || '').split(/[\\/]/).filter(Boolean).pop();
async function openPast() {
  const list = await pt.call('past');
  show('past'); $('#pastKept').textContent = L.pastKept[S.history]; $('#pastWipe').hidden = !list.length;
  $('#pastList').replaceChildren(...(list.length ? list.map((x) => el('button', { className: 's', onclick: () => openRecord(x.id) }, el('b', { textContent: x.title }), el('small', { textContent: [when(x.at), NAMES[x.agent], folder(x.cwd)].filter(Boolean).join(' · ') }), el('small', { textContent: `${L.pastCount(x.count)} · ${L.outcomes[x.outcome] || L.outcomes.none}` }))) : [el('p', { className: 'empty', textContent: S.history === 'off' ? L.pastOff : L.pastNone })]));
}
async function openRecord(id) {
  const r = (record = await pt.call('past:get', id)); if (!r) return openPast();
  $('#record h2').textContent = r.title; $('#record .with').textContent = [when(r.at), NAMES[r.agent], folder(r.cwd), r.name, r.screen].filter(Boolean).join(' · ');
  const line = (x) => {
    const said = r.results?.[x.id], left = x.status !== 'agreed' && !r.ids?.includes(x.id), img = el('img', { alt: '' }), pic = x.pic ? el('button', { className: 'shot', title: L.seeShot, ariaLabel: `${L.seeShot}: ${x.text}`, onclick: () => { $('#big img').src = img.src; $('#big').showModal(); } }, img) : null;
    if (pic) pt.call('past:shot', r.id, x.id).then((src) => { if (src) img.src = src; else pic.remove(); });
    return el('div', { className: `item ${x.status}` }, el('span', { className: 'x', textContent: x.text }), el('span', { className: 'gap' }), el('small', { textContent: said ? L.results[said] : left ? L[x.status] : r.ids && !r.ids.includes(x.id) ? L.leftOut : '' }), pic);
  };
  const part = (title, ...kids) => [el('h3', { textContent: title }), ...kids];
  $('#recordBody').replaceChildren(el('p', { className: 'end', textContent: L.outcomes[r.outcome] || L.outcomes.none }), ...part(L.list, ...(r.list.length ? r.list.map(line) : [el('p', { className: 'empty', textContent: L.reviewNone })])),
    ...(r.text ? part(L.recordSaid, el('p', { className: 'words', textContent: plain(r.text) })) : []), ...(r.log?.length ? part(L.talk, el('div', { className: 'log' }, ...r.log.map((e) => el('p', { className: e.who }, el('b', { textContent: e.who === 'me' ? L.meShort : L.aiShort }), el('span', { textContent: e.text }))))) : []));
  $('#recordGo').hidden = !all.some((s) => s.agent === r.agent && s.id === r.session); show('record');
}
$('#history').onclick = () => { pastFrom = document.querySelector('main:not([hidden])').id; openPast(); }; $('#pastBack').onclick = () => show(pastFrom); $('#recordBack').onclick = openPast;
$('#recordGo').onclick = () => { const s = all.find((x) => x.agent === record.agent && x.id === record.session); if (s) pickScreen(s); };
const forget = (title) => { $('#forget h2').textContent = title; return confirmBox('#forget'); };
$('#recordDel').onclick = async () => { if (!(await forget(L.recordAsk))) return; await pt.call('past:remove', record.id); openPast(); };
$('#pastWipe').onclick = async () => { if (!(await forget(L.pastAsk))) return; await pt.call('past:clear'); S.last = null; drawRecent(); openPast(); };
$('#pastWipe2').onclick = async () => { if (!(await forget(L.pastAsk))) return; await pt.call('past:clear'); S.last = null; drawRecent(); $('#pastWipe2').textContent = L.pastWiped; };

/* ---------- microphone: choice and test ---------- */
const micPick = el('select'), micGo = el('button', { type: 'button' }), micBars = el('span', { className: 'bars' }, el('i'), el('i'), el('i'), el('i')), micSaid = el('p', { role: 'status' });
const micBox = el('div', {}, el('div', { className: 'field' }, micPick, micGo, micBars), micSaid); // one set of controls, shown on whichever screen is open
let testing = null;
async function drawMics() {
  micPick.setAttribute('aria-label', L.mic); if (!testing) { micGo.textContent = L.micTest; micSaid.textContent = L.micHint; }
  const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && !['default', 'communications'].includes(d.deviceId));
  micPick.replaceChildren(new Option(L.micDefault, ''), ...list.map((d) => new Option(d.label, d.deviceId)));
  micPick.value = list.some((d) => d.deviceId === S.mic) ? S.mic : '';
}
navigator.mediaDevices.ondevicechange = drawMics;
micPick.onchange = async () => { await save({ mic: micPick.value }); if (testing) { stopTest(); testMic(); } };
function stopTest() { if (!testing) return; testing.stop?.(); clearTimeout(testing.end); testing = null; micGo.textContent = L.micTest; micSaid.textContent = L.micHint; }
async function testMic() {
  const me = (testing = { end: setTimeout(stopTest, 30000) }); micGo.textContent = L.micStop; micSaid.textContent = L.micSay;
  try {
    const mic = await openMic();
    const quiet = () => mic.getTracks().forEach((t) => t.stop());
    if (testing !== me) return quiet();
    drawMics(); // a Mac tells their names only from now on
    me.stop = quiet;
    const off = meter(new AudioContext(), mic, (v) => { drawBars(micBars.children, v); if (v > 0.35 && testing === me) micSaid.textContent = L.micOk; });
    me.stop = () => { off(); quiet(); };
  } catch { if (testing === me) { stopTest(); micSaid.textContent = L.micFail; } }
}
micGo.onclick = () => (testing ? stopTest() : testMic());

/* ---------- shortcuts ---------- */
const KEYS = ['keyPen', 'keyMic', 'keyUndo', 'keyClear', 'keyFold', 'keySend'];
function drawKeys(message = '') {
  for (const k of KEYS) $(`#${k}`).textContent = keyLabel(S[k]);
  $('#keyMsg').textContent = message;
}
for (const name of KEYS) {
  const b = $(`#${name}`);
  b.onclick = () => { b.classList.add('wait'); b.textContent = L.pressKey; };
  b.onblur = () => { if (b.classList.contains('wait')) { b.classList.remove('wait'); drawKeys(); } };
  b.onkeydown = async (e) => {
    if (!b.classList.contains('wait') || e.key === 'Tab') return;
    e.preventDefault();
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
    b.classList.remove('wait');
    if (e.key === 'Escape') return drawKeys();
    if (e.metaKey) return drawKeys(L.keyBad); // Windows and Cmd belong to the system
    const key = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.code.replace(/^(Key|Digit)/, '')].filter(Boolean).join('+');
    try { S = { ...S, ...(await pt.call('key:set', name, key)) }; drawKeys(); } catch (x) { drawKeys(why(x) === 'key-taken' ? L.keyTaken : L.keyBad); }
  };
}

/* ---------- is everything there? ---------- */
function openReady() { show('ready'); checkAll(); }
const row = (state, title, text, ...more) => el('div', { className: `c ${state}` }, el('i', { className: 'dot' }), el('div', {}, el('b', { textContent: title }), typeof text === 'string' ? el('small', { textContent: text }) : text), ...more);
// The voice, with its three ways right here once they press "change", or when the chosen one does not work yet.
let voiceAt = null, codexIs = null, payOpen = null;
function drawVoiceRow() {
  const on = talks(), codex = codexIs, sub = S.voiceMode === 'subscription', busy = S.voiceMode === 'pc' && getting != null, ok = sub ? codex?.plan : S.voiceMode === 'pc' ? S.offline || busy || S.me !== 'voice' : S.hasApiKey;
  const text = !on ? L.voiceNoneHint : sub ? (ok ? L.voiceSubOk : codex ? L.voiceSubNo : L.checking) : S.voiceMode === 'pc' ? (busy ? L.offLater(getting) : S.offline ? L.offReady : ok ? L.useFree : L.offNeed) : ok ? L.apiPay : L.noKey;
  // Without a voice the way that works now is the first button.
  $('#readyChat').classList.toggle('main', on && !ok && (!sub || !!codex)); $('#readyGo').classList.toggle('main', !on || !!ok || (sub && !codex));
  const at = voiceAt?.contains(document.activeElement) && document.activeElement, open = on && (payOpen ?? (!ok && (!sub || !!codex))), change = el('button', { textContent: !on ? L.voiceUse : open ? L.close : L.change, ariaExpanded: String(open), onclick: async () => { if (!on) { await save({ me: 'voice', ai: 'voice' }); drawSettings(); payOpen = true; return checkAll(); } payOpen = !open; drawVoiceRow(); } });
  const r = row(`${!on || (ok && !busy) ? 'ok' : busy || (sub && !codex) ? 'wait' : 'no'}${open ? ' open' : ''}`, on ? L.voiceRow({ subscription: L.paySub, api: L.payApi, pc: L.payPc }[S.voiceMode]) : L.voiceNone, el('div', {}, el('small', { textContent: text }), open ? $('#payBox') : null), change);
  if (!open) $('#payHere').append($('#payBox')); // never out of the page: its parts are looked up by name
  voiceAt?.replaceWith(r); voiceAt = r; if (at) (at.isConnected ? at : change).focus({ preventScroll: true }); // it was moved, so it lost the keyboard
}
async function checkAll() {
  stopTest(); codexIs = null;
  const rows = {}, put = (k, r) => { rows[k]?.replaceWith(r); rows[k] = r; };
  const titles = { ...NAMES, orca: 'Orca' };
  for (const a of Object.keys(titles)) put(a, row('wait', titles[a], L.checking));
  drawVoiceRow();
  const may = await maySee(), sees = MAC ? [row(may ? 'ok' : 'no', L.seeName, may ? L.seeOk : seeText())] : [];
  const see = row('eye', L.opt.see[0], boxOf('see')); see.hidden = true;
  $('#checks').replaceChildren(...sees, ...Object.values(rows), voiceAt, ...(S.ai === 'voice' ? [row('say', L.voiceName, voiceBox)] : []), row('mic', L.mic, micBox), row('bar', L.opt.bar[0], boxOf('bar')), see);
  drawMics(); drawVoices(); drawChoices();
  await Promise.all(Object.keys(titles).map(async (a) => {
    const mine = rows[a], r = await pt.call('check', a).catch(() => ({ state: 'error' }));
    if (!mine.isConnected) return; // checked again meanwhile
    const go = (label, what) => el('button', { textContent: label, onclick: async (e) => { await pt.call(what, a).catch(() => {}); if (what === 'login') e.target.closest('.c').querySelector('small').textContent = L.loginHint; } });
    put(a, row({ ok: 'ok', missing: 'none' }[r.state] || 'no', titles[a], { ok: a === 'codex' && r.signedIn && !r.plan ? L.signedKey : (r.signedIn ? L.signed : L.installed)(r.sessions), missing: a === 'orca' ? L.orcaNone : L.notInstalled, login: L.needLogin, error: L.checkFail }[r.state], r.state === 'missing' && a !== 'orca' ? go(L.install, 'install') : r.state === 'login' ? go(L.login, 'login') : null));
    if (a === 'codex') { codexIs = r; drawVoiceRow(); }
    if (a === 'agy') see.hidden = r.state === 'missing';
  }));
}
async function leaveReady() { stopSample(); await save({ guideSeen: true }); drawSettings(); show('pick'); load(); }
$('#recheck').onclick = async () => { if (MAC) await pt.call('recheck'); checkAll(); }; $('#readyOpen').onclick = openReady; $('#readyGo').onclick = openTips; $('#readyChat').onclick = async () => { await save({ me: 'chat', ai: 'chat' }); drawSettings(); openTips(); };
// The few things nobody should have to find out by themselves.
function openTips() { stopSample(); $('#tipList').replaceChildren(...L.tips.map(([i, title, text]) => el('li', {}, icon(i), el('div', {}, el('b', { textContent: title }), el('p', {}, ...rich(text)))))); show('tips'); $('#tipsGo').focus(); }
$('#tipsBack').onclick = openReady; $('#tipsGo').onclick = () => openTry(leaveReady, L.tryGo);

/* ---------- how it works ---------- */
const PICTURES = ['<div class="g1"><div><b></b><i></i></div><div class="on"><b></b><i></i></div><div><b></b><i></i></div></div><div class="gs"></div>', '<div class="gs"><span class="gb"></span><span class="gb"></span><svg viewBox="0 0 100 60" aria-hidden="true"><ellipse cx="50" cy="30" rx="44" ry="23"/></svg><em>2</em></div>', '<div class="gbar"><i></i><i></i><i></i><b></b></div>', '<div class="gl"><p class="on"></p><p class="on"></p><p></p><b></b></div>'];
function guide() {
  let n = 0; const d = $('#guide');
  const draw = () => {
    const [title, text] = L.guide[n];
    $('#slide figure').innerHTML = PICTURES[n]; for (const b of document.querySelectorAll('.gbar b')) b.textContent = L.end;
    $('#slide h2').textContent = title; $('#slide p:last-child').textContent = text;
    $('#guideNext').textContent = n === 3 ? L.guideDone : L.guideNext; $('#guideBack').style.visibility = n ? '' : 'hidden'; $('#guideSkip').style.visibility = n === 3 ? 'hidden' : '';
    $('#dots').replaceChildren(...PICTURES.map((_, i) => el('i', { className: i === n ? 'on' : '' })));
  };
  $('#guideNext').onclick = () => { if (n === 3) return d.close(); n++; draw(); }; $('#guideBack').onclick = () => { n--; draw(); };
  draw(); d.showModal(); $('#guideNext').focus();
}
$('#howto').onclick = guide; $('#tryOpen').onclick = () => openTry(() => show('set'), L.close);

pt.on('update', (u) => { $('#update').hidden = false; $('#updateGo').disabled = u.percent != null; $('#update p').textContent = u.later ? L.updateLater(u.version) : u.percent == null ? L.updateNew(u.version) : L.updateBusy(u.percent); });
$('#updateGo').onclick = async () => { $('#updateGo').disabled = true; $('#update p').textContent = L.updateBusy(0); try { await pt.call('update:install'); } catch { $('#update p').textContent = L.updateFail; $('#updateGo').disabled = false; } };
pt.call('settings:get').then((s) => { S = s; $('#ver').textContent = `Gariki ${s.version}`; drawSettings(); if (s.guideSeen) { show('pick'); load(); } else openReady(); });
