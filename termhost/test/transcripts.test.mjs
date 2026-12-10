// Subagents and resumable conversations, on a fake ~/.claude/projects laid out the way Claude Code writes it (as better-claude's
// test/fixtures/agents.ts FakeSession does): <slug>/<sid>.jsonl and <slug>/<sid>/subagents/agent-<id>.{jsonl,meta.json}.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { firstPrompt, parseSubagentMeta, projectDirOf, projectSlug, readSubagents, resumableSessions, sessionDirOf, subagentStatus } from '../lib/transcripts.mjs';
import { tempDir } from './helpers.mjs';

const FOLDER = 'D:\\Work\\my project.v2';

function fakeProjects() {
  const root = tempDir('termhost-projects-');
  const proj = path.join(root, projectSlug(FOLDER));
  const sid = '11111111-2222-3333-4444-555555555555';
  fs.mkdirSync(path.join(proj, sid, 'subagents'), { recursive: true });
  const line = (o) => JSON.stringify(o) + '\n';
  fs.writeFileSync(path.join(proj, `${sid}.jsonl`),
    line({ type: 'user', isMeta: true, message: { role: 'user', content: 'meta, not a prompt' } }) +
    line({ type: 'user', message: { role: 'user', content: '<command-name>/clear</command-name>' } }) +
    line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'hi' }] } }) +
    line({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '<system-reminder>x</system-reminder>Почини   тесты\nв termhost' }] } }));
  const sub = path.join(proj, sid, 'subagents');
  const meta = (id, m) => {
    fs.writeFileSync(path.join(sub, `agent-${id}.meta.json`), JSON.stringify({ agentType: 'general-purpose', description: '', spawnDepth: 1, ...m }));
    fs.writeFileSync(path.join(sub, `agent-${id}.jsonl`), line({ type: 'user', isSidechain: true, agentId: id }));
  };
  // the shapes of real 2.1.341 metas (this machine): finished, stoppedByUser, a running teammate
  meta('a1', { agentType: 'web-fetch', description: 'Fetch PR', toolUseId: 'toolu_1', requestShape: 'foreground', model: 'claude-haiku-5-5', finished: true });
  meta('a2', { description: 'Collect photos', requestShape: 'background', finished: true, stoppedByUser: true });
  meta('a3', { agentType: 'elitra-termhost', name: 'elitra-termhost', description: 'Headless host', spawnDepth: 0, requestShape: 'background', taskKind: 'in_process_teammate' });
  fs.writeFileSync(path.join(sub, 'agent-a4.meta.json'), '{half'); // being written: skipped this round
  const older = '99999999-2222-3333-4444-555555555555';
  fs.writeFileSync(path.join(proj, `${older}.jsonl`), line({ type: 'user', message: { role: 'user', content: 'старая беседа' } }));
  const t = Date.now() / 1000;
  fs.utimesSync(path.join(proj, `${older}.jsonl`), t - 3600, t - 3600);
  return { root, proj, sid, older };
}

test('projectSlug is the transcript folder name Claude Code uses (server.encode_cwd)', () => {
  assert.equal(projectSlug('D:\\BrowserUI-Elitra'), 'D--BrowserUI-Elitra');
  assert.equal(projectSlug(FOLDER), 'D--Work-my-project-v2');
});

test('projectDirOf finds the folder case-insensitively; sessionDirOf by folder or by a scan', () => {
  const { root, proj, sid } = fakeProjects();
  assert.equal(projectDirOf(FOLDER, root), proj);
  assert.equal(projectDirOf(FOLDER.toLowerCase(), root), proj);
  assert.equal(projectDirOf('D:\\nowhere', root), null);
  assert.equal(sessionDirOf(sid, FOLDER, root), path.join(proj, sid));
  assert.equal(sessionDirOf(sid, 'D:\\other', root), path.join(proj, sid), 'found by a scan when the folder does not match');
  assert.equal(sessionDirOf('00000000-0000', null, root), null);
});

test('parseSubagentMeta keeps what the meta says and refuses a half-written file', () => {
  assert.equal(parseSubagentMeta('x', '{half'), null);
  assert.equal(parseSubagentMeta('x', null), null);
  const m = parseSubagentMeta('x', JSON.stringify({ agentType: 'Explore', description: 'd', requestShape: 'background', finished: true, effort: ' low ' }));
  assert.deepEqual(m, { agentId: 'x', agentType: 'Explore', description: 'd', toolUseId: null, spawnDepth: 1, effort: 'low', background: true, finished: true });
  assert.equal(parseSubagentMeta('y', '{}').agentType, 'unknown');
});

test('subagentStatus: stopped by the user, done, running while the session lives, unknown after it', () => {
  assert.equal(subagentStatus({ stoppedByUser: true, finished: true }, true), 'stopped');
  assert.equal(subagentStatus({ finished: true }, false), 'done');
  assert.equal(subagentStatus({}, true), 'running');
  assert.equal(subagentStatus({}, false), 'unknown');
});

test('readSubagents lists a session folder\'s agents with their status', () => {
  const { root, sid } = fakeProjects();
  const dir = sessionDirOf(sid, FOLDER, root);
  const rows = readSubagents(dir, true);
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.deepEqual(Object.keys(by).sort(), ['a1', 'a2', 'a3']);
  assert.equal(by.a1.status, 'done');
  assert.equal(by.a1.type, 'web-fetch');
  assert.equal(by.a1.background, false);
  assert.equal(by.a2.status, 'stopped');
  assert.equal(by.a3.status, 'running');
  assert.equal(by.a3.name, 'elitra-termhost');
  assert.ok(by.a3.lastActivity > 0);
  assert.equal(readSubagents(dir, false).find((r) => r.id === 'a3').status, 'unknown');
  assert.deepEqual(readSubagents(null, true), []);
  assert.deepEqual(readSubagents(path.join(root, 'nope'), true), []);
});

test('firstPrompt skips meta lines, commands and reminders; resumableSessions lists newest first', () => {
  const { root, proj, sid, older } = fakeProjects();
  assert.equal(firstPrompt(path.join(proj, `${sid}.jsonl`)), 'Почини тесты в termhost');
  const rows = resumableSessions(FOLDER, root);
  assert.deepEqual(rows.map((r) => r.id), [sid, older]);
  assert.equal(rows[1].title, 'старая беседа');
  assert.deepEqual(resumableSessions('D:\\nowhere', root), []);
});
