import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { CHANNEL_FLAG, claudeArgs, commandOf, findClaudeExe } from '../lib/claude.mjs';
import { scrubEnv } from '../lib/env.mjs';
import { HERE, tempDir } from './helpers.mjs';

test('CHANNEL_FLAG is the same text as server.CHANNEL_FLAG', () => {
  const server = fs.readFileSync(path.join(HERE, '..', '..', 'server.py'), 'utf8');
  const m = /^CHANNEL_FLAG = \[(.*)\]$/m.exec(server);
  assert.ok(m, 'server.py has CHANNEL_FLAG');
  assert.deepEqual(JSON.parse(`[${m[1]}]`), CHANNEL_FLAG);
});

const SKIP = '--dangerously-skip-permissions';
test('claudeArgs: new / continue / resume, the prompt before the channel flag', () => {
  assert.deepEqual(claudeArgs(), [SKIP, ...CHANNEL_FLAG]);
  assert.deepEqual(claudeArgs({ mode: 'continue' }), ['--continue', SKIP, ...CHANNEL_FLAG]);
  assert.deepEqual(claudeArgs({ mode: 'resume', resume: 'fe569403-7e52-470a-a2c5-08c7be6902d6' }),
    ['--resume', 'fe569403-7e52-470a-a2c5-08c7be6902d6', SKIP, ...CHANNEL_FLAG]);
  assert.deepEqual(claudeArgs({ prompt: 'привет; мир "x"' }), [SKIP, 'привет; мир "x"', ...CHANNEL_FLAG]);
  assert.deepEqual(claudeArgs({ mode: 'continue', channel: false }), ['--continue', SKIP]);
  assert.throws(() => claudeArgs({ mode: 'resume' }), /session id/);
  assert.throws(() => claudeArgs({ mode: 'resume', resume: '--dangerously-skip-permissions' }), /session id/);
  assert.throws(() => claudeArgs({ mode: 'fork' }), /mode/);
});

test('findClaudeExe: the env override, else claude.exe on PATH; never the .cmd shim', () => {
  const dir = tempDir('termhost-exe-');
  const cmdOnly = tempDir('termhost-cmd-');
  fs.writeFileSync(path.join(cmdOnly, 'claude.cmd'), '@echo off');
  const exe = path.join(dir, process.platform === 'win32' ? 'claude.exe' : 'claude');
  fs.writeFileSync(exe, '');
  assert.equal(findClaudeExe({ PATH: [cmdOnly, dir].join(path.delimiter) }), exe);
  assert.equal(findClaudeExe({ ELITRA_TERMHOST_CLAUDE_EXE: exe }), exe);
  assert.equal(findClaudeExe({ ELITRA_TERMHOST_CLAUDE_EXE: path.join(dir, 'missing.exe') }), null);
});

test('commandOf: ELITRA_TERMHOST_COMMAND (JSON) replaces claude.exe', () => {
  assert.deepEqual(commandOf({ ELITRA_TERMHOST_COMMAND: '["node.exe","fake.mjs"]' }), ['node.exe', 'fake.mjs']);
  assert.throws(() => commandOf({ ELITRA_TERMHOST_COMMAND: '"node"' }), /JSON array/);
});

test('scrubEnv: no parent Claude session, no colour killers, the user\'s CLI settings kept', () => {
  const env = scrubEnv({
    PATH: 'C:\\x', USERPROFILE: 'C:\\Users\\y', ANTHROPIC_MODEL: 'opus',
    CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_CODE_SSE_PORT: '1234', CLAUDE_CODE_SESSION_ID: 'abc', CLAUDE_PID: '9',
    CLAUDE_CODE_CHILD_SESSION: '1', CLAUDE_AGENT_SDK_VERSION: '1', claude_code_entrypoint: 'x',
    CLAUDE_CODE_GIT_BASH_PATH: 'C:\\git\\bash.exe', CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CONFIG_DIR: 'C:\\cfg',
    NO_COLOR: '1', FORCE_COLOR: '0', TERM: 'dumb', WT_SESSION: 'w', ELITRA_TERMHOST_PORT: '1', UNDEF: undefined,
  });
  assert.deepEqual(Object.keys(env).sort(), ['ANTHROPIC_MODEL', 'CLAUDE_CODE_GIT_BASH_PATH', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CONFIG_DIR',
    'COLORTERM', 'PATH', 'USERPROFILE']);
  assert.equal(env.COLORTERM, 'truecolor');
});
