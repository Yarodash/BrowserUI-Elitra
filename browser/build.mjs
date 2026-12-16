// Bundles browser/entry.jsx (React + components) into browser/dist/ui.js as an IIFE that sets `ElitraUI`.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
try {
  const res = await build({
    entryPoints: [join(here, 'entry.jsx')],
    outfile: join(here, 'dist', 'ui.js'),
    write: false,  // written below via temp file + rename: build.py never reads a half-written bundle
    bundle: true,
    format: 'iife',
    globalName: 'ElitraUI',
    jsx: 'automatic',
    minify: true,
    target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
  });
  const out = join(here, 'dist', 'ui.js');
  const tmp = out + '.tmp' + process.pid;
  mkdirSync(join(here, 'dist'), { recursive: true });
  writeFileSync(tmp, res.outputFiles[0].contents);
  for (let i = 0; ; i++) {  // Windows refuses to replace a file that is open at that moment: retry
    try { renameSync(tmp, out); break; } catch (e) { if (i >= 20) throw e; await new Promise((r) => setTimeout(r, 100)); }
  }
} catch (e) {
  for (const err of e.errors || []) {
    const loc = err.location ? `${err.location.file}:${err.location.line}:${err.location.column}: ` : '';
    console.error(loc + err.text);
  }
  if (!e.errors) console.error(String(e));
  process.exit(1);
}
