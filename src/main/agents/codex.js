const { EventEmitter } = require('events');
const { randomUUID } = require('crypto');
const { run, kill } = require('./env');
const { url } = require('../picture');
const { risky } = require('../permit');

// One `codex app-server` process serves both the voice call and Codex sessions, on the user's own ChatGPT sign-in.
class CodexServer extends EventEmitter {
  constructor() { super(); this.setMaxListeners(50); this.nextId = 0; this.pending = new Map(); this.onRequest = new Map();
    this.on('error', () => {}); // Codex tells about its retries under this name, and Node throws an 'error' nobody listens to. A turn that fails says so itself.
  }

  start() { return (this.ready ??= this.#start().catch((e) => { this.stop(); throw e; })); }

  // Without the delay setting this server would hold a finished session for a while and lock the Codex app out of it.
  async #start() {
    const p = (this.proc = run('codex', ['app-server', '-c', 'thread_unload_delay_secs=0']));
    let buf = '', err = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (d) => {
      if (this.proc !== p) return;
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.trim()) this.#line(line); }
    });
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.stdin.on('error', () => {});
    p.on('error', (e) => { err = e.message; });
    p.on('close', () => {
      if (this.proc !== p) return;
      const e = Object.assign(new Error(`Codex stopped. ${err.trim().split('\n').pop() || ''}`.trim()), { down: true });
      for (const { reject } of this.pending.values()) reject(e);
      this.pending.clear(); this.ready = this.proc = null; this.emit('down', e);
    });
    await this.req('initialize', { clientInfo: { name: 'gariki', title: 'Gariki', version: require('../../../package.json').version }, capabilities: { experimentalApi: true } });
    this.send({ method: 'initialized' });
  }

  #line(line) {
    let m;
    try { m = JSON.parse(line); } catch { return; }
    if (m.method && m.id !== undefined) return void this.#serverRequest(m);
    if (m.id !== undefined) {
      const w = this.pending.get(m.id);
      this.pending.delete(m.id);
      return void (m.error ? w?.reject(new Error(m.error.message)) : w?.resolve(m.result));
    }
    this.emit(m.method, m.params);
  }

  async #serverRequest(m) {
    const h = this.onRequest.get(m.params?.threadId);
    try {
      const result = h && (await h(m.method, m.params));
      if (!result) throw new Error('not supported');
      this.send({ id: m.id, result });
    } catch (e) { this.send({ id: m.id, error: { code: -32601, message: e.message } }); }
  }

  send(o) { this.proc?.stdin.write(JSON.stringify(o) + '\n'); }
  req(method, params) {
    return new Promise((resolve, reject) => { const id = ++this.nextId; this.pending.set(id, { resolve, reject }); this.send({ id, method, params });
      setTimeout(() => { if (this.pending.delete(id)) reject(Object.assign(new Error('Codex does not answer.'), { down: true })); }, 120000).unref(); }); // every one of them is answered at once, also the one that starts a turn
  }
  async call(method, params) { await this.start(); return this.req(method, params); }
  // shell:true puts a cmd.exe in front, so end the whole tree of the process we started.
  stop() { const p = this.proc; this.proc = this.ready = null; for (const { reject } of this.pending.values()) reject(new Error('Codex stopped.')); this.pending.clear(); return kill(p); }
}

const server = new CodexServer();

async function list(limit = 40) {
  const { data } = await server.call('thread/list', { limit, sortKey: 'updated_at', archived: false, useStateDbOnly: true });
  return data.map((t) => ({ agent: 'codex', id: t.id, title: (t.name || t.preview || '').replace(/\s+/g, ' ').trim().slice(0, 120), cwd: t.cwd, updated: t.updatedAt * 1000 }));
}

