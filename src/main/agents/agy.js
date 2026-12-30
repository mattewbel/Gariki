const fs = require('fs');
const os = require('os');
const path = require('path');
const { fileURLToPath } = require('url');
const { run, kill, output, cleanEnv } = require('./env');
const { ROOM, safeId } = require('./cli');
const { risky, secret } = require('../permit');
const { read } = require('../picture');

// agy sums up at half of what a model holds. This is the most it takes: a summary in the middle of the talk stops it for a while.
const LATE = 0.75;
const HOME = path.join(os.homedir(), '.gemini', 'antigravity-cli');

// `agy acp` speaks the Agent Client Protocol: JSON-RPC, one message per line.
class Acp {
  constructor(args, { onUpdate, onAsk, env } = {}) {
    const p = (this.proc = run('agy', ['acp', ...args], { env: { ...cleanEnv(), ...env } }));
    let buf = '', err = '';
    this.n = 0; this.pending = new Map();
    p.stdout.setEncoding('utf8').on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let m; try { m = JSON.parse(line); } catch { continue; }
        if (m.method === 'session/update') onUpdate?.(m.params);
        else if (m.method === 'session/request_permission') Promise.resolve(onAsk?.(m.params)).catch(() => false).then((ok) => this.#answer(m, ok));
        else if (m.method && m.id !== undefined) this.#send({ id: m.id, error: { code: -32601, message: 'not supported' } });
        else if (m.id !== undefined) { const w = this.pending.get(m.id); this.pending.delete(m.id); if (m.error) w?.reject(Object.assign(new Error(m.error.data?.message || m.error.message), { code: m.error.code })); else w?.resolve(m.result); }
      }
    });
    p.stderr.on('data', (d) => { err = (err + d).slice(-1500); });
    p.stdin.on('error', () => {});
    p.on('error', (e) => { err = e.message; });
    p.on('close', () => { this.proc = null; for (const { reject } of this.pending.values()) reject(new Error(err.trim().split('\n').pop() || 'Antigravity stopped.')); this.pending.clear(); });
  }
  #send(o) { this.proc?.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n'); }
  #answer({ id, params }, ok) {
    const o = params.options.find((x) => x.kind === (ok ? 'allow_once' : 'reject_once')); // never "always": that would change the user's own rules
    this.#send({ id, result: { outcome: o ? { outcome: 'selected', optionId: o.optionId } : { outcome: 'cancelled' } } });
  }
  req(method, params) { return new Promise((resolve, reject) => { if (!this.proc) return reject(new Error('Antigravity stopped.')); const id = ++this.n; this.pending.set(id, { resolve, reject }); this.#send({ id, method, params }); }); }
  note(method, params) { this.#send({ method, params }); }
  hello() { return this.req('initialize', { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: 'gariki', title: 'Gariki', version: '1' } }); }
  close() { return kill(this.proc); }
}

// The user's own conversations with their folders, without those agy's helpers have among themselves.
async function list(limit = 40) {
  const a = new Acp([]), all = [], late = setTimeout(() => a.close(), 15000); // one that hangs must not stay behind
  try {
    await a.hello();
    let cursor;
    do { const r = await a.req('session/list', cursor ? { cursor } : {}); all.push(...r.sessions); cursor = r.nextCursor; } while (cursor && all.length < 5000);
  } finally { clearTimeout(late); a.close(); }
  return all.map((s) => ({ agent: 'agy', id: s.sessionId, title: (s.title || '').replace(/^\/plan /, '').replace(/\s+/g, ' ').trim().slice(0, 120), cwd: s.cwd || '', updated: Date.parse(s.updatedAt) || 0 })).filter((s) => s.title).sort((x, y) => y.updated - x.updated).slice(0, limit);
}

// The conversations of the Antigravity app, which keeps them in a folder of its own (`home`); agy does not list those. Only read, like Orca's:
// what does not look as expected is left out. One without a project gets the folder the app has for such work.
function inApp(home = path.join(os.homedir(), '.gemini', 'antigravity')) {
  try {
    const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync(path.join(home, 'conversation_summaries.db'), { readOnly: true });
    let rows; try { rows = db.prepare("select conversation_id as id, title, preview, workspace_uris as at, last_modified_time as time from conversation_summaries where app_data_dir = 'antigravity' and nesting_depth = 0").all(); } finally { db.close(); }
    return rows.map((r) => {
      try {
        const [at] = JSON.parse(r.at || 'null') || [];
        return fs.existsSync(path.join(home, 'conversations', `${safeId(r.id)}.db`)) && { agent: 'agy', id: r.id, home, title: (r.title || r.preview).replace(/^\/plan /, '').replace(/\s+/g, ' ').trim().slice(0, 120), cwd: at ? fileURLToPath(at) : path.join(home, 'scratch'), updated: Date.parse(r.time) || 0 };
      } catch { return null; } // on another computer
    }).filter((s) => s?.title);
  } catch { return []; }
}

const LEVELS = ['low', 'medium', 'high', 'xhigh'], LEVEL = /-(low|medium|high|xhigh)$/;
// The reasoning level is part of agy's model names: "gemini-4-neon-high", "Gemini Neon (High)".
function parseModels(out) {
  const map = new Map();
  for (const [, id, name] of out.matchAll(/^([\w.-]+)\t(.+?)\s*$/gm)) {
    const base = id.replace(LEVEL, ''), m = map.get(base) || { id: base, name: LEVEL.test(id) ? name.replace(/ \([^)]*\)$/, '') : name, efforts: [] };
    if (LEVEL.test(id)) m.efforts.push(LEVEL.exec(id)[1]);
    map.set(base, m);
  }
  for (const m of map.values()) m.efforts.sort((a, b) => LEVELS.indexOf(a) - LEVELS.indexOf(b));
  return [...map.values()];
}
let known;
const models = () => (known ??= output('agy', ['models']).then(parseModels).catch((e) => { known = null; throw e; }));
// agy goes on with every conversation in the model of its settings, whatever that conversation used before. Orca keeps one for each chat.
const chosen = () => { try { return String(JSON.parse(fs.readFileSync(path.join(HOME, 'settings.json'), 'utf8')).model || ''); } catch { return ''; } }; // '': agy's own standard
const split = ({ model = '', effort = '' } = {}) => ({ model: model.replace(LEVEL, ''), effort: effort || LEVEL.exec(model)?.[1] || '' }); // the level may be in the name
const own = async (info) => split(info.home ? info.own : { model: chosen() });
const account = async () => ({}); // it says so only when its list is asked for: error -32000

// What agy wants to do, in the words of permit.js.
function wants({ toolCall: t }) {
  const i = Object.fromEntries(Object.entries(t.rawInput || t.args || {}).map(([k, v]) => [k.toLowerCase(), v])), at = i.path ?? i.filepath ?? i.absolutepath ?? t.locations?.[0]?.path;
  if (i.commandline ?? i.command) return { kind: 'command', detail: String(i.commandline ?? i.command) };
  const changes = ['edit', 'delete', 'move', 'execute'].includes(t.kind);
  if (i.url && !changes) return { kind: 'fetch', detail: String(i.url) };
  if (/web/i.test(t.name) && i.query && !changes) return { kind: 'search', detail: String(i.query) };
  if (['read', 'edit'].includes(t.kind) && at) return { kind: t.kind, detail: String(at) };
  return { kind: 'tool', detail: String(t.title || t.name || '') };
}

// The files with passwords and keys, by name: agy knows no wildcards in its rules, and asked about every file it would also ask about its own.
// shortcut: two folders deep, like apps/web/.env. Look further once somebody keeps them deeper.
function secretsIn(dir, deep = 2) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (!e.isDirectory() ? (secret(e.name) ? [path.join(dir, e.name)] : []) : deep && !['.git', 'node_modules'].includes(e.name) ? secretsIn(path.join(dir, e.name), deep - 1) : []));
  } catch { return []; } // a folder we may not look into
}

