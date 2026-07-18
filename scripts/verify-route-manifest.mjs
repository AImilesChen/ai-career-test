#!/usr/bin/env node
// Verifies that every internal /api/v1/* route is exposed as an external /v1/* rewrite
// and that next.config.ts does not declare a rewrite for a non-existent internal route.
// This gate fails if the API contract diverges in either direction.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

async function collectRouteFiles(dir, prefix = '') {
  const entries = [];
  const items = await readdir(dir, { withFileTypes: true });
  for (const item of items) {
    const path = join(dir, item.name);
    if (item.isDirectory()) {
      entries.push(...(await collectRouteFiles(path, `${prefix}/${item.name}`)));
    } else if (item.name === 'route.ts') {
      entries.push(prefix || '/');
    }
  }
  return entries;
}

function routeExternalPath(internalPath) {
  // internalPath looks like /api/v1/assessments/[id]/entitlement
  // Strip optional route groups, then collapse dynamic segments to :id placeholders.
  const stripped = internalPath
    .replace(/^\//, '')
    .replace(/\/\(.*?\)/g, '')
    .split('/')
    .filter(Boolean);
  const external = stripped.map((s) =>
    s.startsWith('[') && s.endsWith(']') ? ':id' : s,
  );
  // Drop the api/v1 prefix and build the external contract path.
  return '/v1/' + external.slice(2).join('/');
}

async function extractRewriteSources(configPath) {
  const content = await readFile(configPath, 'utf8');
  // Find all rewrites inside the async rewrites() array.
  const sources = new Set();
  const rewritesSection = content.match(/async\s+rewrites\s*\(\)\s*\{[\s\S]*?\n\s*\]/);
  if (!rewritesSection) {
    throw new Error('Could not locate rewrites() in next.config.ts');
  }
  const matches = rewritesSection[0].matchAll(/source:\s*['"]([^'"]+)['"]/g);
  for (const m of matches) {
    sources.add(m[1]);
  }
  return sources;
}

async function main() {
  const routesRoot = join(process.cwd(), 'src', 'app', 'api', 'v1');
  const internal = await collectRouteFiles(routesRoot, '/api/v1');
  const expectedExternal = new Set(internal.map(routeExternalPath));

  const declaredSources = await extractRewriteSources(join(process.cwd(), 'next.config.ts'));

  const missingFromConfig = [];
  for (const expected of expectedExternal) {
    if (!declaredSources.has(expected)) {
      missingFromConfig.push(expected);
    }
  }
  if (missingFromConfig.length) {
    console.error('Route contract mismatch: internal routes missing rewrite in next.config.ts:', missingFromConfig);
    process.exit(1);
  }

  const orphanedSources = [];
  for (const source of declaredSources) {
    if (!expectedExternal.has(source)) {
      orphanedSources.push(source);
    }
  }
  if (orphanedSources.length) {
    console.error('Route contract mismatch: next.config.ts rewrites routes with no internal handler:', orphanedSources);
    process.exit(1);
  }

  console.log(`Route contract OK: ${expectedExternal.size} external routes verified (${internal.length} internal routes).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
