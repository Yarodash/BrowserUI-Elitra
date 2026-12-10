// Shared bits of the host's tests.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FAKE = path.join(HERE, 'fixtures', 'fake_claude.mjs');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function tempDir(prefix = 'termhost-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

/** Polls `fn` until it returns a truthy value (returned) or `ms` pass (throws with `what`). */
export async function until(fn, what, ms = 10_000, step = 50) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(step);
  }
}

export function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

/** Direct children of a process (Windows): [{ pid, name }]. */
export function childrenOf(pid) {
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `Get-CimInstance Win32_Process -Filter 'ParentProcessId=${Number(pid)}' | ForEach-Object { "$($_.ProcessId) $($_.Name)" }`],
  { encoding: 'utf8', windowsHide: true });
  return out.split(/\r?\n/).filter(Boolean).map((l) => {
    const [p, ...n] = l.trim().split(' ');
    return { pid: Number(p), name: n.join(' ') };
  });
}

/** The visible screen of a headless xterm as text lines (trailing spaces trimmed). */
export function screenText(term) {
  const b = term.buffer.active;
  const lines = [];
  for (let i = 0; i < term.rows; i++) lines.push(b.getLine(b.viewportY + i)?.translateToString(true) ?? '');
  return lines;
}
