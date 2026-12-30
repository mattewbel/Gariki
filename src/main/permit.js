const fs = require('fs');
const path = require('path');
const { words } = require('./words');

// What an agent asks permission for: { kind: 'search' | 'fetch' | 'read' | 'edit' | 'command' | 'tool', detail }.
// Risky requests need a click: a mis-heard word or "keep allowing" must never be enough for them.
const DANGER = new RegExp([
  String.raw`\b(rm|rmdir|rd|del|erase|unlink\w*|shred|truncate|mkfs|diskpart|format|remove-item|clear-content|ri|rimraf|rmtree|rmsync|removedirs?|mv|move|move-item|dd)\b`,
  String.raw`os\.remove|\s-delete\b|\bdrop\s+(table|database)\b|\bdelete\s+from\b`,
  String.raw`\bgit\s+(-\S+\s+(\S+\s+)?)*(push|reset|clean|checkout|restore|rebase|stash|filter-\w+|branch\s+-d)\b`,
  String.raw`\b(publish|deploy|curl|wget|iwr|irm|invoke-\w+|iex|start-bitstransfer|ssh|scp|sftp|ftp|gh)\b`,
  String.raw`\b(taskkill|kill|pkill|stop-process|shutdown|restart-computer|reg|schtasks|sc|setx|sudo|runas|chmod|chown|icacls|takeown)\b`,
  String.raw`-enc\w*\s|base64|\beval\b`,
].join('|'), 'i');
// Only these can be allowed by voice or for a whole job: looking around, and the project's own checks and builds.
// Everything else needs a click, because no list of bad commands is ever complete.
const PLAIN = new RegExp(`^(${[
  String.raw`(ls|dir|cat|type|head|tail|wc|pwd|echo|cd|tree|rg|grep|findstr|sort|uniq|which|where|test-path|get-(content|childitem|item|location|filehash|command)|select-(object|string)|measure-object|set-location|sed -n)(\s|$)`,
  String.raw`find\s(?!.*\s-(exec|ok|fprint))`,
  String.raw`git\s+(status|diff|log|show|rev-parse|ls-files|blame|grep)\b`,
  String.raw`(npm|pnpm|yarn|bun)(\.cmd)?\s+((run\s+)?(test|build|lint|check|typecheck|type-check|compile|verify)(:[\w:-]+)?|t|ls|list|-v|--version)(\s|$)`,
  String.raw`(npx\s+(--no-install\s+)?)?(tsc|eslint|prettier|vitest|jest|mocha|stylelint)(\s|$)`,
  String.raw`(node|python3?|py)\s+(--version|-V|--check|--test|-m\s+(pytest|unittest|py_compile))(\s|$)`,
  String.raw`(\.[\\/])?gradlew(\.bat)?(\s+(:?([\w-]+:)*((assemble|compile|lint|test|check)\w*|build)|--(info|quiet|stacktrace|offline|no-daemon)))+$`,
  String.raw`(pytest|ruff|mypy|(cargo|go|dotnet)\s+(build|test|check|vet)|flutter\s+(analyze|test|build))(\s|$)`,
].join('|')})`, 'i');
// With these options even they write a file or start another program.
const WRITES = /\s--(output|pre|fix|write|in-place|open-files)\b|^(sort|tree)\s.*-\w*o|^uniq(?!(\s+-\S+)*$)|^sed\s(?!-n\s+["']?\d+(,(\d+|\$))?p["']?(\s+[^-\s]\S*)*$)|prettier\s.*-w\b|^git\s.*\s-O/i;
// PowerShell runs what stands in ( ) and { }, whatever comes before it: "echo (del a)". In quotes it is only text. PowerShell takes curly quotes for quotes too, so one of those may end what a plain one began.
const CODE = /[(){}\u2018-\u201e]/, unquoted = (c) => c.replace(/"[^"\u201c-\u201e]*"|'[^'\u2018-\u201b]*'/g, '""');
const plain = (all) => { const c = all.replace(/\d?>&\d|\d?>\s*(\/dev\/null|nul|\$null)(?=\s|$)/gi, ''); return !/`|\$\(|<\(|>|\n/.test(c) && !(/[(){}]/.test(c) && CODE.test(unquoted(c))) && c.split(/&&|\|\||[;|&]/).map((x) => x.trim()).every((x) => PLAIN.test(x) && !WRITES.test(x)); };
// The shell itself must be the first word: with another command before it, that one must not get lost.
const SHELL = /^("[^"]*[\\/]|"|[^\s"&|;]*[\\/])?(powershell|pwsh|cmd|bash|zsh|sh)(\.exe)?"?\s+((-NoProfile|-NonInteractive|-NoLogo)\s+)*(-Command|-lc|-c|\/d \/s \/c|\/c)\s+/i;
// What the shell is told to do, without the quotes around all of it.
const inner = (d) => d.replace(SHELL, '').trim().replace(/^("|')([\s\S]*)\1$/, '$2');
// Code between two quoted pieces, which are not one text: "echo a" (del b) "c". And PowerShell never sees the quotes around single words after -Command: what looks like text there (echo "(del a)") is code.
const codeIn = (d) => {
  const shell = d.match(SHELL)?.[0] || '', c = d.slice(shell.length).trim(), one = /^("(\\.|[^"\\])*"|'[^']*')$/.test(c);
  return /[(){}]/.test(/powershell|pwsh/i.test(shell) && !one ? c : c.replace(/"(\\.|[^"\\])*"|'[^']*'/g, ''));
};
// Tokens that name a place by themselves: C:\x, \\server, /x, ~, .. and the home folder variables.
// A place in quotes may have spaces, one without ends at the first.
const PLACE = String.raw`(?:[a-z]:[\\/]|\\\\|\/(?!dev\/null)(?=\w)|~|\.\.(?=[\\/\s"']|$)|\$home|\$env:|%\w+%)`;
const PLACES = new RegExp(String.raw`"(${PLACE}[^"';|&,()$%<>]*)"|'(${PLACE}[^"';|&,()$%<>]*)'|(?:^|[\s"'=(,;>|&])(${PLACE}[^\s"';|&)]*)`, 'gi');
const placesIn = (c) => [...c.matchAll(PLACES)].map((m) => m[1] ?? m[2] ?? m[3]);

// Every other word that may be a path: "link/x" can lead out of the project too. One with a wildcard counts up to the folder before it.
const namesIn = (c) => [...c.matchAll(/"([^"]*)"|'([^']*)'|([^\s"'=(),;|&<>]+)/g)].map((m) => (m[1] ?? m[2] ?? m[3]).replace(/[^\\/]*[*?|:<>\n][^]*$/, '')).filter((t) => t && !/^[\\/~$%-]/.test(t));

// Files made to hold passwords and keys. The AI may read them during the talk, but not without asking, also inside the project.
const SECRETS = ['*.env', '.env.*', '.netrc', '_netrc', '*.pem', '*.key', '*.p8', '*.p12', '*.pfx', '*.jks', '*.keystore', '*.ppk', 'id_rsa', 'id_ecdsa', 'id_ed25519', 'id_ecdsa_sk', 'id_ed25519_sk'];
const SECRET = new RegExp(`^(?!.*\\.(example|sample|template|dist|defaults?)$)(${SECRETS.map((g) => g.replaceAll('.', '\\.').replaceAll('*', '.*')).join('|')})$`, 'i');
const secret = (p) => SECRET.test(p.split(/[\\/]/).pop().replace(/:.*|[. ]+$/g, '')); // for Windows "x.pem." and "x.pem::$DATA" are x.pem

// Where it really is: a link inside the project may lead out of it. What is not there yet is judged by its folder, a link to nothing by nobody: then they click.
function real(p) {
  try { return fs.realpathSync.native(p); } catch (e) {
    const d = path.dirname(p); if (d === p) return p;
    if (!['ENOENT', 'ENOTDIR'].includes(e.code) || (e.code === 'ENOENT' && fs.lstatSync(p, { throwIfNoEntry: false }))) throw e;
    return path.join(real(d), path.basename(p));
  }
}
const leaves = (dir, p) => { const rel = path.relative(dir, p); return /^\.\.([\\/]|$)/.test(rel) || path.isAbsolute(rel); };
function outside(p, cwd) {
  if (/^(~|\$|%)/.test(p)) return true;
  try {
    const at = process.platform === 'win32' ? p.replace(/^\/([a-z])(?=\/)/i, '$1:') : p, full = path.resolve(cwd, at), home = real(cwd);
    if (leaves(cwd, full) && leaves(home, full)) return true; // said before anything is looked up there: it may be another computer
    // "link/.." is where the link is for Windows, and where it leads to for a Mac. Both have to be inside.
    const { root } = path.parse(at); let walk = root ? path.parse(full).root : cwd;
    for (const part of at.slice(root.length).split(/[\\/]/)) walk = part === '..' ? path.dirname(real(walk)) : path.join(walk, part);
    return leaves(home, real(full)) || leaves(home, real(walk));
  } catch { return true; }
}

// `unsure`: not all of the places are known. `removes`: an edit that deletes files; `detail` has a line for each of them, and for each place outside the project. `at`: a command runs in this folder, outside the project.
function risky({ kind, detail, unsure, removes, at }, cwd) {
  if (kind === 'search' || kind === 'fetch') return false;
  if (!cwd || !detail || unsure || removes || at) return true;
  if (kind === 'read' || kind === 'edit') return outside(detail, cwd) || (kind === 'read' && secret(detail));
  if (kind !== 'command') return true;
  const c = inner(detail);
  return !plain(c) || codeIn(detail) || DANGER.test(c) || [...placesIn(c), ...namesIn(c)].some((p) => outside(p, cwd));
}

// What a command does, in words for someone who does not read commands. A command can match several.
const DOES = [
  ['remove', /\b(rm|rmdir|rd|del|erase|unlink\w*|shred|truncate|remove-item|clear-content|ri|rimraf|rmtree|rmsync|removedirs?)\b|os\.remove|\s-delete\b|\bgit\s.*\bclean\b/i],
  ['undo', /\bgit\s+(-\S+\s+(\S+\s+)?)*(reset|checkout|restore|rebase|stash|filter-\w+)\b/i],
  ['send', /\bgit\s+(-\S+\s+(\S+\s+)?)*push\b|\b(publish|deploy|scp|sftp)\b/i],
  ['stop', /\b(taskkill|kill|killall|pkill|stop-process)\b/i],
  ['system', /\b(shutdown|restart-computer|reg|schtasks|setx|sudo|runas|chmod|chown|icacls|takeown|diskpart|format|launchctl|defaults|diskutil|osascript)\b/i],
  ['install', /\b(npm|pnpm|yarn|bun)(\.cmd)?\s+(i|install|add|ci)\b|\bpip3?\s+install\b|\b(winget|choco)\b|\bbrew\s+(install|upgrade|uninstall)\b/i],
  ['net', /(?<!\.)\b(curl|wget|iwr|irm|invoke-\w+|start-bitstransfer|ssh|ftp|gh)\b|\bgit\s+(pull|fetch|clone)\b/i],
];
const LOOKS = /^(ls|dir|cat|type|head|tail|wc|pwd|echo|cd|tree|rg|grep|findstr|sort|uniq|which|where|find|test-path|get-|select-|measure-|set-location|sed|git)/i;
function describe({ kind, detail, removes, at }, cwd, lang) {
  const t = say(lang).does, d = String(detail || '');
  if (removes) return d.split('\n').some((p) => !cwd || outside(p, cwd)) ? `${t.remove} ${t.outside}` : t.remove;
  if (kind === 'search' || kind === 'fetch') return '';
  if (kind === 'read' || kind === 'edit') return [(!cwd || !d || outside(d, cwd)) && t.outside, kind === 'read' && secret(d) && t.secret].filter(Boolean).join(' ') || t[kind];
  if (kind !== 'command') return t.tool;
  const c = inner(d), out = DOES.filter(([, re]) => re.test(c)).map(([k]) => t[k]), known = out.length > 0;
  // Next to a known command, /F and /IM are more likely its options than places.
  if (at || (cwd && [...placesIn(c), ...namesIn(c)].some((p) => (!known || !/^\/\w{1,4}$/.test(p)) && outside(p, cwd)))) out.push(t.outside);
  if (!known) out.push(!plain(c) || codeIn(d) ? t.unknown : c.split(/&&|\|\||[;|&]/).every((x) => LOOKS.test(x.trim())) ? t.look : t.check);
  return out.join(' ');
}

const bare = (text) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC'); // "sí" and "si" are the same answer
const squeeze = (text) => bare(text).replace(/[\s.,!?~"'’…¡¿、。！？・-]+/g, '');
// Korean and English are below, as rules. The other languages have lists of what people say (`hear` in words.js): one of those, with little words around it.
const HEARD = Object.fromEntries(Object.entries(words).filter(([, w]) => w.hear).map(([lang, { hear }]) => {
  const any = (...l) => [...new Set(l.flat().map(squeeze))].sort((a, b) => b.length - a.length).join('|');
  // "no" may stand before a refusal only: "não aprovo" must never be heard as "aprovo".
  return [lang, Object.fromEntries(['deny', 'allow', 'list', 'work', 'end', 'yes', 'no'].map((k) => [k, new RegExp(`^(${any(hear.lead, k === 'deny' ? hear.no : [])})*(${any(hear[k])})(${any(hear[k], hear.tail)})*$`)]))];
}));
// Answers are short. On long texts these rules would take seconds, because the little words can be told apart in many ways.
const heard = (t, lang, ...kinds) => HEARD[lang] && t.length <= 60 && kinds.find((k) => HEARD[lang][k].test(t));
const against = (text, lang) => { const t = ` ${bare(text).replace(/[^\p{L}\p{N}]+/gu, ' ')} `; return !!words[lang]?.hear?.against.map(bare).some((w) => t.includes(/[a-z]/.test(w) ? ` ${w} ` : w)); };
const LEAD = String.raw`(자|이제|그럼|그러면|네|응|예|어|음|아니요?|아뇨|그래|좋아|오케이|그냥|ok|okay|yes|no|now|just|please|lets)*`;
// "Let's look right away" is about the list: never a start.
const GO = '(?!보|봅)(시작|들어가|진행|고고?|가)?(하|할|해|합|시|게|래|자|죠|줘|주세|갑|니|다|요|봅|보)*';
// "Let's start the work."
const START = new RegExp(`^${LEAD}(바로|지금)?작업(을|에|으로)?(바로|지금)?(시작|들어가|들어갑|진행)${GO}$|^${LEAD}(start|begin)(the)?(work|working)(now|rightaway|please)?$`);
const ASKS = /[?？¿]/; // anywhere: "start now?!"
// Words that speak against starting at once. The agent may have read them as "start"; then we ask once more.
const doubts = (text, lang) => ASKS.test(text) || against(text, lang) || /말고|말아|말자|지(는|도|를)?\s*(마|말)|않|안\s*(해|할|돼)|아직|나중|취소|잠깐|기다|멈|\b(\w+n['’]?t|not|no|never|nothing|wait|later|cancel|stop|hold)\b/i.test(text);
// Which of the two ways to end did they choose? Only clear words count; null leaves it to the agent, or to asking again.
function choice(text, lang) {
  const t = squeeze(text), asks = ASKS.test(text); // "Start now?" is a question, not an answer
  if (asks && !/목록|리스트|list|リスト|一覧/i.test(text)) return null;
  const other = heard(t, lang, 'list', 'work'); if (other && !(asks && other === 'work')) return other;
  if (t.length > 34 || /말고|말아|지마|않|안(해|할|돼)|아직|나중|dont|not/.test(t.replace(/^.*(목록|리스트)(은|는)?(말고|안봐도돼요?|필요없(어|고)요?)/, ''))) return null;
  if (!asks && !/\bno\b/i.test(text) && (START.test(t) || new RegExp(`^${LEAD}((최종)?(목록|리스트)(은|는)?(말고|안봐도돼요?|필요없(어|고)요?))?${LEAD}(지금)?(바로|곧바로)(작업|수정)?(을|에|으로)?${GO}$|^${LEAD}(시작|진행)(하자|하죠|해|해줘|해주세요|할게|합시다)요?$|^${LEAD}(start|begin|go)(the)?(work|working|it)?(now|rightaway|straightaway|please)$`).test(t))) return 'work';
  if (new RegExp(`^${LEAD}((최종)?(목록|리스트)(을|를|부터|먼저|좀|한번|한번만|이나)*(보여|볼|봐|보|확인|띄|열)?|(바로|지금)?(보여|볼|봐|보|봅|확인))(여|줘|주세|주|줄|래|게|자|죠|볼|보|봅|시|다|할|하|해|워|어|고|싶|요|좀|먼저)*$|^${LEAD}(show|see|seeing)(me)?(the)?(final)?(list|it)(first|please)?$|^${LEAD}(the)?(final)?list(first|please)?$`).test(t)) return 'list';
  return null;
}
// A short answer to one of our own questions, heard by speech recognition. Null: it is about something else.
// "Allow it?" is no permission. It counts as a plain "yes", after which we ask again.
function intent(text, lang) { const k = meaning(text, lang); return k === 'allow' && ASKS.test(text) ? 'yes' : k; }
function meaning(text, lang) {
  const t = squeeze(text);
  if (t.length < 24) {
    if (/^(아니|아뇨|응|네|no)*(요)?(이건|그건|그거|이거)?((허용|허락|승인)(은|을)?)?(거부|거절|안돼|안되|하지마|하지말|안해|안할래|deny|reject|dont|donot)(할게|해줘|해주세요|해|합니다|아줘|아|allow|allowit|doit|it|that)?요?$/.test(t)) return 'deny';
    if (/^(응|네|예|그래|좋아|오케이|어|ok|okay|yes)*(이번작업동안)?(계속|항상|always)?(허용|승인|허락|allow|approve)(할게|해도돼|해|해줘|해주세요|합니다|하세요|it)?요?$/.test(t)) return 'allow';
    if (/^(자|이제|그럼|네|응|오케이|좋아|ok|okay)*(피드백|대화)(을|를|은)?(이제|여기서|그만)*(끝|종료|마칠|마쳐|마치|마무리|그만)(내|낼|냅|났|할|하|해|합|시|게|래|자|줘|주세|니|다|어|이|야|에|지)*요?$/.test(t) || /^(ok|okay|now|please|lets)*(end|finish|stop)(the|this)?(feedback|session|conversation)(now|please)?$/.test(t) || START.test(t)) return 'end';
    if (/^(응|네|예|그래|좋아|오케이|어|맞아|끝내|보여|ok|okay|yes|yeah|yep|sure)+(요|줘|주세요|끝내줘|끝내|그렇게해줘|해줘|please)*$/.test(t)) return 'yes';
    if (/^(아니요?|아뇨|아직요?|계속|잠깐만?요?|더|no|nope|notyet|wait)+(야|요|이요|아니야|아니에요|할게|할래|하자|있어|얘기할게|이야기할게|말할게)*$/.test(t)) return 'no';
  }
  const k = heard(t, lang, 'deny', 'allow', 'end', 'work', 'yes', 'no');
  return k === 'work' ? 'end' : k || null;
}
// "…and make it bold. End feedback": answer first, then ask about ending.
const wantsEnd = (text, lang) => !!heard(squeeze(text.split(/[.!?,。！？、]/).filter((x) => x.trim()).pop() || ''), lang, 'end') || /(피드백|대화)\s*(을|는|은)?\s*(끝|종료|마무리|마칠)(내|낼|냅|할|하|해|합|시|게|래|자|줘|주세|니|다|요)*[\s.!]*$|\b(end|finish)\s+(the\s+)?(feedback|session)[\s.!]*$/i.test(text);

// "Shall the rest wait until after the feedback?" - "No, go on."
const goesOn = (text, lang) => { const t = squeeze(text); return t.length < 24 && !/나중|later|plustard|despues|depois|spater|後|あと/.test(t) && (['no', 'deny'].includes(intent(text, lang)) || /^(응|네|예|아니요?|아뇨|그냥|지금|ok|okay|yes|no|just|please|はい|いいえ|このまま|si|sigue|oui|non|ja|nein|bitte|mach|sim|nao|pode)*(계속|続け|continu|segui|sigue|weiter|keep|goon|carryon)/.test(t)); };

const say = (lang) => (words[lang] || words.en).say;
// Read aloud: a name is enough, the whole text is on the screen.
function question({ kind, detail }, isRisky, lang, does = '') {
  let d = String(detail || ''); const tell = kind === 'command' || (kind === 'read' && secret(d));
  if (kind === 'fetch') try { d = new URL(detail).hostname; } catch { /* keep the text */ }
  if (kind === 'read' || kind === 'edit') d = path.basename(d);
  d = d.slice(0, 80);
  return `${say(lang)[kind](d)} ${tell && does ? `${does} ` : ''}${isRisky ? say(lang).click : say(lang).ask}`;
}

module.exports = { SECRETS, secret, risky, describe, intent, choice, doubts, wantsEnd, goesOn, question, say };
