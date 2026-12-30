const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { ROOM, CliSession, safeId, randomUUID } = require('./cli');
const { output } = require('./env');
const picture = require('../picture');
const { SECRETS, secret, risky } = require('../permit');

const ROOT = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
const CHUNK = 128 * 1024;
// The sessions the user sees in the Claude app, from its own notes, which are only read. Empty: no such app here, or it keeps them in another way now. Then nothing is left out because of it.
const APP = process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support', 'Claude') : path.join(process.env.APPDATA || '', 'Claude');
async function inApp(root = APP) {
  const dir = path.join(root, 'claude-code-sessions'), names = (await fs.readdir(dir, { recursive: true }).catch(() => [])).filter((n) => /^local_.*\.json$/.test(path.basename(n)));
  const all = await Promise.all(names.map((n) => fs.readFile(path.join(dir, n), 'utf8').then(JSON.parse).catch(() => null)));
  return new Map(all.filter((x) => x?.cliSessionId).map((x) => [x.cliSessionId, !x.isArchived]));
}
// Sessions the user does not know: another program ran Claude Code for a task of its own ("sdk-..."), or the app that began it does not show it (any more).
// One that Gariki began belongs to the user. Those of a terminal and of an editor count as before.
function hidden(id, all, app) {
  if (app.has(id)) return !app.get(id);
  const from = all.map((m) => m.entrypoint).filter(Boolean);
  return from[0] === 'claude-desktop' ? app.size > 0 : from.length > 0 && from.every((f) => f.startsWith('sdk-')) && !all.some((m) => said(m).includes('[Gariki: live screen feedback]'));
}

const lines = (s) => s.split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const said = (m) => { const c = m.message?.content; return typeof c === 'string' ? c : c?.find?.((x) => x.type === 'text')?.text || ''; };

async function describe(file, st, app) {
  const f = await fs.open(file);
  try {
    const head = Buffer.alloc(Math.min(CHUNK, st.size)), tail = Buffer.alloc(Math.min(CHUNK, st.size));
    await f.read(head, 0, head.length, 0);
    await f.read(tail, 0, tail.length, st.size - tail.length);
    const h = lines(head.toString()), all = [...h, ...lines(tail.toString())];
    const cwd = all.findLast((m) => m.cwd)?.cwd;
    if (!cwd || hidden(path.basename(file, '.jsonl'), all, app)) return null;
    const t = all.findLast((m) => m.type === 'custom-title')?.customTitle || all.findLast((m) => m.type === 'ai-title')?.aiTitle
      || said(h.find((m) => m.type === 'user' && !m.isMeta && said(m) && !said(m).startsWith('<')) || {});
    return { agent: 'claude', id: path.basename(file, '.jsonl'), title: t.replace(/\s+/g, ' ').trim().slice(0, 120), cwd, updated: st.mtimeMs };
  } finally { await f.close(); }
}

async function list(limit = 40, root = ROOT, app = undefined) {
  app = await inApp(app); const out = [];
  const dirs = await fs.readdir(root).catch(() => []);
  const files = (await Promise.all(dirs.map(async (d) => (await fs.readdir(path.join(root, d)).catch(() => [])).filter((n) => n.endsWith('.jsonl')).map((n) => path.join(root, d, n))))).flat();
  const st = (await Promise.all(files.map(async (f) => ({ f, s: await fs.stat(f).catch(() => null) })))).filter((x) => x.s?.size).sort((a, b) => b.s.mtimeMs - a.s.mtimeMs);
  for (let i = 0; i < st.length && out.length < limit; i += limit) out.push(...(await Promise.all(st.slice(i, i + limit).map((x) => describe(x.f, x.s, app).catch(() => null)))).filter((x) => x?.title));
  return out.slice(0, limit);
}

function read(m) {
  if (m.type === 'control_request') return { control: m };
  if (m.type === 'control_response') return { reply: m.response };
  if (m.parent_tool_use_id) return;
  if (m.type === 'system' && m.subtype === 'status' && (m.status === 'compacting' || m.compact_result)) return { tidy: m.status === 'compacting' }; // it sums up a long conversation before it answers: 45 seconds and more
  if (m.type === 'stream_event') {
    const e = m.event;
    if (e.type === 'message_start') return { fresh: true };
    if (e.delta?.type === 'text_delta') return { delta: e.delta.text };
  }
  if (m.type === 'assistant') { const t = m.message.content.find((c) => c.type === 'tool_use'); if (t) return { activity: { type: t.name, command: t.input?.command || t.input?.file_path, what: t.input?.query || t.input?.url || t.input?.pattern || path.basename(t.input?.file_path || '') } }; }
  if (m.type === 'result') {
    const u = m.usage || {}, usage = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0);
    return m.is_error ? { usage, error: m.result || m.errors?.join(' ') || 'Claude Code could not answer.' } : { usage, final: m.result };
  }
}

