// Bundle only the document parsers, scoring functions and PDF renderer.
// No auth, storage bindings, model providers or raw documents in this asset.
import { build } from 'esbuild';
const result = await build({
  entryPoints: ['src/components/builder/builder.worker.ts'],
  outfile: 'public/resume-engine.js',
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
  metafile: true,
  external: ['node:module', 'node:fs', 'node:path', 'node:url', 'node:fs/promises', 'node:crypto'],
});
for (const name of Object.keys(result.metafile.inputs)) {
  if (/server\/(env|session|report-provider|resume-polish|stripe)\.ts$/.test(name))
    throw Error('Unexpected server dependency: ' + name);
}