class AgySession {
  // `effort`: for the talk, '' = what the conversation used.
  constructor(info, { shots, model, effort = 'low', video, web }) {
    this.fresh = !info.id;
    Object.assign(this, { id: info.id, cwd: info.cwd, shots, talkModel: model, talkEffort: effort, wantsVideo: video, web });
    Object.assign(this, split(info.home ? info.own : {}));
    this.heading = info.id ? '' : `${info.title}\n\n`; // agy names a new conversation after its first line
    this.home = info.home; // see orca.js
  }
  get video() { return !!this.wantsVideo && /^gemini/.test(this.talkModel || this.model); } // tried with Gemini only

  async #connect(args, onAsk, env) {
    await this.close();
    if (this.readying === 'stop') throw new Error('stopped');
    const a = (this.acp = new Acp(args, { onAsk, env, onUpdate: (p) => this.#update(p) }));
    await a.hello();
    const r = await a.req(this.id ? 'session/resume' : 'session/new', { ...(this.id && { sessionId: safeId(this.id) }), cwd: this.cwd, mcpServers: [], additionalDirectories: [this.shots] });
    this.id ||= r.sessionId;
    this.now = Object.fromEntries((r.configOptions || []).map((c) => [c.id, c.currentValue]));
    this.model ||= this.now.model || ''; this.effort ||= this.now.thought_level || '';
  }
  // For this connection only: agy goes back to the conversation's own model and level by itself.
  async #choose(model, effort, mode) {
    const { acp } = this, set = async (configId, value) => {
      if (!value || value === this.now[configId]) return;
      const r = await acp.req('session/set_config_option', { sessionId: this.id, configId, value });
      for (const c of r?.configOptions || []) this.now[c.id] = c.currentValue; // another model brings a level of its own
    };
    await set('model', model);
    await set('thought_level', effort).catch(() => {}); // a model without levels
    await acp.req('session/set_mode', { sessionId: this.id, modeId: mode });
  }

  // While we talk, agy runs with a settings folder of our own, in which every way to change something is forbidden. The user's own
  // rules, which may allow everything, do not count there: "deny" always wins. If a later agy does not know this folder, plan mode is what is left.
  async open() {
    const lock = path.join(this.shots, 'agy', ...(this.home ? ['antigravity-cli'] : []));
    if (this.home) this.#copy(lock); else { fs.rmSync(lock, { recursive: true, force: true }); fs.mkdirSync(lock, { recursive: true }); }
    fs.writeFileSync(path.join(lock, 'settings.json'), JSON.stringify({ model: chosen() || undefined, permissions: { deny: ['command(*)', 'write_file(*)', 'mcp(*)', 'execute_url(*)', ...(this.web === 'off' ? ['read_url(*)'] : [])], ask: secretsIn(this.cwd).map((f) => `read_file(${f})`) } }));
    await this.#connect(this.home ? ['--gemini-dir', path.dirname(lock), '--app-data-dir', path.basename(lock)] : ['--cli_dir_name', path.relative(HOME, lock).replaceAll('\\', '/')], async (p) => {
      const w = wants(p);
      if (w.kind === 'read' && (!risky(w, this.cwd) || !risky({ ...w, detail: path.resolve(this.cwd, w.detail || '') }, this.shots))) return true;
      const t = this.turn, ok = ['search', 'fetch', 'read'].includes(w.kind) && !!(await t?.onApproval?.(w));
      if (!ok && t) t.denied = true;
      return ok;
    }, { AGY_CLI_AUTO_COMPACT_OVERRIDE: `${LATE * 100}%` });
    // One that is not offered any more: agy takes another, and the screen said what this one gets, so no video then.
    if (this.home && !this.talkModel && !(await models()).some((m) => m.id === this.model)) { this.model = this.now.model || ''; this.wantsVideo = false; }
    await this.#choose(this.talkModel || this.model, this.talkEffort || this.effort, fs.existsSync(path.join(lock, 'log')) ? 'default' : 'plan');
  }

  // A chat of Orca or of the Antigravity app lies in a folder of theirs, and they may have it open. So we talk to a copy, which goes with the pictures when the talk is over.
  #copy(to) {
    const file = path.join('conversations', `${safeId(this.id)}.db`);
    if (fs.existsSync(path.join(to, file))) return; // opened again in the middle of the talk
    fs.mkdirSync(path.join(to, 'conversations'), { recursive: true });
    const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync(path.join(this.home, file), { readOnly: true });
    try { db.prepare('VACUUM INTO ?').run(path.join(to, file)); } finally { db.close(); }
    for (const f of [path.join('brain', this.id), 'installation_id']) if (fs.existsSync(path.join(this.home, f))) fs.cpSync(path.join(this.home, f), path.join(to, f), { recursive: true, filter: (x) => path.basename(x) !== 'scratch' }); // work files, sometimes a gigabyte
  }

  // shortcut: agy does not say that it sums up, so we go by how full it is. Listen for its own word once it has one.
  #left() { return this.size ? this.size * LATE * 0.85 - this.used : Infinity; }
  async tight() {
    // It does not always say by itself how full a session is. "/usage" costs nothing and leaves no trace in the conversation.
    if (!this.fresh && !this.size) { const m = /Context: (\d+) \/ (\d+) tokens/.exec((await this.#prompt({ text: '/usage', images: [] }).catch(() => ({}))).text); if (m) Object.assign(this, { used: +m[1], size: +m[2] }); }
    return this.#left() < ROOM;
  }
  compact() { return this.#prompt({ text: '/compact', images: [] }); }

  #update({ sessionId, update: u }) {
    const t = this.turn;
    if (sessionId !== this.id) return;
    if (u.sessionUpdate === 'usage_update') Object.assign(this, { used: u.used, size: u.size });
    if (!t) return;
    if (t.tidy && /chunk|tool/.test(u.sessionUpdate)) { t.tidy = false; t.onActivity?.({ type: 'reasoning' }); }
    if (u.sessionUpdate === 'agent_message_chunk') { t.text += u.content?.text || ''; t.onText?.(t.text); }
    else if (u.sessionUpdate === 'tool_call') { const w = wants({ toolCall: u }); t.text = ''; t.onActivity?.({ type: u.kind || 'tool', command: w.detail, what: w.kind === 'read' ? path.basename(w.detail) : ['search', 'fetch'].includes(w.kind) ? w.detail : '' }); }
    else if (u.sessionUpdate === 'agent_thought_chunk' || (u.sessionUpdate === 'tool_call_update' && ['completed', 'failed'].includes(u.status))) t.onActivity?.({ type: 'reasoning' });
  }

  // `clip`: the video itself. As a file it would have to open it first, and may not.
  async #prompt({ text, images, clip }, cb) {
    const pics = images.map((f) => { const { mime, data } = read(f); return { type: 'image', mimeType: mime, data }; }), film = clip ? [{ type: 'resource', resource: { uri: 'gariki:///last-seconds.mp4', mimeType: 'video/mp4', blob: clip.toString('base64') } }] : [], t = (this.turn = { text: '', ...cb });
    if (this.#left() < 0) { t.tidy = true; t.onActivity?.({ type: 'tidy' }); }
    try {
      const r = await this.acp.req('session/prompt', { sessionId: this.id, prompt: [...pics, ...film, { type: 'text', text: this.heading + (this.cut ? '[I stopped your last answer. Do not go on with it.]\n\n' : '') + text }] });
      this.heading = ''; this.cut = !!t.stopped || r.stopReason === 'cancelled';
      if (r.usage) this.onUsage?.((r.usage.inputTokens || 0) + (r.usage.outputTokens || 0));
      if (!t.text && !this.cut && r.stopReason !== 'end_turn') throw new Error(`Antigravity stopped: ${r.stopReason}`);
      return { text: t.text, interrupted: !!t.stopped || r.stopReason === 'cancelled', denied: t.denied };
    } catch (e) { if (t.stopped) return { text: t.text, interrupted: true }; throw e; } finally { if (this.turn === t) this.turn = null; }
  }
  async ask(q, cb) {
    if (!this.acp?.proc) {
      this.readying = true;
      try { await this.open(); if (this.readying === 'stop') throw new Error('stopped'); } catch (e) { await this.close(); if (this.readying === 'stop') return { text: '', interrupted: true }; throw e; } finally { this.readying = false; } // half open it would not have our limits yet
    }
    if (cb.cancelled?.()) return { text: '', interrupted: true };
    let r = await this.#prompt(q, cb);
    // After a "no" agy ends its turn without a word, and the user would wait for an answer. (While it gets ready nobody waits: no onText.)
    // It may go on to the next file then and hear "no" again, so the last time it is to open nothing.
    for (const more of ['', ' Use no more tools.']) if (cb.onText && r.denied && !r.text && !r.interrupted && !cb.cancelled?.()) r = await this.#prompt({ text: `[Gariki] The user declined that. Answer their last words without it, in the same shape as always.${more}`, images: [] }, cb);
    return r;
  }
  async interrupt() {
    const t = this.turn;
    if (!t) { if (this.readying) { this.readying = 'stop'; this.acp?.close(); } return; } // its connection may hang
    t.stopped = true; this.acp.note('session/cancel', { sessionId: this.id });
    setTimeout(() => { if (this.turn === t) this.close(); }, 5000).unref(); // it does not listen any more: the next question starts it again
  }
  // The user's own agy settings and rules count here. What those want to be asked about, the user gets to see.
  async work({ text, images = [], model, effort }, { onApproval, ...cb }) {
    if (cb.cancelled?.()) return { text: '', interrupted: true };
    // This process may edit, so it must not outlive the approved work.
    try {
      this.readying = true;
      await this.#connect([], (p) => onApproval(wants(p)));
      await this.#choose(model || this.model, effort || this.effort, 'accept-edits');
      return cb.cancelled?.() ? { text: '', interrupted: true } : await this.#prompt({ text, images }, cb);
    } catch (e) { if (cb.cancelled?.()) return { text: '', interrupted: true }; throw e; } finally { this.readying = false; await this.close(); }
  }
  async close() { const a = this.acp; this.acp = null; if (this.turn) this.turn.stopped = true; await a?.close(); }
}

module.exports = { list, inApp, own, models, account, login: [], parseModels, wants, secretsIn, Session: AgySession };
