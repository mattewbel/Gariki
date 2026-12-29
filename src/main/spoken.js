const { words } = require('./words');

// The free voice reads every sign it is given, and what it makes of a path, a colour code or an emoji sounds broken.
// So it gets plain words only: what is written stays in the caption, what is spoken is cleaned here.
const EXT = /\b([\w-]+)\.(js|ts|jsx|tsx|css|scss|html|json|md|py|java|kt|vue|svelte|xml|yml|yaml|sql|sh|png|jpg|svg|txt|cs|cpp|go|rs|php|rb)\b/gi;
const UNIT = { px: 'px', rem: 'rem', em: 'em', ms: 'ms', '%': 'percent', dp: 'dp', pt: 'pt' };

function speakable(text, lang) {
  const w = (words[lang] || words.en).read;
  let t = String(text).normalize('NFC')
    .replace(/```[\s\S]*?(```|$)/g, ' ').replace(/[`*"“”„«»]+/g, '').replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1') // code blocks, links
    .replace(/https?:\/\/(?:www\.)?([^\s/?#)"'<>]+)[^\s)"'<>]*/gi, '$1')
    .replace(/#[0-9a-f]{3,8}\b/gi, ` ${w.color}`).replace(/\b(?:rgb|hsl)a?\([^)]*\)/gi, ` ${w.color}`)
    .replace(/(?:[a-z]:)?(?:[\w.@-]*[\\/])+([\w.-]+\.\w{1,6})\b/gi, '$1') // a path: its last part is enough
    .replace(EXT, (_, n, e) => `${n.replace(/[-_]+/g, ' ')} ${e.toUpperCase()}`)
    .replace(/(\d)\s*(px|rem|em|ms|dp|pt|%)(?![a-z])/gi, (_, n, u) => `${n}${w.gap}${w.unit[UNIT[u.toLowerCase()]] || u}`)
    .replace(/(\d)\s*[~～–]\s*(\d)/g, `$1${w.to}$2`)
    .replace(/^\s*(?:[-*•]|#+|\d+[.)])\s+/gm, '').replace(/[ \t]*\n+[ \t]*/g, '. ')
    .replace(/&/g, ` ${w.and} `).replace(/(\p{L})_(?=\p{L})/gu, '$1 ')
    .replace(/\s*(?:→|⇒|->|=>|[()[\]{}|;/\\]|\s[-–—]\s)\s*/g, ', ')
    .replace(/[^\p{L}\p{M}\p{N}\s.,!?'’:。、！？・¿¡-]/gu, ' ');
  if (lang === 'ko') t = koreanNumbers(t);
  t = t.replace(/\s+/g, ' ').replace(/\s+(?=[.,!?:。、！？])/g, '').replace(/[.,:、]*([!?！？])[.,!?！？]*/g, '$1').replace(/([,、:])(?:\s*[,.、:])+/g, '$1').replace(/([.。])(?:\s*[.,。、])+/g, '$1').replace(/,(?=\s*$)/, '').replace(/^[\s.,!?:'’。、！？-]+/, '').trim();
  if (!/[\p{L}\p{N}]/u.test(t)) return '';
  return /[.!?。！？]$/.test(t) ? t : `${t}${lang === 'ja' ? '。' : '.'}`; // without an end the voice goes on with sounds of its own
}

// Digits come out unclear in Korean ("2번" like "5번"), so they are written the way they are said.
const SINO = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'], ONES = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'], TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];
function sino(n) {
  if (!n) return '영';
  let out = '';
  for (const [size, name] of [[1e8, '억'], [1e4, '만']]) if (n >= size) { const k = Math.floor(n / size); out += (size === 1e4 && k === 1 ? '' : sino(k)) + name; n %= size; }
  for (const [size, name] of [[1000, '천'], [100, '백'], [10, '십']]) { const k = Math.floor(n / size); if (k) out += (k > 1 ? SINO[k] : '') + name; n %= size; }
  return out + SINO[n];
}
const native = (n) => (n === 20 ? '스무' : TENS[Math.floor(n / 10)] + ONES[n % 10]);
function koreanNumbers(t) {
  return t.replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
    .replace(/\d+(?:\.\d+)+/g, (n) => n.split('.').map((p, i) => (i ? [...p].map((d) => SINO[d] || '영').join('') : sino(+p))).join(' 점 ')) // 1.5, 0.9.0
    .replace(/(\d{1,2})(\s?)(번째|개|가지|군데|명|장|칸|줄|시간|시(?=[\s에.,까부]|$)|살|배(?=[\s로.,]|$)|곳|쪽(?=[\s을이.,]|$)|단계)/g, (m, n, s, u) => (+n > 0 && u !== '단계' ? `${u === '번째' && +n === 1 ? '첫' : native(+n)} ${u}` : `${sino(+n)} ${u}`))
    .replace(/\d+/g, (n) => (n.length > 9 || (n.length > 1 && n[0] === '0') ? [...n].map((d) => SINO[d] || '공').join('') : sino(+n)));
}

// Sentence by sentence, so that the first one is heard while the next is being made. Very short ones sound odd alone and join their neighbour.
function sentences(text) {
  const out = [];
  for (const s of text.split(/(?<=[.!?])\s+|(?<=[。！？])/)) {
    const t = s.trim(); if (!t) continue;
    if (out.length && (t.length < 8 || out.at(-1).length < 8)) out[out.length - 1] += ` ${t}`; else out.push(t);
  }
  return out;
}

// Whisper sometimes starts over at the end of a short sentence: "Make it blue. Make it". Someone who really says it twice means it once.
// Only the whole sentence, its first words, or its last words after a comma, and nothing around a question: "Start the work. No!" and "Don't allow it. Allow it!" stay as they are.
function unrepeated(text) {
  // Now and then it writes one sentence over and over until its limit cuts it off.
  const loop = /^(.*?)([^.!?。！？]{4,}?[.!?。！？]|[^.!?。！？]{6,}?(?=\s))(?:\s*\2){2,}\s*(.*)$/s.exec(text);
  if (loop) text = loop[1] + loop[2] + (!loop[3] || (/[\s가-힣぀-ヿ一-鿿]/.test(loop[3]) && loop[2].trim().startsWith(loop[3])) ? '' : ` ${loop[3]}`); // one word in Latin letters stays: the "No" after "Now start." is no cut-off "Now"
  for (const m of text.matchAll(/[.!?。！？]\s*/g)) {
    const head = text.slice(0, m.index + 1), more = text.slice(m.index + m[0].length), rest = more.replace(/[.!。！\s]+$/, '').toLowerCase(), h = ` ${head.slice(0, -1).split(/[.!?。！？]\s+/).pop().toLowerCase()} `;
    if (rest && !/[?？]/.test(m[0] + more) && (h === ` ${rest} ` || (/\S\s+\S/.test(rest) && (h.startsWith(` ${rest} `) || h.endsWith(`, ${rest} `))))) return head;
  }
  return text;
}

// Did the microphone hear our own voice? `after`: seconds the sound went on once we had stopped speaking. A person goes on, an echo does not.
// `said`: what we were reading.
function isEcho(text, after, said) {
  if (after < 0.25) return true;
  if (after > 0.6) return false;
  const squeeze = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), t = squeeze(text), s = squeeze(said);
  if (t.length > 3 && s.includes(t.slice(0, Math.ceil(t.length / 2)))) return true; // what was cut off is often misheard at its end
  const pairs = [...t].slice(1).map((c, i) => [...t][i] + c);
  return pairs.length > 0 && pairs.filter((p) => s.includes(p)).length / pairs.length > 0.6;
}

// How many semitones the voice goes up at the very end (16 kHz). 0 when there is too little voice to tell.
function rise(x) {
  const W = 640, H = 160, LONG = 230, loud = [], tone = [];
  for (let i = 0; i + W + LONG <= x.length; i += H) { let e = 0; for (let j = 0; j < W; j++) e += x[i + j] ** 2; loud.push(e); }
  const least = Math.max(...loud) * 0.0064, last = loud.findLastIndex((e) => e >= least);
  for (let k = Math.max(0, last - 45); k <= last; k++) {
    if (loud[k] < least) continue;
    const i = k * H; let best = 0, lag = 0;
    for (let L = 40; L <= LONG; L++) { // 70 to 400 Hz
      let a = 0, c = 0; for (let j = 0; j < W; j++) { a += x[i + j] * x[i + j + L]; c += x[i + j + L] ** 2; }
      const r = a / Math.sqrt(loud[k] * c + 1e-9); if (r > best + 0.01) { best = r; lag = L; }
    }
    if (best > 0.7) tone.push(16000 / lag);
  }
  const middle = tone.slice(-5).sort((p, q) => p - q)[2];
  return tone.length < 15 ? 0 : 12 * Math.log2(middle / Math.min(...tone.slice(-25)));
}
// Whisper writes some questions that only the voice marks ("같아?") with a full stop. Only a finished sentence of two words or more (Japanese has no spaces):
// people also go up where they will go on, and a short "응" must stay a yes.
// shortcut: with synthetic voices this found 2 of 3 rising questions and took 3 to 7 % of statements for one; a better recognizer would replace it.
const asked = (text, samples) => (/(\S\s+\S|[぀-ヿ].{3}).*(?<![.。])[.。]$/s.test(text) && rise(samples) >= 5 ? `${text.slice(0, -1)}?` : text);

module.exports = { speakable, sentences, isEcho, unrepeated, rise, asked };
