// A terminal session of the host: one process (claude.exe) in a hidden ConPTY (node-pty), mirrored into a headless xterm (the screen
// any client can get back as a snapshot) and a bounded output log (incremental output by cursor). The SessionManager owns them all,
// follows the Claude Code registry for each session's claude state, and remembers the sessions across host restarts (as dead ones).
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { SESSION_ID } from './claude.mjs';
import { OutputLog } from './outlog.mjs';
import { LivenessChecker, readRegistryDir, registryDir } from './registry.mjs';
import { readSubagents, sessionDirOf, projectsRoot } from './transcripts.mjs';

const require = createRequire(import.meta.url);
// CommonJS packages: required, not imported (@xterm/headless and the serialize addon ship UMD bundles).
const pty = require('node-pty');
const { Terminal } = require('@xterm/headless');
const { SerializeAddon } = require('@xterm/addon-serialize');

export const LIMITS = { minCols: 20, maxCols: 500, minRows: 5, maxRows: 200 };
const DEAD_KEPT = 30;
const TYPING_MS = 1000;  // output this soon after input is the echo of a key: waitOutput answers without its settle
/**
 * Private modes (DECSET / DECRST) the serialize addon does not restore but Claude Code sets: cursor visibility (25), the mouse report
 * encodings (1006 SGR, 1015, 1016: without them a reattached xterm reports the mouse in the X10 form Claude does not read), alternate
 * scroll (1007) and theme-change notices (2031). A snapshot ends with their current state.
 */
const EXTRA_MODES = new Set([25, 1006, 1007, 1015, 1016, 2031]);

/**
 * The questions Claude Code asks on the screen before it registers (so the registry knows nothing yet: state `starting`): the
 * development-channels warning (every start with the channel flag) and the «trust this folder» dialog (a new folder). Both wait for
 * Enter, which the host never sends itself: the console shows them as «waiting for you». Matched on the visible screen text; a
 * reworded prompt just stays `starting`.
 */
export const START_PROMPTS = [
  ['trust', /trust (the files in )?this folder|do you trust/i],
  ['channels', /development channels/i],
];

/** Which start prompt a screen shows (its visible lines), or null. */
export function startPromptOf(lines) {
  const text = lines.join('\n');
  for (const [name, re] of START_PROMPTS) if (re.test(text)) return name;
  return null;
}

export class HttpError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function checkSize(cols, rows) {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < LIMITS.minCols || cols > LIMITS.maxCols || rows < LIMITS.minRows || rows > LIMITS.maxRows) {
    throw new HttpError(400, `cols ${LIMITS.minCols}..${LIMITS.maxCols}, rows ${LIMITS.minRows}..${LIMITS.maxRows} (whole numbers)`);
  }
}

/** Named keys for API clients that do not speak escape sequences (the arrows follow the terminal's cursor-key mode). */
export function keySequence(name, appCursor = false) {
  const csi = appCursor ? '\x1bO' : '\x1b[';
  const table = {
    enter: '\r', esc: '\x1b', escape: '\x1b', tab: '\t', 'shift-tab': '\x1b[Z', backspace: '\x7f', space: ' ',
    up: `${csi}A`, down: `${csi}B`, right: `${csi}C`, left: `${csi}D`, home: '\x1b[H', end: '\x1b[F',
    pageup: '\x1b[5~', pagedown: '\x1b[6~', delete: '\x1b[3~',
    'ctrl-c': '\x03', 'ctrl-d': '\x04', 'ctrl-l': '\x0c', 'ctrl-r': '\x12', 'ctrl-o': '\x0f', 'ctrl-t': '\x14', 'ctrl-z': '\x1a',
  };
  const key = String(name).toLowerCase();
  if (key in table) return table[key];
  if ([...String(name)].length === 1) return String(name); // a digit for a menu, a letter
  throw new HttpError(400, `unknown key ${JSON.stringify(name)}`);
}

