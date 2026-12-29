const fs = require('fs');
const { find, output, terminal, again: lookAgain } = require('./env');
const agents = { codex: require('./codex'), claude: require('./claude'), agy: require('./agy') };
const orca = require('./orca');
const usable = (s) => s.cwd && fs.existsSync(s.cwd); // without its folder a session cannot be opened
const soon = (p, ms = 12000) => Promise.race([p, new Promise((_r, no) => setTimeout(no, ms, new Error('No answer.')))]); // one that hangs must not hold up the others
// A tool that is missing or signed out must not hide the sessions of the others. `failed`: installed, but it gave no list.
// `skip`: agents the user does not want to see. `limit`: how many of each.
async function listSessions(limit, skip = []) {
  const names = Object.keys(agents).filter((a) => !skip.includes(a)), app = names.includes('agy') && installed().includes('agy') ? agents.agy.inApp() : [], r = await Promise.allSettled(names.map((a) => soon(agents[a].list(limit))));
  return {
    more: r.some((x) => x.value?.length === limit), // there may be older ones
    list: orca.merge([...r.flatMap((x) => (x.status === 'fulfilled' ? x.value : [])), ...app], orca.list().filter((c) => names.includes(c.agent))).filter(usable).sort((a, b) => b.updated - a.updated),
    failed: names.filter((_, i) => r[i].status === 'rejected' && !/is not installed/.test(r[i].reason.message)),
  };
}
// For the setup screen: { state: 'ok' | 'missing' | 'login' | 'error', signedIn (undefined: not known), plan, sessions }.
async function check(agent) {
  if (agent === 'orca') {
    const n = orca.list().filter((c) => !c.helper && usable(c)).length; // its chats can be opened even where its command line is not found
    try { if (!n) find('orca'); } catch { return { state: 'missing' }; }
    return { state: 'ok', sessions: n };
  }
  const a = agents[agent];
  try { find(agent); } catch { return { state: 'missing' }; }
  try {
    const { signedIn, plan } = await a.account();
    return signedIn === false ? { state: 'login' } : { state: 'ok', signedIn, plan, sessions: [...await a.list(), ...(a.inApp?.() || [])].filter(usable).length };
  } catch (e) { return { state: e.code === -32000 ? 'login' : 'error' }; } // agy says only here that nobody is signed in
}
// Would this agent bill an API key instead of a plan? 'billed', 'maybe-billed' (it gave no answer, so the user decides) or ''. agy has no such thing to ask.
const billed = async (agent) => {
  if (agent === 'agy') return '';
  find(agent); // not installed: say that instead
  try { const { signedIn, plan } = await soon(agents[agent].account()); return signedIn === undefined ? 'maybe-billed' : signedIn && plan === false ? 'billed' : ''; } catch { return 'maybe-billed'; }
};
// The AIs a new session can be started with.
const installed = () => Object.keys(agents).filter((a) => { try { return find(a); } catch { return false; } });
const version = async (agent) => `${agent}: ${(await output(agent, ['--version'])).trim().split('\n')[0].slice(0, 60)}`;
const login = (agent) => terminal(agent, agents[agent].login);
// Orca chooses the model of its chats, maybe since the last answer; then the conversation itself does not know it yet. (agy looks at that by itself.)
const inOrca = (info) => (info.orca && info.agent !== 'agy' && info.own?.model ? info.own : null);
const openSession = (info, opts) => { const o = inOrca(info) || {}; return new agents[info.agent].Session(info, { ...opts, model: opts.model || o.model, effort: opts.effort || (opts.model ? '' : o.effort || '') }); };
const models = (agent) => agents[agent].models();
// { model, effort } that a session used last, as far as it can be found out without changing it.
const ownModel = async (info) => inOrca(info) || (info.id ? soon(agents[info.agent].own(info)) : {});
// null: not known (no Codex, signed in with an API key, no answer). Then nobody is warned about anything.
const codexRoom = () => soon(agents.codex.room(), 5000).catch(() => null);
module.exports = { lookAgain, listSessions, check, billed, installed, version, login, openSession, ownModel, models, orca, codexLimits: agents.codex.limits, codexRoom, codex: agents.codex.server };
