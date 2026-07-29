import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { validateCatalogImport, type CatalogKind } from '../src/lib/journey-catalog.ts';

const [kind, inputPath] = process.argv.slice(2);
if (!['career', 'interview'].includes(kind || '') || !inputPath) {
  console.error('Usage: npm run validate:catalog -- <career|interview> <catalog.json>');
  process.exit(2);
}

const raw = JSON.parse(await readFile(resolve(inputPath), 'utf8')) as unknown;
const records = Array.isArray(raw)
  ? raw
  : raw && typeof raw === 'object' && Array.isArray((raw as { records?: unknown[] }).records)
    ? (raw as { records: unknown[] }).records
    : null;
if (!records) {
  console.error('Catalog input must be an array or an object with a records array.');
  process.exit(2);
}

const result = validateCatalogImport(kind as CatalogKind, records);
if (!result.valid) {
  for (const error of result.errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log(`Validated ${records.length} ${kind} catalog records: source/license/review/version gates passed.`);