export class Session extends EventEmitter {
  /**
   * @param {object} o id, folder, title, mode, resume, file, args, env, cols, rows, scrollback, logLimit; `lost` makes a dead
   *   placeholder of a session that died with an earlier host (nothing is spawned).
   */
  constructor(o) {
    super();
    this.setMaxListeners(0);
    this.typedAt = 0;  // when input was last written (waitOutput)
    this.id = o.id;
    this.folder = o.folder;
    this.title = o.title || path.basename(o.folder) || o.folder;
    this.mode = o.mode || 'new';
    this.resume = o.resume || null;
    this.channel = o.channel !== false; // started with the channel flag (restart keeps it)
    this.created = o.created || Date.now();
    this.cols = o.cols || 120;
    this.rows = o.rows || 32;
    this.pid = o.pid || null;
    this.alive = false;
    this.lost = !!o.lost;
    this.exitCode = null;
    this.exitedAt = o.exitedAt || null;
    this.termTitle = '';
    this.startPrompt = null; // 'channels' | 'trust': a start question waits for Enter (see START_PROMPTS); set by the manager's tick
    this.claude = o.claude || null; // {sessionId, status, waitingFor, name, updatedAt} from the registry
    this.claudeIds = o.claudeIds || (this.claude ? [this.claude.sessionId] : []); // every sessionId this pid had (/clear starts a new one)
    this.log = new OutputLog(o.logLimit);
    this.term = new Terminal({ cols: this.cols, rows: this.rows, scrollback: o.scrollback ?? 5000, allowProposedApi: true });
    this.serializer = new SerializeAddon();
    this.term.loadAddon(this.serializer);
    this.term.onTitleChange((t) => {
      this.termTitle = t;
      this.emit('meta');
    });
    this.modes = new Map(); // EXTRA_MODES: mode -> on (the parser handlers return false, so xterm still handles the sequence)
    const note = (on) => (params) => {
      for (const p of params) {
        const mode = Array.isArray(p) ? p[0] : p;
        if (EXTRA_MODES.has(mode)) this.modes.set(mode, on);
      }
      return false;
    };
    this.term.parser.registerCsiHandler({ prefix: '?', final: 'h' }, note(true));
    this.term.parser.registerCsiHandler({ prefix: '?', final: 'l' }, note(false));
    this.spec = { file: o.file, args: o.args || [], env: o.env };
    this.pty = null;
  }

  /** Spawns the process. Throws (HttpError 500) when node-pty cannot start it. */
  start() {
    try {
      this.pty = pty.spawn(this.spec.file, this.spec.args, {
        name: 'xterm-256color', cols: this.cols, rows: this.rows, cwd: this.folder, env: this.spec.env,
      });
    } catch (e) {
      throw new HttpError(500, `cannot start ${path.basename(this.spec.file)}: ${e.message}`);
    }
    this.pid = this.pty.pid || null;
    this.alive = true;
    // node-pty leaves the input pipe and its conout worker thread without an error listener. A keystroke written as the process
    // ends, or the worker still piping the last output when release() has closed the out socket, fail with "This socket has been
    // ended by the other party": without these listeners that is an uncaught exception (the worker just ends then; node-pty would
    // terminate it a second later anyway)
    this.pty._agent?._inSocket?.on?.('error', () => {});
    this.pty._agent?._conoutSocketWorker?._worker?.on?.('error', () => {});
    this.pty.onData((data) => this.output(data));
    this.pty.onExit(({ exitCode }) => {
      this.alive = false;
      this.exitCode = exitCode;
      this.exitedAt = Date.now();
      this.release();
      // claude leaves its alternate screen on exit and the main one is usually empty: say what happened instead of a blank screen
      this.output(`\r\n\x1b[0;2m(${path.basename(this.spec.file)} завершился, код ${exitCode})\x1b[0m\r\n`);
      this.emit('exit', exitCode);
    });
    return this;
  }

  /**
   * node-pty 1.1.0 (ConPTY without conpty.dll; 1.2.0-beta is the same) has two flaws this works around. Its kill() forks a helper that
   * lists the console's processes, but closes the pseudo console before the helper runs, so the list fails ("AttachConsole failed")
   * and 5 s later it kills the bare pid, which may by then belong to another process. And after a process ended by itself, it forgets
   * the pseudo console without closing it (native SetupExitCallback drops the handle): its conhost.exe, the output worker and the input
   * pipe stay for the life of the host. So the helper's list is skipped (closing the pseudo console sends CTRL_CLOSE_EVENT to every
   * process attached to it, as closing a terminal tab does), and on exit the worker and the pipes are released, which ends the conhost.
   * Private fields, guarded; node-pty is pinned to 1.1.0 (package.json); test/session.test.mjs checks no conhost.exe is left.
   */
  skipProcessList() {
    const agent = this.pty?._agent;
    if (!agent || typeof agent._getConsoleProcessList !== 'function') return null; // another node-pty: leave it alone
    agent._getConsoleProcessList = () => Promise.resolve([]);
    return agent;
  }

