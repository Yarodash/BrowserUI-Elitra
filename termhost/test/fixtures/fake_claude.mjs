// A stand-in for claude.exe in the host's tests: prints its arguments, its size (and every resize), echoes each input chunk as
// `IN:<json>` and exits with code 7 on "q". With --register <dir> it also writes a registry file like Claude Code's
// ~/.claude/sessions/<pid>.json (status idle; "b" makes it busy, "w" waiting) and removes it on exit.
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
  fs.writeFileSync(file, JSON.stringify({ pid: process.pid, sessionId: 'fake-session-0001', cwd: process.cwd(), procStart: null,
    status, waitingFor, name: 'fake', kind: 'interactive', entrypoint: 'cli', updatedAt: Date.now() }));
};
write('idle', null);
process.stdout.on('resize', () => out(`SIZE ${process.stdout.columns}x${process.stdout.rows}`));
if (process.stdin.isTTY) process.stdin.setRawMode(true);
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  out(`IN:${JSON.stringify(d)}`);
  if (d.includes('b')) write('busy', null);
  if (d.includes('w')) write('waiting', 'permission prompt');
  if (d.includes('q')) {
    if (file) fs.rmSync(file, { force: true });
    process.exit(7);
  }
});
out('FAKE READY');
