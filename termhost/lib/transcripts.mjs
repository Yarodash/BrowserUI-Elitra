// Where Claude Code keeps a folder's conversations, a session's subagents, and which conversations a folder can resume.
// parseSubagentMeta / readSubagentMetas are ported from better-claude packages/daemon/src/transcript/subagents.ts; the status is
// simplified for phase 1 (better-claude agents/derive.ts weighs many more signals): the CLI (2.1.3xx) writes `finished: true` into
// agent-<id>.meta.json when an agent ends and `stoppedByUser: true` when the user stopped it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function projectsRoot(claudeHome = path.join(os.homedir(), '.claude')) {
  return path.join(claudeHome, 'projects');
}

/** How Claude Code names a folder's transcript folder: every char outside [A-Za-z0-9] becomes '-' (server.encode_cwd). */
export function projectSlug(folder) {
  return String(folder).replace(/[^A-Za-z0-9]/g, '-');
}

/** ~/.claude/projects/<slug> of a folder, matched case-insensitively (a drive letter may differ in case), or null. */
export function projectDirOf(folder, root = projectsRoot()) {
  const name = projectSlug(folder);
  try {
    const names = fs.readdirSync(root); // the real name (on Windows existsSync would also say yes for another case)
    const hit = names.find((d) => d === name) ?? names.find((d) => d.toLowerCase() === name.toLowerCase());
    return hit ? path.join(root, hit) : null;
  } catch {
    return null;
  }
}

/** The session folder `<projects>/<slug>/<sessionId>` (subagents live in it), found by the folder, else by a scan of every project. */
export function sessionDirOf(sessionId, folder, root = projectsRoot()) {
  const dir = folder ? projectDirOf(folder, root) : null;
  if (dir && (fs.existsSync(path.join(dir, `${sessionId}.jsonl`)) || fs.existsSync(path.join(dir, sessionId)))) return path.join(dir, sessionId);
  try {
    for (const d of fs.readdirSync(root)) {
      if (fs.existsSync(path.join(root, d, `${sessionId}.jsonl`))) return path.join(root, d, sessionId);
    }
  } catch {
    // no projects folder
  }
  return null;
}

/** One meta file's text as a SubagentMeta; null for a half-written (or unreadable) file, which is skipped this round. */
export function parseSubagentMeta(agentId, text) {
  if (text === null || text === undefined) return null;
  let j;
  try {
    j = JSON.parse(text);
    if (!j || typeof j !== 'object') return null;
  } catch {
    return null;
  }
  const meta = {
    agentId,
    agentType: typeof j.agentType === 'string' ? j.agentType : 'unknown',
    description: typeof j.description === 'string' ? j.description : '',
    toolUseId: typeof j.toolUseId === 'string' ? j.toolUseId : null,
    spawnDepth: typeof j.spawnDepth === 'number' ? j.spawnDepth : 1,
  };
  if (typeof j.name === 'string') meta.name = j.name;
  if (typeof j.model === 'string') meta.model = j.model;
  if (typeof j.effort === 'string' && j.effort.trim() !== '') meta.effort = j.effort.trim();
  if (j.requestShape === 'background' || j.requestShape === 'foreground') meta.background = j.requestShape === 'background';
  if (typeof j.parentAgentId === 'string') meta.parentAgentId = j.parentAgentId;
  if (j.stoppedByUser === true) meta.stoppedByUser = true;
  if (j.finished === true) meta.finished = true;
  return meta;
}

/** done | stopped | running (while the session lives) | unknown (the session is gone and the agent never said it ended). */
export function subagentStatus(meta, sessionAlive) {
  if (meta.stoppedByUser) return 'stopped';
  if (meta.finished) return 'done';
  return sessionAlive ? 'running' : 'unknown';
}

/**
 * The subagents of a session folder (`<projects>/<slug>/<sessionId>`), read only: one row per agent-<id>.meta.json, with its status
 * and when its transcript last changed, oldest first.
 */
export function readSubagents(sessionDir, sessionAlive) {
  if (!sessionDir) return [];
  const dir = path.join(sessionDir, 'subagents');
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    const m = /^agent-(.+)\.meta\.json$/.exec(name);
    if (!m) continue;
    let text = null;
    try {
      text = fs.readFileSync(path.join(dir, name), 'utf8');
    } catch {
      continue;
    }
    const meta = parseSubagentMeta(m[1], text);
    if (!meta) continue;
    let started = null;
    let active = null;
    try {
      const st = fs.statSync(path.join(dir, `agent-${m[1]}.jsonl`));
      started = st.birthtimeMs || st.ctimeMs;
      active = st.mtimeMs;
    } catch {
      // the transcript is not written yet
    }
    out.push({
      id: meta.agentId,
      type: meta.agentType,
      name: meta.name ?? null,
      description: meta.description,
      model: meta.model ?? null,
      background: meta.background ?? null,
      depth: meta.spawnDepth,
      parentId: meta.parentAgentId ?? null,
      status: subagentStatus(meta, sessionAlive),
      started,
      lastActivity: active,
    });
  }
  return out.sort((a, b) => (a.started ?? 0) - (b.started ?? 0) || a.id.localeCompare(b.id));
}

const PROMPT_SCAN = 256 * 1024;

/** The first real user prompt of a transcript (its first 256 KB), shortened, or ''. Commands, reminders and tool results are skipped. */
export function firstPrompt(file, max = 120) {
  let text = '';
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(PROMPT_SCAN);
      const n = fs.readSync(fd, buf, 0, PROMPT_SCAN, 0);
      text = buf.subarray(0, n).toString('utf8');
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return '';
  }
  for (const line of text.split('\n')) {
    if (!line.includes('"type":"user"')) continue;
    let j;
    try {
      j = JSON.parse(line);
    } catch {
      continue;
    }
    if (j.type !== 'user' || j.isMeta || j.isSidechain) continue;
    const c = j.message?.content;
    const s = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b?.type === 'text').map((b) => b.text).join(' ') : '';
    const clean = s.replace(/<([a-z-]+)>[\s\S]*?<\/\1>/g, '').replace(/\s+/g, ' ').trim();
    if (clean) return clean.length > max ? clean.slice(0, max - 1) + '…' : clean;
  }
  return '';
}

/** The conversations a folder can resume, newest first: [{ id, modified, size, title }] (at most `limit`). */
export function resumableSessions(folder, root = projectsRoot(), limit = 30) {
  const dir = projectDirOf(folder, root);
  if (!dir) return [];
  let rows;
  try {
    rows = fs.readdirSync(dir)
      .filter((n) => n.endsWith('.jsonl'))
      .map((n) => {
        const st = fs.statSync(path.join(dir, n));
        return { id: n.slice(0, -6), modified: st.mtimeMs, size: st.size, file: path.join(dir, n) };
      });
  } catch {
    return [];
  }
  rows.sort((a, b) => b.modified - a.modified);
  return rows.slice(0, limit).map((r) => ({ id: r.id, modified: r.modified, size: r.size, title: firstPrompt(r.file) }));
}