  release() {
    const agent = this.skipProcessList();
    if (!agent) return;
    if (!this.killed) {
      try {
        this.pty.kill(); // disposes the output worker (the native close is a no-op by now)
      } catch {
        // already released
      }
    }
    agent._inSocket?.destroy?.();
    agent._outSocket?.destroy?.();
  }

  output(data) {
    const cursor = this.log.append(data);
    this.term.write(data);
    this.emit('data', data, cursor);
  }

  /** The visible screen as text lines (what a person sees in the terminal now). */
  screenLines() {
    const b = this.term.buffer.active;
    const lines = [];
    for (let i = 0; i < this.term.rows; i++) lines.push(b.getLine(b.viewportY + i)?.translateToString(true) ?? '');
    return lines;
  }

  /** dead | starting (no registry entry yet) | busy | waiting | idle (the registry's word for this claude): the pty first. */
  get state() {
    if (!this.alive) return 'dead';
    if (!this.claude) return 'starting';
    return this.claude.status || 'starting';
  }

  write(data) {
    if (!this.alive) throw new HttpError(409, 'the session has ended');
    this.typedAt = Date.now();
    this.pty.write(data);
  }

  keys(names) {
    this.write(names.map((k) => keySequence(k, this.term.modes.applicationCursorKeysMode)).join(''));
  }

  /** Resizes the pty and the headless screen; true when the size changed. */
  resize(cols, rows) {
    checkSize(cols, rows);
    if (cols === this.cols && rows === this.rows) return false;
    this.cols = cols;
    this.rows = rows;
    if (this.alive) {
      try {
        this.pty.resize(cols, rows);
      } catch {
        // exited between the check and the call
      }
    }
    this.term.resize(cols, rows);
    this.emit('resize', cols, rows);
    return true;
  }

  /**
   * Closes the pseudo console: every process attached to it gets CTRL_CLOSE_EVENT (claude restores the terminal and exits). One that
   * is still running 3 s later is terminated by its pid, which is safe then: node-pty holds its process handle until it exits.
   */
  kill() {
    if (!this.alive || !this.pty) return false;
    this.killed = true;
    this.skipProcessList();
    try {
      this.pty.kill();
    } catch {
      // already gone
    }
    const { pid, pty: p } = this;
    setTimeout(() => {
      if (this.alive && p._agent?.exitCode === undefined) {
        try {
          process.kill(pid);
        } catch {
          // gone meanwhile
        }
      }
    }, 3000).unref?.();
    return true;
  }

  /**
   * The screen as escape sequences that rebuild it in a fresh xterm (serialize addon), and the output cursor it stands for: a client
   * writes `data` into a reset terminal and continues reading output from `cursor`. Taken in the callback of an empty write, so every
   * chunk up to `cursor` has been parsed and none after it.
   */
  snapshot(scrollback = 1000) {
    const cursor = this.log.end;
    return new Promise((resolve) => {
      this.term.write('', () => {
        const modes = [...this.modes].map(([mode, on]) => `\x1b[?${mode}${on ? 'h' : 'l'}`).join('');
        resolve({ cursor, cols: this.term.cols, rows: this.term.rows, data: this.serializer.serialize({ scrollback }) + modes });
      });
    });
  }

