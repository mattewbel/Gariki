const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Agents run on the user's subscriptions. An API key left in the environment would silently bill it instead.
const BILLING = /^(ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|OPENAI_API_KEY|CODEX_API_KEY|GEMINI_API_KEY|GOOGLE_API_KEY)$/i;
const NESTED = /^(CLAUDECODE|CLAUDE_CODE_.*|CLAUDE_AGENT_.*|ELECTRON_RUN_AS_NODE)$/i;
const MAC = process.platform === 'darwin';
const cleanEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => !BILLING.test(k) && !NESTED.test(k)));

const inside = (dir) => { try { return fs.readdirSync(dir).map((n) => path.join(dir, n)); } catch { return []; } };
// Where the installers put these programs. PATH misses them when they were installed after this app started, and the
// Codex and Claude desktop apps bring the same program along without telling PATH.
// An app that was opened from the Dock gets a bare PATH on a Mac. So the user's own shell is asked once, and npm's programs need its "node" too.
let shellPath;
function pathDirs() {
  if (!MAC) return (process.env.PATH || '').split(path.delimiter);
  if (!shellPath) {
    // printenv, because fish and others keep PATH in a way of their own. A shell that does not take these options gives nothing, and then macOS's own one is asked.
    // The other three say where Codex, Claude Code and Orca keep their things, for those who moved them.
    const more = ['CODEX_HOME', 'CLAUDE_CONFIG_DIR', 'ORCA_USER_DATA_PATH'], ask = (shell) => {
      const out = spawnSync(shell, ['-ilc', ['PATH', ...more].map((n) => `echo @@; /usr/bin/printenv ${n}; `).join('') + 'echo @@'], { encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'ignore'], env: cleanEnv() }).stdout || '', [, dirs = '', ...rest] = out.split('@@').map((s) => s.trim());
      more.forEach((n, i) => { if (path.isAbsolute(rest[i] || '')) process.env[n] ??= rest[i]; });
      return dirs.startsWith('/') && dirs;
    };
    shellPath = [...new Set([...([...new Set([process.env.SHELL || '/bin/zsh', '/bin/zsh'])].reduce((found, shell) => found || ask(shell), '') || '').split(':'), ...(process.env.PATH || '').split(':'), path.join(os.homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin'].filter((d) => path.isAbsolute(d)))];
    process.env.PATH = shellPath.join(':'); // for everything we start
  }
  return shellPath;
}
// The Mac versions of the apps bring the same programs along, inside of themselves.
function macPlaces(name, apps = ['/Applications', path.join(os.homedir(), 'Applications')]) {
  if (name === 'codex') return apps.map((d) => path.join(d, 'Codex.app', 'Contents', 'Resources'));
  if (name === 'orca') return apps.map((d) => path.join(d, 'Orca.app', 'Contents', 'Resources', 'bin'));
  if (name !== 'claude') return [];
  const time = (d) => { try { return fs.statSync(d).mtimeMs; } catch { return 0; } };
  return inside(path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude-code')).sort((a, b) => time(b) - time(a)).flatMap((d) => [d, path.join(d, 'claude.app', 'Contents', 'MacOS')]);
}
function places(name, { LOCALAPPDATA: local = '', APPDATA: roaming = '' } = process.env) {
  if (MAC) return macPlaces(name);
  const newest = (dirs) => dirs.map((d) => { try { return [d, fs.statSync(path.join(d, `${name}.exe`)).mtimeMs]; } catch { return [d]; } }).filter(([, t]) => t).sort((a, b) => b[1] - a[1]).map(([d]) => d);
  if (name === 'codex') return [path.join(roaming, 'npm'), ...newest(inside(path.join(local, 'OpenAI', 'Codex', 'bin')))];
  if (name === 'agy') return [path.join(local, 'agy', 'bin')];
  if (name === 'orca') {
    const usual = path.join(local, 'Programs', 'orca');
    return [fs.existsSync(usual) ? usual : installedAt('2b325ec9-0ed1-575f-ad70-e08307aee879')].map((d) => path.join(d, 'resources', 'bin'));
  }
  // The Store version of the Claude app keeps its files in a folder of its own.
  const store = inside(path.join(local, 'Packages')).filter((d) => path.basename(d).startsWith('Claude_')).map((d) => path.join(d, 'LocalCache', 'Roaming'));
  return [path.join(os.homedir(), '.local', 'bin'), path.join(roaming, 'npm'), ...newest([roaming, ...store].flatMap((d) => inside(path.join(d, 'Claude', 'claude-code'))).flatMap(inside))];
}

// The folder that somebody chose in an installer of this kind, from its own note in the registry. '': there is none.
let regGet;
function installedAt(id) {
  regGet ??= require('koffi').load('advapi32.dll').func('long __stdcall RegGetValueW(intptr_t, str16, str16, uint32_t, void *, void *, _Inout_ uint32_t *)');
  for (const hive of [-2147483647, -2147483646]) { // HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE
    const text = Buffer.alloc(2048), size = [text.length];
    if (regGet(hive, `Software\\${id}`, 'InstallLocation', 2 /* text only */, null, text, size) === 0) { const dir = text.toString('utf16le', 0, size[0]).replace(/\0+$/, ''); if (dir) return dir; }
  }
  return '';
}

// Windows looks in the current folder first, so a "claude.cmd" inside a project would run instead of the real one.
// Take the program from PATH or its install folder only, by its full path.
const runs = (f) => { if (!MAC) return fs.existsSync(f); try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } };
function find(name, dirs) {
  const look = (list) => { for (const d of list) if (path.isAbsolute(d)) for (const ext of MAC ? [''] : ['.exe', '.cmd']) { const f = path.join(d, name + ext); if (runs(f)) return f; } };
  const file = look(dirs || pathDirs()) || (!dirs && look(places(name)));
  if (!file) throw new Error(`"${name}" is not installed.`);
  return file;
}

const quote = (a) => { if (/["%\r\n]/.test(a)) throw new Error('Unexpected character in an argument.'); return `"${a}"`; };
function run(name, args, opts = {}) {
  const file = find(name), o = { windowsHide: true, env: cleanEnv(), ...opts, cwd: opts.cwd || os.homedir() };
  if (MAC) return spawn(file, args, { ...o, detached: true }); // a group of its own, so that kill() reaches all of it
  if (file.endsWith('.exe')) return spawn(file, args, o);
  return spawn(process.env.ComSpec, ['/d', '/s', '/c', `"${[file, ...args].map(quote).join(' ')}"`], { ...o, windowsVerbatimArguments: true });
}

async function output(name, args) {
  const p = run(name, args, { stdio: ['ignore', 'pipe', 'ignore'] });
  let out = '', end;
  p.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
  // Signed out can be an error code too, but then the program still says something.
  await new Promise((resolve, reject) => {
    end = setTimeout(() => { kill(p); p.stdout.destroy(); reject(new Error(`${name} gave no answer.`)); }, 20000); // with all it started. Something that lives on may keep "close" from ever coming
    p.on('close', (code, signal) => (signal || (code && !out.trim()) ? reject(new Error(`${name} gave no answer.`)) : resolve())).on('error', reject);
  }).finally(() => clearTimeout(end));
  return out;
}
// Signing in needs the user, so the program gets a visible window of its own.
function terminal(name, args) {
  const file = find(name);
  if (MAC) {
    const sh = (s) => `'${s.replaceAll("'", `'\\''`)}'`, script = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gariki-')), `${name}.command`);
    fs.writeFileSync(script, `#!/bin/sh\nexport PATH=${sh(process.env.PATH)}\nrm -f "$0"\nexec ${[file, ...args].map(sh).join(' ')}\n`, { mode: 0o700 });
    return void spawn('/usr/bin/open', ['-a', 'Terminal', script], { stdio: 'ignore', env: cleanEnv() });
  }
  // started from its own folder: `start` cannot run a .cmd whose path has a space
  spawn(process.env.ComSpec, ['/d', '/s', '/c', `"start "" .\\${path.basename(file)} ${args.join(' ')}"`], { cwd: path.dirname(file), windowsHide: true, windowsVerbatimArguments: true, env: cleanEnv(), stdio: 'ignore' });
}

// Ends the process and everything it started. Resolves when it is gone.
function kill(p) {
  if (!p?.pid || p.exitCode !== null || p.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    p.once('exit', resolve); setTimeout(resolve, 5000);
    if (MAC) {
      const end = (s) => { try { process.kill(-p.pid, s); } catch { p.kill(s); } };
      end('SIGTERM'); const late = setTimeout(end, 1500, 'SIGKILL'); p.once('exit', () => { clearTimeout(late); try { process.kill(-p.pid, 'SIGKILL'); } catch { /* nobody is left */ } });
      return;
    }
    spawn(path.join(process.env.SystemRoot, 'System32', 'taskkill.exe'), ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }).on('error', () => p.kill()).on('exit', (code) => { if (code) p.kill(); });
  });
}
if (MAC) pathDirs(); // now, because the others look for those folders when they are loaded
module.exports = { again: () => { shellPath = null; }, cleanEnv, places, find, run, output, terminal, kill };
