// The environment a claude.exe of the host starts with.
// Adapted from better-claude packages/daemon/src/env.ts (scrubEnv: DROP / KEEP) plus the Elitra bridge's NOT_INHERITED
// (bridge/elitra_bridge.py): the host may run under a Claude Code session (an MCP server started server.py, which started us), and a
// claude that inherits that session's CLAUDECODE / CLAUDE_CODE_* never lands in ~/.claude/sessions and reports the wrong entrypoint
// (better-claude spike/hooks/REPORT.md §3).

// A parent session's identity and login: CLAUDECODE, CLAUDE_PID, CLAUDE_EFFORT, any CLAUDE_CODE_* / CLAUDE_PLUGIN_* / CLAUDE_AGENT_*.
const DROP = /^(CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT)$|^CLAUDE_CODE_|^CLAUDE_PLUGIN_|^CLAUDE_AGENT_/i;

/** The user's own CLI settings by the names claude.exe reads (better-claude checked them against the binary): kept. */
const KEEP = new Set([
  'CLAUDE_CODE_GIT_BASH_PATH',
  'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY', 'CLAUDE_CODE_USE_MANTLE', 'CLAUDE_CODE_USE_GATEWAY',
  'CLAUDE_CODE_USE_ANTHROPIC_AWS', 'CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD',
  'CLAUDE_CODE_SKIP_BEDROCK_AUTH', 'CLAUDE_CODE_SKIP_VERTEX_AUTH', 'CLAUDE_CODE_SKIP_FOUNDRY_AUTH', 'CLAUDE_CODE_SKIP_MANTLE_AUTH',
  'CLAUDE_CODE_SKIP_ANTHROPIC_AWS_AUTH', 'CLAUDE_CODE_SKIP_ANTHROPIC_GOOGLE_CLOUD_AUTH', 'CLAUDE_CODE_API_BASE_URL',
  'CLAUDE_CODE_CLIENT_CERT', 'CLAUDE_CODE_CLIENT_KEY', 'CLAUDE_CODE_CLIENT_KEY_PASSPHRASE', 'CLAUDE_CODE_CERT_STORE', 'CLAUDE_CODE_PROXY_RESOLVES_HOSTS',
  'CLAUDE_CODE_SUBAGENT_MODEL', 'CLAUDE_CODE_EFFORT_LEVEL', 'CLAUDE_CODE_MAX_OUTPUT_TOKENS', 'CLAUDE_CODE_MAX_CONTEXT_TOKENS',
  'CLAUDE_CODE_AUTO_COMPACT_WINDOW', 'CLAUDE_CODE_MAX_RETRIES', 'CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS',
  'CLAUDE_CODE_SHELL', 'CLAUDE_CODE_SHELL_PREFIX', 'CLAUDE_CODE_USE_POWERSHELL_TOOL', 'CLAUDE_CODE_TMPDIR',
  'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', 'CLAUDE_CODE_DISABLE_AUTO_MEMORY', 'CLAUDE_CODE_DISABLE_CLAUDE_MDS',
  'CLAUDE_CODE_DISABLE_BACKGROUND_TASKS', 'CLAUDE_CODE_DISABLE_CRON', 'CLAUDE_CODE_DISABLE_FAST_MODE', 'CLAUDE_CODE_DISABLE_FILE_CHECKPOINTING',
  'CLAUDE_CODE_DISABLE_THINKING', 'CLAUDE_CODE_DISABLE_ADAPTIVE_THINKING', 'CLAUDE_CODE_DISABLE_WEB_FETCH', 'CLAUDE_CODE_DISABLE_1M_CONTEXT',
  'CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS', 'CLAUDE_CODE_DISABLE_ATTACHMENTS', 'CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY', 'CLAUDE_CODE_ENABLE_TELEMETRY',
]);

/**
 * Never handed to a claude of the host (bridge/elitra_bridge.py NOT_INHERITED): an MCP server's NO_COLOR=1 / FORCE_COLOR=0 makes
 * Claude draw everything white; a shell's or an agent's own variables do not belong to a new terminal either. Our own ELITRA_TERMHOST_*
 * settings stay with the host.
 */
const NOT_INHERITED = new Set(['NO_COLOR', 'FORCE_COLOR', 'AI_AGENT', 'TRACEPARENT', 'GIT_EDITOR', 'SHELL', 'SHLVL', 'MSYSTEM', 'TERM',
  'PWD', 'OLDPWD', 'EXEPATH', 'WT_SESSION', 'WT_PROFILE_ID', 'TERM_PROGRAM', 'TERM_PROGRAM_VERSION', 'VSCODE_INJECTION']);

/** Environment for a claude process the host spawns: nothing leaks from a parent Claude Code session or from the host itself. */
export function scrubEnv(source) {
  const out = {};
  for (const [k, v] of Object.entries(source)) {
    if (v === undefined) continue;
    const up = k.toUpperCase();
    if (DROP.test(k) && !KEEP.has(up)) continue;
    if (NOT_INHERITED.has(up) || up.startsWith('ELITRA_TERMHOST_')) continue;
    out[k] = v;
  }
  // xterm.js renders 24-bit colour; a ConPTY has no Windows Terminal marker (WT_SESSION) for Claude to detect it by.
  out.COLORTERM = 'truecolor';
  return out;
}