// Does it work without ever asking? One that may only read is given another way for our work, which does ask: see work().
const unasked = (r) => r.approvalPolicy === 'never' && r.sandbox?.type !== 'readOnly';
// What a chat is set to, asked from a copy that is let go at once: no question is asked, so this costs nothing.
async function own({ id }) {
  const r = await server.call('thread/fork', { threadId: id, ephemeral: true, excludeTurns: true });
  server.call('thread/unsubscribe', { threadId: r.thread.id }).catch(() => {}); // nobody waits for this
  return { model: r.model, effort: r.reasoningEffort || '', unasked: unasked(r) };
}

// `plan`: signed in with ChatGPT, which the plan voice needs. An API key is a sign-in too.
async function account() {
  const { account: a } = await server.call('account/read', { refreshToken: false });
  return { signedIn: !!a, plan: a?.type === 'chatgpt' };
}

let known;
async function models() {
  known ??= server.call('model/list', { limit: 50 }).catch((e) => { known = null; throw e; });
  return (await known).data.filter((m) => !m.hidden).map((m) => ({ id: m.model, name: m.displayName, efforts: m.supportedReasoningEfforts.map((e) => e.reasoningEffort) }));
}

// Share of the ChatGPT plan that is left, per time window. Voice is paid from the same budget.
async function limits() {
  const { primary, secondary } = (await server.call('account/rateLimits/read', {})).rateLimits;
  return [primary, secondary].filter(Boolean).map((w) => ({ who: 'Codex', win: { 300: '5h', 10080: 'week' }[w.windowDurationMins] || `${Math.round(w.windowDurationMins / 60)}h`, left: 100 - w.usedPercent }));
}

// Is the plan used up (`out`)? `left`: percent left in its fullest window, `back`: when that starts again, `paid`: from then on it takes credits they bought.
async function room() {
  const r = await server.call('account/rateLimits/read', {}), { primary, secondary, credits: c, rateLimitReachedType: hit } = r.rateLimits;
  const all = [primary, secondary].filter(Boolean).sort((a, b) => b.usedPercent - a.usedPercent), full = all.filter((w) => w.usedPercent >= 100);
  const out = !c?.unlimited && (r.ordinaryUsageAllowed == null ? !!hit || full.length > 0 : !r.ordinaryUsageAllowed); // null: an older Codex, or it does not know
  return { out, left: c?.unlimited || !all.length ? 100 : 100 - all[0].usedPercent, back: Math.max(0, ...(out ? full : all.slice(0, 1)).map((w) => w.resetsAt || 0)) * 1000, paid: !!c?.hasCredits && !c.unlimited };
}

// Tools from outside (MCP servers, plugins, connectors) could change things, and "read only" does not hold them back. So the talk gets none.
async function noTools(cwd, web) {
  const { config } = await server.call('config/read', { cwd });
  return { mcp_servers: Object.fromEntries(Object.keys(config.mcp_servers || {}).map((n) => [n, { enabled: false }])), features: { apps: false, plugins: false }, ...(web === 'off' && { web_search: 'disabled' }) };
}

// The one that lies outside of the project, if there is one: that is what the user has to know. '': we do not know, so they are asked.
const pathOf = (paths, cwd) => paths.find((p) => risky({ kind: 'edit', detail: p }, cwd)) || paths[0] || '';

// What the small line on the screen says about a step: what it searches for, the page or the file. A search says so only when it is over.
const seen = (i, over) => ({ ...i, over, what: i.query || i.action?.url || i.action?.queries?.[0] || i.commandActions?.map((c) => c.name || c.query).find(Boolean) || '' });

class CodexSession {
  // `effort`: for the talk, '' = what the chat uses.
  constructor(info, { model, effort = 'low', web } = {}) {
    this.id = info.id; this.info = info; this.talkModel = model; this.talkEffort = effort; this.web = web; this.model = this.effort = '';
    this.count = (p) => { if (p.threadId === this.id && this.turn) { const u = p.tokenUsage.last; this.onUsage?.(u.inputTokens - u.cachedInputTokens + u.outputTokens); } };
    server.on('thread/tokenUsage/updated', this.count);
  }