  /**
   * Waits until there is output after `cursor`, the session ends, `ms` pass or `signal` aborts. A short settle after the first chunk
   * lets a burst arrive as one answer (fewer polls through panel.fetch); within TYPING_MS of input the answer goes at once instead
   * (the echo of a key: a 20 ms timer is ~31 ms on Windows, half of the host's whole key-to-screen time).
   */
  waitOutput(cursor, ms, signal, settleMs = 20) {
    if (this.log.end > cursor || !this.alive || ms <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      let timer = null;
      const done = () => {
        clearTimeout(timer);
        this.off('data', onData);
        this.off('exit', done);
        signal?.removeEventListener('abort', done);
        resolve();
      };
      const onData = () => {
        clearTimeout(timer);
        this.off('data', onData);
        if (Date.now() - this.typedAt < TYPING_MS) setImmediate(done);  // the chunks of this same read still join it
        else timer = setTimeout(done, settleMs);
      };
      timer = setTimeout(done, ms);
      this.on('data', onData);
      this.on('exit', done);
      signal?.addEventListener('abort', done);
    });
  }

  info() {
    return {
      id: this.id,
      folder: this.folder,
      title: this.title,
      termTitle: this.termTitle,
      mode: this.mode,
      resume: this.resume,
      pid: this.pid,
      state: this.state,
      waitingFor: this.alive ? this.claude?.waitingFor ?? null : null,
      startPrompt: this.alive && !this.claude ? this.startPrompt : null,
      claudeSessionId: this.claude?.sessionId ?? null,
      claudeName: this.claude?.name ?? null,
      created: this.created,
      exitCode: this.exitCode,
      exitedAt: this.exitedAt,
      lost: this.lost,
      cols: this.cols,
      rows: this.rows,
      cursor: this.log.end,
    };
  }

  dispose() {
    this.kill();
    this.removeAllListeners();
    this.term.dispose();
  }
}

/**
 * All sessions of the host. `command()` gives [file, ...args] of what a session runs (claude.exe, or a test's stand-in); `env()` its
 * environment. Emits 'change' (rev) whenever the list or a session's state changes.
 */
export class SessionManager extends EventEmitter {
  constructor(o) {
    super();
    this.setMaxListeners(0);
    this.command = o.command;
    this.env = o.env;
    this.claudeArgs = o.claudeArgs;
    this.claudeHome = o.claudeHome;
    this.stateFile = o.stateFile || null;
    this.logLimit = o.logLimit ?? 2_000_000;
    this.scrollback = o.scrollback ?? 5000;
    this.liveness = o.liveness ?? new LivenessChecker();
    this.sessions = new Map();
    this.rev = 1;
    this.dirty = false;
    this.registry = []; // the last tick's live registry entries (all claude processes of the machine)
    this.ticking = false;
    this.timer = null;
  }

  bump() {
    this.rev++;
    this.dirty = false;
    this.emit('change', this.rev);
  }

