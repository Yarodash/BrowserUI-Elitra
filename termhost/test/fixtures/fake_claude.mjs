// A stand-in for claude.exe in the host's tests: prints its arguments, its size (and every resize), echoes each input chunk as
// `IN:<json>` and exits with code 7 on "q". With --register <dir> it also writes a registry file like Claude Code's
// ~/.claude/sessions/<pid>.json (status idle; "b" makes it busy, "w" waiting) and removes it on exit. FAKE_CLAUDE_PROMPT=channels |
// trust first shows that start question (like Claude Code's development-channels warning / folder trust dialog) and registers only
// after Enter. FAKE_CLAUDE_SESSION: the session id it registers (default fake-session-0001).
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const out = (s) => process.stdout.write(s + '\r\n');
out(`FAKE ARGS ${JSON.stringify(args)}`);
out(`FAKE CWD ${process.cwd()}`);
out(`FAKE ENV CLAUDECODE=${process.env.CLAUDECODE ?? '-'} COLORTERM=${process.env.COLORTERM ?? '-'}`);
out(`SIZE ${process.stdout.columns}x${process.stdout.rows}`);
const reg = args.indexOf('--register') >= 0 ? args[args.indexOf('--register') + 1] : null;
const file = reg ? path.join(reg, `${process.pid}.json`) : null;
const write = (status, waitingFor) => {
  if (!file) return;
  fs.mkdirSync(reg, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ pid: process.pid, sessionId: process.env.FAKE_CLAUDE_SESSION || 'fake-session-0001', cwd: process.cwd(), procStart: null,
    status, waitingFor, name: 'fake', kind: 'interactive', entrypoint: 'cli', updatedAt: Date.now() }));
};
const PROMPTS = {
  channels: 'WARNING: Loading development channels\r\n  server:browser-elitra\r\n  Enter to confirm · Esc to cancel',
  trust: 'Do you trust the files in this folder?\r\n  1. Yes, proceed\r\n  Enter to confirm · Esc to cancel',
};
let asking = PROMPTS[process.env.FAKE_CLAUDE_PROMPT] ? process.env.FAKE_CLAUDE_PROMPT : null;
if (asking) out(PROMPTS[asking]);
else write('idle', null);
process.stdout.on('resize', () => out(`SIZE ${process.stdout.columns}x${process.stdout.rows}`));
if (process.stdin.isTTY) process.stdin.setRawMode(true);
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  out(`IN:${JSON.stringify(d)}`);
  if (asking) {
    if (!d.includes('\r')) return;
    asking = null;
    out('\x1b[2J\x1b[HFAKE STARTED');  // the question goes off the screen, as in Claude Code
    write('idle', null);
    return;
  }
  if (d.includes('b')) write('busy', null);
  if (d.includes('w')) write('waiting', 'permission prompt');
  if (d.includes('q')) {
    if (file) fs.rmSync(file, { force: true });
    process.exit(7);
  }
});
out('FAKE READY');