  // The program behind it ended and another one runs now: the copy we talked to went with it. -> true when there is a new one.
  async again() {
    if (!this.id || (server.proc && this.home === server.proc)) return false;
    if (this.original) { this.id = this.original; await this.open(); return true; }
    await server.start(); const { proc } = server;
    if (!(await this.#resume(this.id, await noTools(this.info.cwd, this.web)))) throw new Error('in-use');
    this.home = proc; server.off('thread/tokenUsage/updated', this.count).on('thread/tokenUsage/updated', this.count);
    return true;
  }

  async open() {
    await server.start(); const { proc } = server; // `home` is set when all of it worked, else again() would take the user's own chat for the copy
    const config = await noTools(this.info.cwd, this.web);
    if (!this.id) {
      // shortcut: without a Codex app the work runs in this same thread, so without those tools too. Open it again for the work if someone misses them.
      const r = await server.call('thread/start', { cwd: this.info.cwd, config });
      this.id = r.thread.id; this.home = proc; this.#keep(r);
      return void await server.call('thread/name/set', { threadId: this.id, name: this.info.title }).catch(() => {}); // else its first words, our rules, become the name
    }
    // Talk to a temporary copy, which remembers the same things. The user's own chat is not touched before they approve:
    // the Codex app may hold it, and giving it back its permissions can take some away, because in a folder Codex
    // does not trust it reports less than the chat has.
    this.original = this.id;
    const r = await server.call('thread/fork', { threadId: this.original, ephemeral: true, excludeTurns: true, sandbox: 'read-only', approvalPolicy: 'never',
      config: { ...config, model_context_window: 872000 } }); // the most it takes, so that no summary of 1 to 2 minutes comes in the middle of the talk. The chat itself keeps its own limit, far below, so the copy always has room
    this.id = r.thread.id; this.home = proc; this.model = r.model; this.effort = r.reasoningEffort || '';
    own({ id: this.original }).then((o) => { this.unasked = o.unasked; }).catch(() => {}); // our copy has limits of its own, so it cannot tell. Nobody waits for this
  }

  async #resume(threadId, config) {
    let r;
    try { r = await server.call('thread/resume', { threadId, excludeTurns: true, ...(config && { config }) }); } catch (e) { if (/active writer/.test(e.message)) return false; throw e; }
    this.#keep(r);
    return true;
  }
  #keep(r) {
    this.model = r.model; this.effort = r.reasoningEffort || '';
    this.was = { model: r.model, effort: r.reasoningEffort, sandboxPolicy: r.sandbox, approvalPolicy: r.approvalPolicy };
    this.cwd = r.cwd; this.unasked = unasked(r);
  }

