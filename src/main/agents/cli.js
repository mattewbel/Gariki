const { randomUUID } = require('crypto');
const { run, kill } = require('./env');

// A CLI that reads one JSON message per line and streams JSON lines back. `read(line)` maps a line to
// { delta } | { final } | { error } | { activity } | { tidy } | { control } | { usage } | { reply } | { id }.
class CliSession {
  constructor(info) { this.id = info.id; this.cwd = info.cwd; this.model = this.effort = ''; }

  async _launch(cmd, args, read) {
    await this._kill();
    const p = (this.proc = run(cmd, args, { cwd: this.cwd }));
    let buf = '', err = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (d) => {
      if (this.proc !== p) return; // a late line of a process we already ended
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let m; try { m = JSON.parse(line); } catch { continue; }
        this._event(read(m) || {});
      }
    });
    p.stderr.on('data', (d) => { err = (err + d).slice(-1500); });
    p.stdin.on('error', () => {});
    p.on('error', (e) => { err = e.message; });
    p.on('close', () => { for (const [id, r] of this.replies || []) if (r.p === p) this._reply({ request_id: id, error: `${cmd} stopped.` }); if (this.proc === p) { this.proc = null; this._end({ error: err.trim().split('\n').pop() || `${cmd} stopped.` }); } });
  }

  _event(e) {
    const t = this.turn;
    if (e.control) return void this._control?.(e.control);
    if (e.reply) return void this._reply?.(e.reply);
    if (e.usage) this.onUsage?.(e.usage);
    if (e.id) this.id = e.id;
    if (!t) return;
    if (e.fresh) { t.text = ''; t.onActivity?.({ type: 'reasoning' }); }
    if (e.delta) { t.text += e.delta; t.onText?.(t.text); }
    if (e.activity) t.onActivity?.(e.activity);
    if ('tidy' in e) t.onActivity?.({ type: e.tidy ? 'tidy' : 'reasoning' });
    if ('final' in e || e.error) this._end(e);
  }

  _end({ final, error, interrupted }) {
    const t = this.turn;
    if (!t) return;
    this.turn = null;
    if (t.stopped || interrupted) t.resolve({ text: t.text, interrupted: true });
    else if (error) t.reject(new Error(error));
    else t.resolve({ text: final || t.text, interrupted: false });
  }

  _send(o, cb = {}) {
    return new Promise((resolve, reject) => { this.turn = { text: '', resolve, reject, ...cb }; this.proc.stdin.write(JSON.stringify(o) + '\n'); });
  }

  // A question to the program itself, not to the model.
  _request(request) {
    const id = randomUUID(), p = this.proc;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('No reply in time.')), 20000);
      this.replies ??= new Map();
      this.replies.set(id, { p, done: (r) => { clearTimeout(t); r.subtype === 'success' ? resolve(r.response) : reject(new Error(r.error)); } });
      p.stdin.write(JSON.stringify({ type: 'control_request', request_id: id, request }) + '\n');
    });
  }
  _reply(r) { this.replies?.get(r.request_id)?.done(r); this.replies?.delete(r.request_id); }

  _kill() { const p = this.proc; this.proc = null; this._end({ interrupted: true }); return kill(p); }
  async close() { await this._kill(); }
}
// So many tokens a talk with many pictures may need. With less left the user is asked to have the session summed up first.
const ROOM = 60000;
const safeId = (id) => { if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Unexpected session id.'); return id; };
module.exports = { ROOM, CliSession, safeId, randomUUID };
