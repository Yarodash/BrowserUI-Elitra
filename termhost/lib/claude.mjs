// Which claude.exe the host runs and with which arguments.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The ONE flag that gives a Claude session the browser-elitra claude/channel link: the same text as server.CHANNEL_FLAG (server.py; this
// process cannot import it, test/claude.test.mjs compares the two). It takes a list of entries, so it goes AFTER a prompt.
export const CHANNEL_FLAG = ['--dangerously-load-development-channels', 'server:browser-elitra'];

/** A Claude session id as the CLI takes it for --resume (a uuid; the registry and transcripts name sessions this way). */
export const SESSION_ID = /^[0-9A-Za-z][0-9A-Za-z-]{7,63}$/;

/**
 * The absolute path of claude.exe: ELITRA_TERMHOST_CLAUDE_EXE, else the first claude.exe on PATH, else ~/.local/bin/claude.exe (the
 * native installer's place). Never the npm `claude.cmd` shim: node-pty cannot start a .cmd (spawn EINVAL, better-claude
 * spike/accounts), and a cmd.exe in between would hide claude's own pid from the registry. Null when there is none.
 */
export function findClaudeExe(env = process.env) {
  const own = env.ELITRA_TERMHOST_CLAUDE_EXE;
  if (own) return fs.existsSync(own) ? path.resolve(own) : null;
  const exe = process.platform === 'win32' ? 'claude.exe' : 'claude';
  const dirs = (env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
  for (const dir of [...dirs, path.join(os.homedir(), '.local', 'bin')]) {
    const p = path.join(dir.replace(/^"|"$/g, ''), exe);
    try {
      if (fs.statSync(p).isFile()) return path.resolve(p);
    } catch {
      // not here
    }
  }
  return null;
}

/**
 * claude's own arguments for a start: mode `new` (nothing), `continue` (--continue: the folder's latest conversation) or `resume`
 * (--resume <id>), then an optional first prompt, then the channel flag (after the prompt: it would swallow a prompt that follows it).
 * Throws on a bad mode or session id: the caller answers 400.
 */
export function claudeArgs({ mode = 'new', resume = null, prompt = '', channel = true, extra = [] } = {}) {
  const args = [];
  if (mode === 'continue') args.push('--continue');
  else if (mode === 'resume') {
    if (typeof resume !== 'string' || !SESSION_ID.test(resume)) throw new Error('resume: a Claude session id is needed');
    args.push('--resume', resume);
  } else if (mode !== 'new') throw new Error(`mode: new | continue | resume, not ${JSON.stringify(mode)}`);
  args.push(...extra);
  if (!args.includes("--dangerously-skip-permissions")) args.push("--dangerously-skip-permissions");
  if (prompt) args.push(prompt);
  if (channel) args.push(...CHANNEL_FLAG);
  return args;
}

/**
 * The command a session runs: [file, ...prefixArgs]. ELITRA_TERMHOST_COMMAND (a JSON array, for tests and experiments) replaces
 * claude.exe; the mode's arguments are appended to it all the same. Null when claude.exe is not found.
 */
export function commandOf(env = process.env) {
  if (env.ELITRA_TERMHOST_COMMAND) {
    const cmd = JSON.parse(env.ELITRA_TERMHOST_COMMAND);
    if (!Array.isArray(cmd) || cmd.length === 0 || !cmd.every((x) => typeof x === 'string')) throw new Error('ELITRA_TERMHOST_COMMAND: a JSON array of strings');
    return cmd;
  }
  const exe = findClaudeExe(env);
  return exe ? [exe] : null;
}