// What the user themself last used in this session: model, effort and permission mode. `claude --resume` would take this PC's default instead.
// Our own turns are marked "sdk-cli" and do not count, unless the session has no others.
async function original(id) {
  const dirs = await fs.readdir(ROOT).catch(() => []);
  for (const d of dirs) {
    const text = await fs.readFile(path.join(ROOT, d, `${id}.jsonl`), 'utf8').catch(() => '');
    let theirs, ours, mode;
    for (let end = text.length; end > 0 && !(theirs && mode);) {
      const start = text.lastIndexOf('\n', end - 1), line = text.slice(start + 1, end);
      end = start;
      if (!line.includes('"permissionMode"') && !line.includes('"type":"assistant"')) continue;
      let m; try { m = JSON.parse(line); } catch { continue; }
      if (m.isSidechain) continue;
      const own = m.entrypoint === 'sdk-cli';
      if (!own) mode ??= m.permissionMode;
      if (m.type !== 'assistant' || !m.message?.model?.startsWith('claude')) continue;
      const found = { model: m.message.model, effort: m.effort || '' };
      if (own) ours ??= found; else theirs ??= found;
    }
    if (theirs || ours) return { ...(theirs || ours), mode };
  }
  return {};
}

// Claude Code lists its models when a client says hello. No question is asked, so this costs nothing.
const START = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'];
let known;
function models() {
  return (known ??= (async () => {
    const s = new CliSession({});
    try {
      await s._launch('claude', [...START, '--strict-mcp-config', '--no-session-persistence'], read);
      const r = await s._request({ subtype: 'initialize' });
      return r.models.filter((m) => m.value !== 'default').map((m) => ({ id: m.resolvedModel || m.value, name: m.displayName, efforts: m.supportedEffortLevels || [] }));
    } finally { await s._kill(); }
  })().catch((e) => { known = null; throw e; }));
}

// `plan`: signed in with a Claude account, not with an API key or a cloud provider.
const account = async () => { const a = JSON.parse(await output('claude', ['auth', 'status', '--json'])); return { signedIn: a.loggedIn, plan: a.authMethod === 'claude.ai' }; };

const KIND = { WebSearch: 'search', WebFetch: 'fetch', Read: 'read', Glob: 'read', Grep: 'read', Edit: 'edit', Write: 'edit', NotebookEdit: 'edit', Bash: 'command', PowerShell: 'command' };
const wants = (r) => { const i = r.input || {}, kind = KIND[r.tool_name] || 'tool'; return { kind, detail: String({ search: i.query, fetch: i.url, command: i.command, tool: r.tool_name }[kind] ?? i.file_path ?? i.notebook_path ?? i.path ?? '') }; };

