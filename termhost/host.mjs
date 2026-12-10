#!/usr/bin/env node
// Browser Elitra session host: runs Claude Code (claude.exe) in hidden ConPTY terminals and serves them to the browser. A long-lived
// process of its own: server.py and `elitra_bridge.py start` only make sure it runs (termhost/autostart.py), so a restart of server.py
// leaves the sessions alone. If this process ends, its sessions end with it (their pseudo consoles close).
//
//   node termhost/host.mjs            listen on 127.0.0.1:8791 (ELITRA_TERMHOST_PORT), page at http://127.0.0.1:8791/
//
// Env: ELITRA_TERMHOST_PORT (8791), ELITRA_TERMHOST_CLAUDE_EXE (claude.exe to run), ELITRA_TERMHOST_COMMAND (JSON array that replaces
// claude.exe: tests), ELITRA_TERMHOST_STATE (sessions file; "" = none; default <root>/data/termhost/sessions.json),
// ELITRA_TERMHOST_CLAUDE_HOME (~/.claude: registry, transcripts), ELITRA_ROOT (the Elitra folder: projects.json, data/; default the
// folder above this one), ELITRA_PORT (the console server, 8790: its project list). API: docs/superpowers/specs/2026-12-10-browser-terminal-sessions-design.md.
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { claudeArgs, commandOf, findClaudeExe } from './lib/claude.mjs';
import { scrubEnv } from './lib/env.mjs';
import { createServer } from './lib/server.mjs';
import { SessionManager } from './lib/session.mjs';

export const VERSION = '0.1.0';
const HERE = path.dirname(fileURLToPath(import.meta.url));

const log = (...a) => console.log(new Date().toISOString(), ...a);

/** Builds the host (manager + server) from an environment; `start()` listens and resolves to the port. Tests start it in-process. */
export function makeHost(env = process.env) {
  const root = path.resolve(env.ELITRA_ROOT || path.join(HERE, '..'));
  const claudeHome = env.ELITRA_TERMHOST_CLAUDE_HOME || path.join(os.homedir(), '.claude');
  const stateFile = env.ELITRA_TERMHOST_STATE !== undefined ? env.ELITRA_TERMHOST_STATE || null : path.join(root, 'data', 'termhost', 'sessions.json');
  let port = Number(env.ELITRA_TERMHOST_PORT ?? 8791);
  const manager = new SessionManager({
    command: () => commandOf(env),
    env: () => scrubEnv(process.env),
    claudeArgs,
    claudeHome,
    stateFile,
  });
  const host = { manager, server: null, root, port: () => port };
  let stopping = false;
  host.stop = (code = 0) => {
    if (stopping) return;
    stopping = true;
    log('stopping: killing', manager.list().filter((s) => s.state !== 'dead').length, 'session(s)');
    manager.stopTicking();
    manager.killAll();
    host.server?.close();
    // the pty kills are asynchronous (node-pty asks its console-list helper first): give them a moment
    setTimeout(() => process.exit(code), 800).unref?.();
  };
  host.server = createServer({
    manager, root, claudeHome, version: VERSION, port: () => port, elitraPort: Number(env.ELITRA_PORT || 8790),
    claudeExe: () => (env.ELITRA_TERMHOST_COMMAND ? 'ELITRA_TERMHOST_COMMAND' : findClaudeExe(env)), onShutdown: () => host.stop(0),
  });
  host.start = () => new Promise((resolve, reject) => {
    manager.load();
    host.server.once('error', reject);
    host.server.listen(port, '127.0.0.1', () => {
      port = host.server.address().port;
      manager.startTicking(1000);
      resolve(port);
    });
  });
  return host;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const host = makeHost();
  host.start().then((port) => {
    log(`elitra termhost ${VERSION} on http://127.0.0.1:${port}/ (pid ${process.pid}, claude: ${process.env.ELITRA_TERMHOST_COMMAND ? `ELITRA_TERMHOST_COMMAND ${process.env.ELITRA_TERMHOST_COMMAND}` : findClaudeExe() ?? 'NOT FOUND'})`);
  }, (e) => {
    log(`cannot listen on 127.0.0.1:${host.port()}: ${e.code || e.message}`);
    process.exit(e.code === 'EADDRINUSE' ? 3 : 1);
  });
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(sig, () => host.stop(0));
  process.on('uncaughtException', (e) => log('uncaught', e?.stack || e));
  process.on('unhandledRejection', (e) => log('unhandled rejection', e?.stack || e));
}
