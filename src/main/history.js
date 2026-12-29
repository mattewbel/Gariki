const { app } = require('electron');
const fs = require('fs');
const path = require('path');

// What was talked about, on this PC only: a folder for each conversation with record.json and, when the user wants them, its pictures.
const KEEP = 100;
const root = () => path.join(app.getPath('userData'), 'history');
const dir = (id) => { if (!/^\d{13}$/.test(id)) throw new Error('blocked'); return path.join(root(), id); };
const ids = () => { try { return fs.readdirSync(root()).filter((n) => /^\d{13}$/.test(n)).sort().reverse(); } catch { return []; } }; // none yet
const get = (id) => { try { return JSON.parse(fs.readFileSync(path.join(dir(id), 'record.json'), 'utf8')); } catch { return null; } };
const list = () => ids().map(get).filter(Boolean).map(({ id, at, title, agent, cwd, outcome, list: l }) => ({ id, at, title, agent, cwd, outcome, count: l.filter((x) => x.status !== 'cancelled').length }));
const remove = (id) => fs.rmSync(dir(id), { recursive: true, force: true });
const clear = () => fs.rmSync(root(), { recursive: true, force: true });
function shot(id, item) {
  const file = get(id)?.list.find((x) => x.id === item)?.pic;
  return file ? path.join(dir(id), path.basename(file)) : null;
}

// Called when a conversation ends and again when we know what became of its list. Returns the id, for the next call. Never throws: it must not stop the work.
function keep(id, how, { log = [], list: items = [], ...rest }) {
  if (how === 'off' || (!log.length && !items.length)) return id;
  if (!id) for (id = String(Date.now()); fs.existsSync(dir(id)); id = String(+id + 1));
  const fresh = !fs.existsSync(dir(id));
  try {
    const old = get(id) || { id, at: +id };
    fs.mkdirSync(dir(id), { recursive: true });
    const title = (items.find((x) => x.status !== 'cancelled')?.text || log.find((e) => e.who === 'me')?.text || rest.session || '').slice(0, 120);
    const entries = items.map(({ id: n, text, status, shot: file }) => {
      let pic = old.list?.find((x) => x.id === n)?.pic;
      if (how === 'photo' && file && fs.existsSync(file)) { pic = path.basename(file); fs.copyFileSync(file, path.join(dir(id), pic)); }
      return { id: n, text, status, pic };
    });
    const file = path.join(dir(id), 'record.json');
    fs.writeFileSync(`${file}.new`, JSON.stringify({ ...old, ...rest, id, title, list: entries, log: log.map(({ who, text }) => ({ who, text })) }));
    fs.renameSync(`${file}.new`, file); // a full disk must not cost what was saved before
    for (const n of ids().slice(KEEP)) remove(n);
  } catch (e) { console.error('history', e.message); }
  try { // pictures no entry shows any more, and what a failed save left
    const now = get(id);
    if (now) for (const n of fs.readdirSync(dir(id))) { if (n !== 'record.json' && !now.list.some((x) => x.pic === n)) fs.rmSync(path.join(dir(id), n)); } else if (fresh) remove(id);
  } catch (e) { console.error('history', e.message); }
  return get(id) ? id : undefined; // not saved: the next call tries again
}

module.exports = { list, get, shot, remove, clear, keep };
