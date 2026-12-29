const fs = require('fs');
const os = require('os');
const path = require('path');
const { output } = require('./env');

// Orca (stablyai/orca) keeps Claude Code and Codex chats of its own window. Its command line can find such a chat and put a message in it.
const lost = (r) => ['runtime_timeout', 'operation_unknown'].includes(r.error.code) || !!r.error.data?.orchestrationRequestId;
const NAME = /orca_session_id:[\w-]+/;
const call = async (...args) => JSON.parse(await output('orca', ['agent', ...args, '--json']));

// The Orca chat in which this session is open, or null: no Orca, not running, or not one of its chats (its terminals take no messages).
// `chat`: Orca's own id of it, when we have it from the list below.
async function find(id, chat) {
  try {
    if (chat && !list().some((c) => c.orca === chat && c.id === id)) return null; // cleared since, so another conversation is in it now
    const r = chat ? null : await call('show', id); // Orca refuses the id of Claude Code or Codex, and names its own in the refusal
    const own = chat ? `orca_session_id:${chat}` : r.error?.code === 'agent_provider_id' && NAME.exec(r.error.message)?.[0];
    const { result } = own ? await call('show', own) : {};
    return result?.kind === 'chat' && result.places.length ? own : null;
  } catch { return null; }
}

// -> 'started' | 'waiting' (it is busy and does this next). Error 'unsure': no answer, so it may be there and only the user may send it again.
// `open`: remembers for this feedback the one we are not sure about. Sent again it keeps its number, so that Orca can never take it twice.
async function send(chat, text, open = {}) {
  let r;
  if (open.chat === chat && open.text === text) {
    r = await call('send', chat, text, '--retry-request', open.id).catch(() => null);
    if (!r || (!r.ok && (lost(r) || r.error.code === 'runtime_unavailable'))) throw new Error('unsure');
    open.id = open.text = null;
  }
  // Orca has no receipt for that number. They were told that it may be there, and still asked to send it again.
  if (!r?.ok) try { r = await call('send', chat, text); } catch (e) { if (e instanceof SyntaxError || /gave no answer/.test(e.message)) throw new Error('unsure'); throw e; } // else it never started
  // Orca gives a request number when the message may have got through before the connection broke. Asked again with
  // that number it never sends twice, it only says what became of the first one.
  for (let i = 0, id; i < 3 && !r.ok && (id = r.error.data?.orchestrationRequestId); i++) {
    Object.assign(open, { chat, text, id });
    await new Promise((go) => setTimeout(go, 700));
    r = await call('send', chat, text, '--retry-request', id).catch(() => ({ error: { ...r.error, code: 'operation_unknown' } }));
  }
  if (r.ok) { open.id = open.text = null; return r.result.receipt.delivery === 'admitted_queued' ? 'waiting' : 'started'; }
  if (lost(r)) throw new Error('unsure');
  throw new Error(r.error.message);
}

// Orca's own notes about its chats, only read. They are not made for others: what does not look as expected is left out, and then only this list is shorter.
// Claude Code and Codex keep these chats where they keep all of theirs. Those of Antigravity lie in folders of Orca's (`home`).
const AGENT = { claude: 'claude', codex: 'codex', antigravity: 'agy' };
const homeOf = (agent) => path.resolve({ claude: process.env.CLAUDE_CONFIG_DIR, codex: process.env.CODEX_HOME }[agent] || path.join(os.homedir(), `.${agent}`)).toLowerCase(); // where the program itself looks
function chatOf(json, homes) {
  const r = JSON.parse(json), agent = AGENT[r.provider], h = r.providerHandleChain?.at(-1)?.handle, id = h?.sessionId || h?.threadId || h?.nativeId;
  if (!agent || !id || r.location?.executionHostId !== 'local' || r.location.wslDistro) return null; // on another computer
  const home = agent === 'agy' ? homes.find((d) => fs.existsSync(path.join(d, 'conversations', `${id}.db`))) : undefined;
  if (agent === 'agy' ? !home : r.accountHome?.path && path.resolve(r.accountHome.path).toLowerCase() !== homeOf(agent)) return null; // another account
  return { agent, id, orca: r.sessionId, home, title: String(r.conversationName || r.providerConversationTitle?.title || '').slice(0, 120), cwd: r.location.workspaceId?.split('::')[1] || '', updated: Number(r.lastTurn?.at || r.updatedAt) || 0, own: { model: r.options?.model || '', effort: r.options?.effort || '' } };
}
function list(root = process.env.ORCA_USER_DATA_PATH || path.join(process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : process.env.APPDATA || '', 'orca')) {
  try {
    const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync(path.join(root, 'agent-session-domain.db'), { readOnly: true });
    let rows, tabs = []; try { rows = db.prepare('select record_json from agent_session_records').all(); try { tabs = db.prepare('select session_id from agent_session_tabs order by position').all().map((t) => t.session_id); } catch { /* an older Orca */ } } finally { db.close(); }
    const dir = path.join(root, 'agy-sessions'), homes = fs.existsSync(dir) ? fs.readdirSync(dir).map((d) => path.join(dir, d)) : [];
    const chats = rows.map((r) => { try { return chatOf(r.record_json, homes); } catch { return null; } }).filter((c) => c?.title), help = helpers(root, new Set(chats.map((c) => c.orca)));
    return chats.map((c) => (help.has(c.orca) ? { ...c, helper: help.get(c.orca), tab: tabs.indexOf(c.orca) } : c)); // tab: -1 when it is not open in Orca
  } catch { return []; }
}
// Chats that another chat had Orca open for a task, while that other one is still there: helper -> that one. A chat the user opened and only gave a task later does not count.
function helpers(root, there) {
  try {
    const { DatabaseSync } = require('node:sqlite'), db = new DatabaseSync(path.join(root, 'orchestration.db'), { readOnly: true });
    let rows; try { rows = db.prepare('select w.effects, d.creator_orca_session_id as boss from worker_dispatches w join dispatch_contexts d on d.id = w.dispatch_id where d.creator_orca_session_id is not null').all(); } finally { db.close(); }
    return new Map(rows.filter((r) => there.has(r.boss)).flatMap((r) => JSON.parse(r.effects || '[]').filter((e) => e.kind === 'terminal' && e.action === 'created' && e.sessionId && e.sessionId !== r.boss).map((e) => [e.sessionId, r.boss])));
  } catch { return new Map(); }
}
// The sessions of the agents, with those that are chats of Orca marked, and those the agents did not name added. The helpers are no sessions of their own: those that are open in Orca come `with` the chat that had them opened.
function merge(sessions, chats) {
  const of = new Map(chats.map((c) => [`${c.agent}/${c.id}`, c])), key = (s) => `${s.agent}/${s.id}`, have = new Set(sessions.map(key));
  const all = [...sessions.map((s) => { const c = of.get(key(s)); return c ? { ...s, orca: c.orca, title: c.title, own: c.own } : s; }), ...chats.filter((c) => !have.has(key(c)))], help = all.filter((s) => of.get(key(s))?.helper);
  return all.filter((s) => !help.includes(s)).map((s) => { const w = help.filter((h) => of.get(key(h)).helper === s.orca && of.get(key(h)).tab >= 0).sort((a, b) => of.get(key(a)).tab - of.get(key(b)).tab); return w.length ? { ...s, with: w } : s; });
}
module.exports = { find, send, list, merge };
