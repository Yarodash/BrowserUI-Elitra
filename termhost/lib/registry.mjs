// The Claude Code session registry: ~/.claude/sessions/<pid>.json, one file per running claude.exe (sessionId, cwd, status busy /
// waiting / idle, waitingFor, name, procStart ...), and whether the process behind a file is still that session.
// Ported from better-claude packages/daemon/src/registry/read.ts (parseRegistryEntry, readRegistryDir) and registry/liveness.ts
// (PidProbe, LivenessChecker, holdsSession), with the process query of packages/browser/src/procQuery.ts done as a one-shot PowerShell
// (the checker caches its verdicts per pid + procStart, so it runs once per new claude process, not every tick).
// Never trust a file alone: a killed claude.exe leaves its file behind (spike/hooks/REPORT.md §3); alive = the pid is alive AND the
// process holding it started at procStart.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ENTRY_FILE = /^\d+\.json$/;

/** One registry file's text as an entry, or null for garbage, a missing pid / sessionId, or a pid that is not a positive integer. */
export function parseRegistryEntry(file, raw) {
  let j;
  try {
    j = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!j || typeof j !== 'object' || typeof j.pid !== 'number' || !Number.isInteger(j.pid) || j.pid <= 0) return null;
  if (typeof j.sessionId !== 'string') return null;
  const str = (v) => (typeof v === 'string' ? v : null);
  return {
    pid: j.pid,
    sessionId: j.sessionId,
    cwd: str(j.cwd) ?? '',
    procStart: j.procStart == null ? null : String(j.procStart),
    startedAt: typeof j.startedAt === 'number' && Number.isFinite(j.startedAt) && j.startedAt > 0 ? j.startedAt : null,
    entrypoint: str(j.entrypoint),
    kind: str(j.kind),
    status: str(j.status),
    waitingFor: str(j.waitingFor),
    name: str(j.name),
    nameSource: str(j.nameSource),
    version: str(j.version),
    updatedAt: typeof j.updatedAt === 'number' ? j.updatedAt : null,
    file,
  };
}

/** Reads `<pid>.json` entries only. Never touches `*.key` or other files in the directory (they hold secrets). */
export function readRegistryDir(dir) {
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    if (!ENTRY_FILE.test(name)) continue;
    const file = path.join(dir, name);
    let raw;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const e = parseRegistryEntry(file, raw);
    if (e) out.push(e);
  }
  return out;
}

export function registryDir(claudeHome = path.join(os.homedir(), '.claude')) {
  return path.join(claudeHome, 'sessions');
}

export function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

/** The image name of the Claude CLI as Get-Process gives it (no extension). */
export function isClaudeCli(name) {
  return /^claude(\.exe)?$/i.test(name);
}

/** One row of the process query: `<pid>,<FILETIME start | ->,<name>` (procQuery.ts writes `-` for a field a process cannot give). */
export function parseProcRow(text) {
  const m = /^(\d+),(\d+|-),(.*)$/.exec(text.trim());
  if (!m) return null;
  return { pid: Number(m[1]), procStart: m[2] === '-' ? null : m[2], name: m[3] };
}

/**
 * The processes with these pids that exist now: Map pid -> { procStart (FILETIME string, the registry's form), name }. A pid missing
 * from the answer has exited. One PowerShell for all pids; only whole numbers reach its command line. Rejects when it fails or takes
 * longer than `timeoutMs`.
 */
export function procsByPid(pids, timeoutMs = 15_000) {
  const list = pids.filter((p) => Number.isInteger(p) && p > 0);
  if (list.length === 0 || process.platform !== 'win32') return Promise.resolve(new Map());
  const script = `[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
foreach ($g in (Get-Process -Id ${list.join(',')} -ErrorAction SilentlyContinue)) {
  $ft = try { $g.StartTime.ToFileTime() } catch { '-' }
  "$($g.Id),$ft,$($g.ProcessName)"
}`;
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: timeoutMs, encoding: 'utf8' }, (err, stdout) => {
        if (err) return reject(err);
        const out = new Map();
        for (const line of stdout.split(/\r?\n/)) {
          const row = parseProcRow(line);
          if (row) out.set(row.pid, { procStart: row.procStart, name: row.name });
        }
        resolve(out);
      });
  });
}

/** How often the exact check (process.kill(pid, 0)) runs for one pid while the cheap one still says it is there. */
const EXACT_EVERY_MS = 5_000;