  // The Codex app works on this in the user's own chat: at once if it has the chat open, else when it opens it.
  // `added` runs when the list is waiting there.
  async handOver({ text, images }, { added, cancelled } = {}) {
    const threadId = this.original || this.id;
    if (!this.original) {
      // A list sent while the server is still letting go of the chat is never answered: wait until it says it has.
      let on;
      const closed = new Promise((r) => server.on('thread/closed', (on = (p) => p.threadId === threadId && r())));
      await this.close(); this.was = this.home = null; // when they talk on after all, again() opens it anew
      await Promise.race([closed, new Promise((r) => setTimeout(r, 5000))]);
      server.off('thread/closed', on);
    }
    const pics = images.map((p) => ({ type: 'image', url: url(p) }));
    if (cancelled?.()) return { text: '', interrupted: true };
    // The same list keeps its number, so that a second try after a broken connection can be told from a second list.
    if (this.sent?.text !== text) this.sent = { text, id: randomUUID() };
    const { id } = this.sent, there = async () => (await server.call('thread/queue/list', { threadId })).data.find((x) => x.clientUserMessageId === id);
    let q = this.sent.unsure && await there();
    if (!q && cancelled?.()) { if (this.sent.unsure) throw new Error('unsure'); return { text: '', interrupted: true }; }
    if (!q) try {
      ({ queuedSubmission: q } = await server.call('thread/queue/add', { threadId, clientUserMessageId: id, input: [...pics, { type: 'text', text, text_elements: [] }] }));
    } catch (e) {
      if (!e.down) throw e;
      this.sent.unsure = true; q = await there().catch(() => null);
      if (!q) throw new Error('unsure'); // the chat may have begun with it already
    }
    added?.();
    // It is in the user's chat now. Whatever goes wrong from here on, sending it again would do the work twice.
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      // Stop: take it out again. Once the chat has begun with it, only the Codex app can stop it.
      if (cancelled?.()) return (await server.call('thread/queue/delete', { threadId, queuedSubmissionId: q.id }).catch(() => null))?.deleted ? { text: '', interrupted: true } : { text: '', handed: 'started' };
      const data = (await server.call('thread/queue/list', { threadId }).catch(() => null))?.data;
      if (data && !data.some((x) => x.id === q.id)) return { text: '', handed: 'started' };
    }
    return { text: '', handed: 'waiting' };
  }

  #turn(params, { onText, onActivity } = {}) {
    const t = (this.turn = { id: null, stop: false, threadId: this.id, works: params.sandboxPolicy.type !== 'readOnly' }); // its own state: the late answer to a question we gave up must not count as the next one's
    return (t.done = new Promise((resolve, reject) => {
      let text = '', last = '', item, early = []; // what came before we knew the name of our turn
      const mine = (f) => (p) => { if (p.threadId !== t.threadId) return; if (early) early.push(() => mine(f)(p)); else if ((p.turn?.id || p.turnId || t.id) === t.id) f(p); };
      const on = {
        'item/agentMessage/delta': mine((p) => { if (p.itemId !== item) { item = p.itemId; text = ''; } text += p.delta; onText?.(text); }),
        'item/started': mine((p) => onActivity?.(p.item.type === 'contextCompaction' ? { type: 'tidy' } : seen(p.item))),
        'item/completed': mine((p) => { if (p.item.type === 'agentMessage') last = p.item.text; if (p.item.type === 'contextCompaction') onActivity?.({ type: 'reasoning' }); if (p.item.type === 'webSearch') onActivity?.(seen(p.item, true)); }),
        'turn/completed': mine((p) => end(p.turn)),
        down: (e) => { off(); reject(e); },
      };
      const off = () => { t.over = true; if (this.turn === t) this.turn = null; for (const k in on) server.off(k, on[k]); };
      const end = (r) => { off(); r.status === 'failed' ? reject(new Error(r.error?.message || 'Codex could not answer.')) : resolve({ text: last || text, interrupted: r.status === 'interrupted' }); };
      t.giveUp = () => { off(); resolve({ text: last || text, interrupted: true }); };
      for (const k in on) server.on(k, on[k]);
      server.call('turn/start', { threadId: t.threadId, ...params }).then((r) => { t.id = r.turn.id; if (!t.over) { const l = early; early = null; for (const f of l) if (!t.over) f(); } if (t.stop) this.#halt(t); }, (e) => { if (!t.over) off(); reject(e); });
    }));
  }

  ask({ text, images }, cb) {
    return this.#turn({
      ...((this.talkModel || this.model) && { model: this.talkModel || this.model }), // always: Codex keeps the one it was given last
      input: [...images.map((path) => ({ type: 'localImage', path })), { type: 'text', text, text_elements: [] }],
      ...((this.talkEffort || this.effort) && { effort: this.talkEffort || this.effort }), sandboxPolicy: { type: 'readOnly', networkAccess: false }, approvalPolicy: 'never',
    }, cb);
  }

  #halt(t) { return server.call('turn/interrupt', { threadId: t.threadId, turnId: t.id }).catch(() => {}); }
  // Before the server has named the turn there is nothing to stop yet: remember it, #turn stops it then.
  async interrupt() {
    const t = this.turn;
    if (!t) return;
    t.stop = true;
    setTimeout(() => { if (t.over) return; t.giveUp(); if (t.works) server.stop(); }, 5000).unref(); // a dead connection must not hold up the user, and "stopped" must be true: work that does not listen ends with its program
    if (t.id) await this.#halt(t);
  }

  async work({ text, images = [], model, effort }, { onApproval, ...cb }) {
    const copy = this.id, own = this.original || (!this.was && this.id); // also after a hand-over that failed
    if (own) {
      if (!(await this.#resume(own))) throw new Error('in-use'); // another program has it open: they approved the work here, so they choose again
      this.id = own; server.off('thread/tokenUsage/updated', this.count).on('thread/tokenUsage/updated', this.count);
    }
    if (cb.cancelled?.()) return { text: '', interrupted: true };
    const files = new Map(), removed = new Map(); // what a change is about: the question itself names no file
    server.onRequest.set(this.id, async (method, p) => {
      if (method === 'item/commandExecution/requestApproval') return { decision: (await onApproval({ kind: 'command', detail: p.command || p.reason || '', at: p.cwd && risky({ kind: 'edit', detail: p.cwd }, this.cwd) ? p.cwd : '' })) ? 'accept' : 'decline' };
      if (method !== 'item/fileChange/requestApproval') return;
      // All that they must know of: what is deleted, and what lies outside the project.
      const all = [p.grantRoot, ...(files.get(p.itemId) || [])].filter(Boolean), gone = removed.get(p.itemId) || [], out = all.filter((x) => risky({ kind: 'edit', detail: x }, this.cwd));
      return { decision: (await onApproval({ kind: 'edit', detail: gone.length ? [...new Set([...gone, ...out])].join('\n') : pathOf(all, this.cwd), unsure: !files.get(p.itemId)?.length, removes: gone.length > 0 })) ? 'accept' : 'decline' };
    });
    try {
      return await this.#turn({
        input: [...images.map((path) => ({ type: 'localImage', path })), { type: 'text', text, text_elements: [] }], model: model || this.was.model, effort: effort || this.was.effort,
        // What the user lets this session do anyway; one that may only read gets its own folder for this list.
        ...(this.was.sandboxPolicy?.type === 'readOnly' || !this.was.sandboxPolicy
          ? { approvalPolicy: 'on-request', sandboxPolicy: { type: 'workspaceWrite', writableRoots: [this.cwd], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false } }
          : { approvalPolicy: this.was.approvalPolicy, sandboxPolicy: this.was.sandboxPolicy }),
      }, { ...cb, onActivity: (a) => { if (a.changes) { files.set(a.id, a.changes.flatMap((c) => [c.path, c.kind?.move_path]).filter(Boolean)); removed.set(a.id, a.changes.filter((c) => c.kind?.type === 'delete').map((c) => c.path)); } cb.onActivity?.(a); } });
    } finally {
      server.onRequest.delete(this.id);
      // Whatever they say after this goes to the copy again, which still may change nothing.
      if (copy !== this.id) { await this.#giveBack(); this.id = copy; this.was = null; }
    }
  }

  // Hand the session back with the settings it had.
  async close() {
    server.off('thread/tokenUsage/updated', this.count);
    if (!server.proc) return;
    if (this.turn) { const t = this.turn; await this.interrupt(); await Promise.race([t.done.catch(() => {}), new Promise((r) => setTimeout(r, 2500))]); }
    await this.#giveBack();
  }
  async #giveBack() {
    const { was } = this, back = () => server.call('thread/settings/update', { threadId: this.id, ...was });
    this.was = null; // once: asked about a chat it has let go of, Codex does not answer for half a minute
    if (was) await back().catch(() => server.call('thread/resume', { threadId: this.id, excludeTurns: true }).then(back)).catch(() => {}); // a program that was started anew does not know the chat yet
    await server.call('thread/unsubscribe', { threadId: this.id }).catch(() => {});
  }
}

module.exports = { server, list, own, models, account, login: ['login'], limits, room, Session: CodexSession };
