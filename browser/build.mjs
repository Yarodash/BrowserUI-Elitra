// Bundles browser/entry.jsx (React + components) into browser/dist/ui.js as an IIFE that sets `ElitraUI`.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
try {
  await build({
    entryPoints: [join(here, 'entry.jsx')],
    outfile: join(here, 'dist', 'ui.js'),
    bundle: true,
    format: 'iife',
    globalName: 'ElitraUI',
    jsx: 'automatic',
    minify: true,
    target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
  });
} catch (e) {
  for (const err of e.errors || []) {
    const loc = err.location ? `${err.location.file}:${err.location.line}:${err.location.column}: ` : '';
    console.error(loc + err.text);
  }
  if (!e.errors) console.error(String(e));
  process.exit(1);
}