  /** Waits until the list's rev differs from `rev` (or `ms` pass / `signal` aborts). */
  waitChange(rev, ms, signal) {
    if (rev !== this.rev || ms <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.off('change', done);
        signal?.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.on('change', done);
      signal?.addEventListener('abort', done);
    });
  }

  list() {
    return [...this.sessions.values()].map((s) => s.info());
  }

  get(id) {
    const s = this.sessions.get(String(id));
    if (!s) throw new HttpError(404, 'no such session');
    return s;
  }

  create({ folder, mode = 'new', resume = null, prompt = '', channel = true, cols = 120, rows = 32, title = '' } = {}) {
    if (typeof folder !== 'string' || !folder.trim() || folder.length > 500) throw new HttpError(400, 'folder: an absolute path');
    const dir = path.resolve(folder.trim().replace(/^"|"$/g, ''));
    if (!path.isAbsolute(folder.trim().replace(/^"|"$/g, '')) || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
      throw new HttpError(400, `not an existing folder: ${folder}`);
    }
    if (typeof prompt !== 'string' || prompt.length > 8000) throw new HttpError(400, 'prompt: text up to 8000 chars');
    if (typeof title !== 'string' || title.length > 80) throw new HttpError(400, 'title: up to 80 chars');
    checkSize(cols, rows);
    const cmd = this.command();
    if (!cmd) throw new HttpError(500, 'claude.exe not found (PATH, ~/.local/bin; or set ELITRA_TERMHOST_CLAUDE_EXE)');
    let args;
    try {
      args = [...cmd.slice(1), ...this.claudeArgs({ mode, resume, prompt, channel: channel !== false })];
    } catch (e) {
      throw new HttpError(400, e.message);
    }
    const s = new Session({
      id: crypto.randomBytes(4).toString('hex'), folder: dir, title: title.trim(), mode, resume: mode === 'resume' ? resume : null, channel: channel !== false,
      file: cmd[0], args, env: this.env(), cols, rows, scrollback: this.scrollback, logLimit: this.logLimit,
    });
    this.adopt(s);
    s.start();
    this.prune();
    this.save();
    this.bump();
    return s;
  }

  adopt(s) {
    this.sessions.set(s.id, s);
    s.on('exit', () => {
      this.save();
      this.bump();
    });
    s.on('meta', () => {
      this.dirty = true;
    });
  }

  rename(id, title) {
    const s = this.get(id);
    if (typeof title !== 'string' || title.length > 80) throw new HttpError(400, 'title: up to 80 chars');
    s.title = title.trim() || path.basename(s.folder) || s.folder;
    this.save();
    this.bump();
    return s;
  }

  /**
   * Stops the session's claude (if running) and starts it again in the same session object (same host id, folder, title, size,
   * channel): `--resume <claude session id>` when that id is known and valid, else `--continue`; no prompt. Works for dead sessions.
   */
  async restart(id) {
    const s = this.get(id);
    if (s.restarting) throw new HttpError(409, 'the session is already restarting');
    const cmd = this.command();
    if (!cmd) throw new HttpError(500, 'claude.exe not found (PATH, ~/.local/bin; or set ELITRA_TERMHOST_CLAUDE_EXE)');
    s.restarting = true;
    try {
      const sid = s.claude?.sessionId ?? s.claudeIds.at(-1) ?? s.resume;
      const resumable = typeof sid === 'string' && SESSION_ID.test(sid);
      const mode = resumable ? 'resume' : 'continue';
      const args = [...cmd.slice(1), ...this.claudeArgs({ mode, resume: resumable ? sid : null, prompt: '', channel: s.channel })];
      if (s.alive) {
        const gone = new Promise((resolve) => s.once('exit', resolve));
        s.kill();
        await Promise.race([gone, new Promise((resolve) => setTimeout(resolve, 10000))]);
        if (s.alive) throw new HttpError(500, 'the old claude did not exit');
      }
      s.killed = false;
      s.lost = false;
      s.exitCode = null;
      s.exitedAt = null;
      s.claude = null;
      s.startPrompt = null;
      s.mode = mode;
      s.resume = resumable ? sid : null;
      s.spec = { file: cmd[0], args, env: this.env() };
      s.output(`\r\n\x1b[2m(перезапуск: ${resumable ? '--resume ' + sid : '--continue'})\x1b[0m\r\n`);
      s.start();
      this.save();
      this.bump();
      return s;
    } finally {
      s.restarting = false;
    }
  }

  /** Forgets a dead session (409 while it runs: kill it first). */
  remove(id) {
    const s = this.get(id);
    if (s.alive) throw new HttpError(409, 'the session is running: kill it first');
    this.sessions.delete(s.id);
    s.dispose();
    this.save();
    this.bump();
  }

  /** Keeps at most DEAD_KEPT dead sessions (the oldest go first). */
  prune() {
    const dead = [...this.sessions.values()].filter((s) => !s.alive).sort((a, b) => (a.exitedAt ?? a.created) - (b.exitedAt ?? b.created));
    for (const s of dead.slice(0, Math.max(0, dead.length - DEAD_KEPT))) {
      this.sessions.delete(s.id);
      s.dispose();
    }
  }

  /**
   * One registry read: each live session gets its claude's entry (matched by pid; a `/clear` gives the same pid a new sessionId), and
   * the whole live registry is kept for /api/registry. A change of state, waitingFor, sessionId or name bumps the rev; so does a new
   * terminal title (folded into this tick, since Claude retitles often).
   */
  async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const entries = readRegistryDir(registryDir(this.claudeHome));
      const alive = await this.liveness.check(entries);
      this.registry = entries.filter((e) => alive.get(e.pid) !== false);
      const byPid = new Map(this.registry.map((e) => [e.pid, e]));
      let changed = this.dirty;
      let idsChanged = false;
      for (const s of this.sessions.values()) {
        if (!s.alive || !s.pid) continue;
        const prompt = s.claude ? null : startPromptOf(s.screenLines()); // a start question waits for Enter (not registered yet)
        if (prompt !== s.startPrompt) {
          s.startPrompt = prompt;
          changed = true;
        }
        const e = byPid.get(s.pid);
        const next = e ? { sessionId: e.sessionId, status: e.status, waitingFor: e.waitingFor, name: e.name, updatedAt: e.updatedAt } : null;
        const prev = s.claude;
        const same = (a, b) => a && b && a.sessionId === b.sessionId && a.status === b.status && a.waitingFor === b.waitingFor && a.name === b.name;
        if (prev === next || same(prev, next)) continue;
        if (next === null && prev) continue; // the file is rewritten in place; a missed read keeps the last state
        if (next && !s.claudeIds.includes(next.sessionId)) {
          s.claudeIds.push(next.sessionId);
          idsChanged = true;
        }
        s.claude = next;
        changed = true;
      }
      if (idsChanged) this.save();
      if (changed) this.bump();
    } finally {
      this.ticking = false;
    }
  }

  startTicking(ms = 1000) {
    const loop = async () => {
      try {
        await this.tick();
      } catch (e) {
        console.warn('termhost: registry tick failed', e?.message ?? e);
      }
      this.timer = setTimeout(loop, ms);
      this.timer.unref?.();
    };
    void loop();
  }

  stopTicking() {
    clearTimeout(this.timer);
    this.timer = null;
  }

  /** The read-only subagents of a session's current claude conversation. */
  subagents(id) {
    const s = this.get(id);
    const sid = s.claude?.sessionId ?? s.resume;
    if (!sid) return [];
    return readSubagents(sessionDirOf(sid, s.folder, projectsRoot(this.claudeHome)), s.alive);
  }

  /** Every live claude of the machine (registry), with `own` = the host's session id when it is one of ours. */
  registryInfo() {
    const own = new Map([...this.sessions.values()].filter((s) => s.alive && s.pid).map((s) => [s.pid, s.id]));
    return this.registry.map((e) => ({
      pid: e.pid, sessionId: e.sessionId, cwd: e.cwd, status: e.status, waitingFor: e.waitingFor, name: e.name,
      entrypoint: e.entrypoint, version: e.version, startedAt: e.startedAt, updatedAt: e.updatedAt, own: own.get(e.pid) ?? null,
    }));
  }

  /** What survives the host: each session's folder, title and claude ids, so a session that died with the host can be resumed. */
  save() {
    if (!this.stateFile) return;
    const rows = [...this.sessions.values()].map((s) => ({
      id: s.id, folder: s.folder, title: s.title, mode: s.mode, resume: s.resume, channel: s.channel, created: s.created, pid: s.pid,
      alive: s.alive, exitedAt: s.exitedAt, claude: s.claude, claudeIds: s.claudeIds, lost: s.lost,
    }));
    try {
      fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
      const tmp = `${this.stateFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(rows, null, 1));
      fs.renameSync(tmp, this.stateFile);
    } catch (e) {
      console.warn('termhost: cannot save', this.stateFile, e.message);
    }
  }

  /**
   * Loads the sessions of an earlier host as dead ones: those that were alive then died with it (`lost`, resumable by their claude
   * session id). Nothing is spawned.
   */
  load() {
    if (!this.stateFile) return;
    let rows;
    try {
      rows = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
    } catch {
      return;
    }
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!r || typeof r.id !== 'string' || typeof r.folder !== 'string' || this.sessions.has(r.id)) continue;
      const s = new Session({
        id: r.id, folder: r.folder, title: r.title, mode: r.mode, resume: r.resume, channel: r.channel, created: r.created, pid: r.pid,
        claude: r.claude ? { ...r.claude, status: null, waitingFor: null } : null, claudeIds: Array.isArray(r.claudeIds) ? r.claudeIds : [],
        lost: r.alive ? true : !!r.lost, exitedAt: r.exitedAt ?? (r.alive ? Date.now() : null), scrollback: 100, logLimit: 1000,
      });
      if (s.lost) s.output('\x1b[2m(сессия закончилась вместе с прежним хостом; её можно продолжить: --resume)\x1b[0m\r\n');
      this.adopt(s);
    }
    this.prune();
    this.save();
  }

  killAll() {
    for (const s of this.sessions.values()) s.kill();
  }
}
