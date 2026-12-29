// The pen, on the screen and in the pictures. Not red or orange: that is the colour of the AI's own marks.
const PEN = { blue: '#2f7bff', sky: '#00b3d6', green: '#0f9d58', yellow: '#f2c200', pink: '#e23a9e', violet: '#8b3dff', black: '#12151c' }, WIDTH = { s: 2.5, m: 4, l: 7 };
const penOf = (c) => PEN[c] || (/^#[0-9a-f]{6}$/i.test(c) ? c : PEN.blue);
// Hue, strength and lightness of a colour of their own.
function hsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
  return [d ? 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) : 0, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
}
// Red to orange: next to the AI's marks nobody could tell them apart.
const nearAi = (hex) => { const [h, s, l] = hsl(hex); return (h > 345 || h < 38) && s > 0.4 && l > 0.3 && l < 0.85; };
const edgeOf = (hex) => (hsl(hex)[2] > 0.8 ? '#12151c' : '#fff'); // around the pen's line, so that it shows on everything
const MAC = /^Mac/.test(navigator.platform);
const TEXT = {}; // one file for each language, in lang/
let L;
function useLang(lang) {
  L = TEXT[lang] || TEXT.en;
  document.documentElement.lang = lang;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = L[e.dataset.t];
  for (const e of document.querySelectorAll('[data-tip]')) { e.title = L[e.dataset.tip]; e.setAttribute('aria-label', L[e.dataset.tip]); }
  for (const e of document.querySelectorAll('[data-tl]')) e.setAttribute('aria-label', L[e.dataset.tl]);
  for (const e of document.querySelectorAll('[data-ph]')) { e.placeholder = L[e.dataset.ph]; e.setAttribute('aria-label', L[e.dataset.ph]); }
}
const $ = (s) => document.querySelector(s);
function el(tag, props = {}, ...kids) { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k != null)); return e; }
// Electron puts "Error invoking remote method 'x': Error: " in front of every message.
const why = (e) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');
const NAMES = { codex: 'Codex', claude: 'Claude Code', agy: 'Antigravity' };
// Our own messages name a missing program in English, for the log; the user gets words that help.
// The AIs say in English what went wrong; for what happens to everybody some day there are words of ours. A used-up limit keeps theirs too: they tell when it starts again.
const KNOWN = [[/requires usage credits/, 'noCredit'], [/unknown (variant|option|command)|unexpected argument|flags provided but not defined|method not found/i, 'tooOld'], [/\b(usage|session|weekly|rate) limit|hit your [\w -]{0,20}limit|quota|resource.exhausted|too many requests|out of credits|insufficient (credits|balance|funds)/i, 'limit'], [/not logged in|run \/login|sign in again|\b401\b|unauthori[sz]ed/i, 'signIn'], [/ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|unable to connect|error sending request|stream disconnected|fetch failed|no such host/i, 'offline']];
const troubleOf = (m) => KNOWN.find(([re]) => re.test(m))?.[1];
const friendly = (m) => { const a = /^"(\w+)" is not installed/.exec(m)?.[1], k = troubleOf(m); return a ? L.missing(NAMES[a]) : m === 'too-long' ? L.tooLong : k === 'limit' ? `${L.limit} (${m.slice(0, 200)})` : k ? L[k] : m; };
const keyLabel = (k) => L.opt.hold[1].reduce((s, [key, name]) => (key ? s.replace(key, name) : s), k); // the names on the user's own keyboard
function radio(name, on, change) { const i = el('input', { type: 'radio', name, checked: on, className: 'sr' }); i.onchange = change; return i; }
// The screens and windows to choose from, on the start screen and in the toolbar. `chosen`: those that are chosen; `many`: more than one may be. `pick`: gets the new choice, never an empty one.
const keyOf = (t) => t?.displayId || t?.windowId;
const targetName = (t) => (t.displayId ? `${L.monitor} ${/\d+$/.exec(t.name)?.[0] || ''}`.trim() : t.name);
function tiles(seen, chosen, many, pick) {
  let now = chosen;
  const has = (l, t) => l.some((x) => keyOf(x) === keyOf(t)), all = [...seen, ...chosen.filter((t) => !has(seen, t))];
  const tile = (t) => {
    const i = Object.assign(radio('target', has(chosen, t), () => {
      const next = !many ? [t] : i.checked ? [...now, t] : now.filter((x) => keyOf(x) !== keyOf(t));
      if (next.length) pick(now = next); else i.checked = true; // one of them always stays
    }), { type: many ? 'checkbox' : 'radio' });
    return el('label', { className: `t${many ? ' many' : ''}`, title: t.name }, i, el('div', {}, t.thumb ? el('img', { src: t.thumb, alt: '' }) : null), el('span', { textContent: targetName(t) }));
  };
  const group = (title, list) => (list.length ? [el('h3', { textContent: title }), el('div', { className: 'grid' }, ...list.map(tile))] : []);
  return [...group(L.monitors, all.filter((t) => t.displayId)), ...group(L.windows, all.filter((t) => t.windowId))];
}
const howMany = (many, change) => [false, true].map((v) => el('label', {}, radio('many', v === many, () => change(v)), v ? L.manyScreens : L.oneScreen));
const icon = (name) => { const i = el('i', { className: 'ic' }); i.style.setProperty('--i', `url(assets/${name}.svg)`); return i; };
// When the plan starts again, as a sentence behind another one.
const backAt = (r) => (r?.back ? ` ${L.backAt(new Intl.DateTimeFormat(document.documentElement.lang, { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(r.back))}` : '');
// One line about what this feedback has used.
function usageText(u) {
  const s = Math.round(u.seconds), out = [];
  if (u.mode === 'pc') out.push(L.useFree);
  if (s) out.push(L.useVoice(L.time(Math.floor(s / 60), s % 60)) + (u.mode === 'api' ? ` (${L.about$((s / 60 * 0.05).toFixed(2))})` : ''));
  if (u.answers) out.push(L.useAnswers(u.answers));
  if (u.tokens) out.push(L.useTokens(new Intl.NumberFormat(document.documentElement.lang, { notation: 'compact', maximumFractionDigits: 1 }).format(u.tokens)));
  return out.join(' · ');
}
