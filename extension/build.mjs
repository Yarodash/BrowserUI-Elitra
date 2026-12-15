// Bundles extension/src/ into extension/content.js (npm run build:ext). The result is committed: Chrome loads the folder as it is.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
await build({
  entryPoints: [at('src/main.js')],
  outfile: at('content.js'),
  bundle: true,
  format: 'iife',
  target: 'chrome135',
  charset: 'utf8',
  legalComments: 'none',
  banner: { js: '// Built from extension/src/ by `npm run build:ext`: edit the sources, not this file.' },
  logLevel: 'warning',
});