/** The cheap check on Windows: os.getPriority opens no handle (process.kill(pid, 0) costs 4-9 ms there). Its throw is only a hint. */
function osPriorityAlive(pid) {
  try {
    os.getPriority(pid);
    return true;
  } catch {
    return false;
  }
}

/** A fixed offset in [0, EXACT_EVERY_MS) per pid (golden-ratio spread), so the pids seen together are checked apart. */
function staggerOf(pid) {
  return Math.floor(((pid * 0.6180339887498949) % 1) * EXACT_EVERY_MS);
}

/**
 * Liveness for a registry tick (better-claude PidProbe): on Windows the cheap check runs every time and the exact check at most once per
 * EXACT_EVERY_MS per pid. A dead verdict always comes from the exact check. Elsewhere every call is the exact check.
 */
export class PidProbe {
  constructor(opts = {}) {
    this.now = opts.now ?? Date.now;
    this.exact = opts.exact ?? isPidAlive;
    this.cheap = opts.cheap !== undefined ? opts.cheap : process.platform === 'win32' ? osPriorityAlive : null;
    this.due = new Map(); // pid -> when its next exact check is due
  }

  alive = (pid) => {
    if (!this.cheap) return this.exact(pid);
    const now = this.now();
    if (this.cheap(pid)) {
      const due = this.due.get(pid);
      if (due === undefined) {
        this.due.set(pid, now + staggerOf(pid));
        return true;
      }
      if (now < due) return true;
    }
    if (this.exact(pid)) {
      this.due.set(pid, now + EXACT_EVERY_MS);
      return true;
    }
    this.due.delete(pid);
    return false;
  };

  /** Drops the schedule of every pid not in `pids`. */
  retain(pids) {
    for (const pid of this.due.keys()) if (!pids.has(pid)) this.due.delete(pid);
  }
}

/**
 * Whether the process now holding an entry's pid is that entry's session: its start time decides when the system gives one; without it
 * only a Claude CLI image counts (a stranger that took the pid must not read as the session). A pid the query left out has exited.
 */
function holdsSession(procStart, fact) {
  if (fact?.procStart) return fact.procStart === procStart;
  if (fact?.name) return isClaudeCli(fact.name);
  return !!fact; // a row with neither (an exiting process) counts alive, as in better-claude
}

/**
 * A session is alive when its pid is alive AND the process holding it started at the entry's procStart (better-claude LivenessChecker).
 * Verdicts are cached per pid and procStart; a dead verdict is final for that pair (a zombie keeps its number, not its process). A
 * failed query counts its pids alive and is asked again next tick. Each call takes the entries as the whole registry now.
 */
export class LivenessChecker {
  constructor(probe = new PidProbe(), procs = procsByPid) {
    this.probe = probe;
    this.procs = procs;
    this.verdicts = new Map(); // pid -> Map(procStart -> boolean)
    this.warned = false;
  }

  async check(entries) {
    const out = new Map();
    const pending = [];
    const listed = new Set(entries.map((e) => e.pid));
    this.probe.retain(listed);
    for (const pid of this.verdicts.keys()) if (!listed.has(pid)) this.verdicts.delete(pid);
    for (const e of entries) {
      if (e.procStart != null && this.verdicts.get(e.pid)?.get(e.procStart) === false) {
        out.set(e.pid, false);
        continue;
      }
      if (!this.probe.alive(e.pid)) {
        if (e.procStart == null) this.verdicts.delete(e.pid);
        else this.remember(e.pid, e.procStart, false);
        out.set(e.pid, false);
        continue;
      }
      if (e.procStart == null) {
        out.set(e.pid, true);
        continue;
      }
      const cached = this.verdicts.get(e.pid)?.get(e.procStart);
      if (cached === undefined) pending.push(e);
      else out.set(e.pid, cached);
    }
    if (pending.length > 0) {
      let facts = new Map();
      let failed = false;
      try {
        facts = await this.procs(pending.map((p) => p.pid));
      } catch (err) {
        failed = true;
        if (!this.warned) {
          this.warned = true;
          console.warn('termhost: process start-time query failed; treating pids as alive', err?.message ?? err);
        }
      }
      for (const p of pending) {
        if (failed) {
          out.set(p.pid, true);
          continue;
        }
        const ok = holdsSession(p.procStart, facts.get(p.pid));
        this.remember(p.pid, p.procStart, ok);
        out.set(p.pid, ok);
      }
    }
    return out;
  }

  remember(pid, procStart, ok) {
    let byStart = this.verdicts.get(pid);
    if (!byStart) {
      byStart = new Map();
      this.verdicts.set(pid, byStart);
    }
    byStart.set(procStart, ok);
  }
}
