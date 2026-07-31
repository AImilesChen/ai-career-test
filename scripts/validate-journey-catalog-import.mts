import { readdir, readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { catalogLaunchDecision, validateCatalogImport, type CatalogKind } from '../src/lib/journey-catalog.ts';

const [kind, inputPath] = process.argv.slice(2);
if (!['career', 'interview'].includes(kind || '') || !inputPath) {
  console.error('Usage: npm run validate:catalog -- <career|interview> <catalog.json|directory>');
  process.exit(2);
}

async function load(pathname: string): Promise<unknown[] | null> {
  const full = resolve(pathname);
  if ((await stat(full)).isDirectory()) {
    const files = (await readdir(full)).filter((file) => file.endsWith('.json') && file !== 'manifest.json').sort();
    return Promise.all(files.map(async (file) => JSON.parse(await readFile(resolve(full, file), 'utf8')) as unknown));
  }
  const raw = JSON.parse(await readFile(full, 'utf8')) as unknown;
  return Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { records?: unknown[] }).records)
      ? (raw as { records: unknown[] }).records
      : null;
}

const records = await load(inputPath);
if (!records) {
  console.error('Catalog input must be a directory of entry JSON files, an array, or an object with a records array.');
  process.exit(2);
}

const catalogKind = kind as CatalogKind;
const result = validateCatalogImport(catalogKind, records);
const groupKey = catalogKind === 'career' ? 'family' : 'interviewType';
const groupCount = new Set(records.map((record) => record && typeof record === 'object' ? String((record as Record<string, unknown>)[groupKey] || '') : '')).size;
const launch = catalogLaunchDecision(catalogKind, records.length, groupCount);
if (!result.valid || !launch.ready) {
  for (const error of result.errors) console.error(`- ${error}`);
  if (!launch.ready) console.error(`- launch threshold not met: ${records.length}/${launch.minimumEntries} entries, ${groupCount}/${launch.minimumGroups} groups`);
  process.exit(1);
}
console.log(`Validated ${records.length} ${kind} catalog records across ${groupCount} groups: source/license/review/version and launch gates passed.`);
