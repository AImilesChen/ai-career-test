import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  {
    // Effects here synchronize browser/session state and start async API reads.
    // React 19's advisory rule rejects those established synchronization paths.
    rules: { 'react-hooks/set-state-in-effect': 'off' },
  },
  globalIgnores([
    '.next/**',
    '.open-next/**',
    '.wrangler/**',
    'node_modules/**',
    'coverage/**',
    'playwright-report/**',
    'test-results/**',
    'qa-artifacts/**',
    'next-env.d.ts',
  ]),
]);