class ClaudeSession extends CliSession {
  // `unborn`: a new session has no file yet, so there is nothing to resume until the first words went out.
  // `effort`: for the talk, '' = what the session used.
  constructor(info, { shots, model, effort = 'low', web }) { super(info); this.shots = shots; this.talkModel = model; this.talkEffort = effort; this.web = web; this.unborn = !info.id; this.id ||= randomUUID(); this.title = info.title; }
  // Does it work without asking, or hardly ever?
  get unasked() { return ['auto', 'bypassPermissions'].includes(this.mode); }
  #run(model, extra) {
    if (model) extra.push('--model', model);
    return this._launch('claude', [...START, '--include-partial-messages', ...(this.unborn ? ['--session-id', this.id, '--name', this.title] : ['--resume', safeId(this.id)]), '--permission-prompt-tool', 'stdio', ...extra], read);
  }
  // Only reading tools exist while we talk, so nothing can be changed before approval. The web needs the user's yes.
  // Hooks are commands too, so they stay off until then.
  async open() {
    if (!this.model && !this.unborn) Object.assign(this, await original(this.id));
    const file = path.join(this.shots, 'talk.json');
    // Claude Code would sum up a conversation of 370,000 tokens, in the middle of the talk and for good. With room for more the user's own app does that later.
    await fs.writeFile(file, JSON.stringify({ disableAllHooks: true, autoCompactWindow: 900000, permissions: { ask: ['Grep', ...SECRETS.map((g) => `Read(//**/${g})` /* anywhere, also where they allowed all reading */)] } }));
    await this.#run(this.talkModel || this.model, ['--permission-mode', 'default' /* theirs may be never to ask */, '--tools', `Read,Grep,Glob${this.web === 'off' ? '' : ',WebSearch,WebFetch'}`, '--strict-mcp-config', ...(this.talkEffort || this.effort ? ['--effort', this.talkEffort || this.effort] : []), '--settings', file]);
    if (!this.talkModel || this.talkModel === this.model || this.unborn) return;
    // A model that cannot hold this conversation would have it summed up in the user's own session first.
    if (await this.#left() < 0) { await this._kill(); throw new Error('too-long'); }
  }
  async #left() { const u = await this._request({ subtype: 'get_context_usage' }).catch(() => null); return u ? (u.autoCompactThreshold || u.maxTokens) - u.totalTokens : Infinity; }
  async tight() { return !this.unborn && await this.#left() < ROOM; }
  compact() { return this._send({ type: 'user', message: { role: 'user', content: '/compact' } }); }

  async ask({ text, images }, { onApproval, ...cb }) {
    if (!this.proc) await this.open();
    this._control = (m) => {
      const { tool_name: tool, input: i = {} } = m.request, ours = (m.request.decision_reason_rule_source || 'flagSettings') === 'flagSettings', // else a rule of their own wants them to be asked
        search = tool === 'Grep' && !secret(i.path || ''), sample = ours && tool === 'Read' && /[\\/]\.env\.[^\\/]*$/i.test(i.file_path || '') && !risky({ kind: 'read', detail: i.file_path }, this.cwd);
      // A search of a whole folder would show what stands in the files with passwords, and nobody would be asked: it leaves them out.
      if (search) i.glob = [i.glob, ...SECRETS.map((g) => `!${g.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)}`)].filter(Boolean).join(' '); // in capitals too: it tells them apart
      return this.#permit(m, async (w) => sample /* .env.example: our rule for .env.* stopped it */ || (ours && search && (!i.path || !risky(w, this.cwd))) || (['search', 'fetch', 'read'].includes(w.kind) && onApproval(w)));
    };
    const content = await this.#content(text, images);
    if (cb.cancelled?.()) return { text: '', interrupted: true };
    this.unborn = false;
    return this._send({ type: 'user', message: { role: 'user', content } }, cb);
  }
  async #content(text, images) { return [...images.map((p) => { const { mime, data } = picture.read(p); return { type: 'image', source: { type: 'base64', media_type: mime, data } }; }), { type: 'text', text }]; }

  async interrupt() {
    const t = this.turn;
    if (!t) return;
    t.stopped = true;
    setTimeout(() => { if (this.turn === t) this._kill(); }, 5000).unref(); // it does not listen any more: the next question starts it again
    this.proc?.stdin.write(JSON.stringify({ type: 'control_request', request_id: randomUUID(), request: { subtype: 'interrupt' } }) + '\n');
  }

  async #permit(m, allowed) {
    const p = this.proc, r = m.request, ok = r.subtype === 'can_use_tool' && (await allowed(wants(r)));
    p?.stdin.write(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: ok ? { behavior: 'allow', updatedInput: r.input } : { behavior: 'deny', message: 'The user declined this.' } } }) + '\n');
  }

  // Only when there is no Claude app to hand the list to. It may do what the user lets this session do anyway.
  async work({ text, images = [], model, effort }, { onApproval, ...cb }) {
    const content = await this.#content(text, images); // first: nothing may fail once the process that may edit is there
    await this.#run(model || this.model, ['--permission-mode', this.unasked ? this.mode : 'acceptEdits', ...(effort || this.effort ? ['--effort', effort || this.effort] : [])]);
    this._control = (m) => this.#permit(m, onApproval);
    if (cb.cancelled?.()) { await this._kill(); return { text: '', interrupted: true }; }
    // This process may edit, so it must not outlive the approved work.
    try { return await this._send({ type: 'user', message: { role: 'user', content } }, cb); } finally { this._control = null; await this._kill(); }
  }
}

module.exports = { list, own: ({ id }) => original(id), models, account, login: ['auth', 'login'], original, Session: ClaudeSession };
