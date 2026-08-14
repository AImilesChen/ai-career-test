import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { DELETE_STALE_TAILORING_GENERATION_REPLAY_SQL } from './resume-tailoring-replay';

function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE resume_idempotency_keys (scope TEXT, key TEXT, status INTEGER, response_json TEXT, PRIMARY KEY (scope, key));
    CREATE TABLE suggestions (id TEXT PRIMARY KEY, analysis_id TEXT NOT NULL);
    CREATE TABLE versions (id TEXT PRIMARY KEY, analysis_id TEXT NOT NULL, status TEXT NOT NULL);
  `);
  return db;
}

const scope = 'resume:tailor-generation:scan-1';
const key = 'single-generation:scan-1';
const response = JSON.stringify({ status: 'ready', suggestions: [{ id: 'sug-1' }, { id: 'sug-2' }], versionId: 'ver-1' });
function seedReplay(db: DatabaseSync) {
  db.prepare('INSERT INTO resume_idempotency_keys (scope, key, status, response_json) VALUES (?, ?, 200, ?)').run(scope, key, response);
}
function invalidate(db: DatabaseSync) {
  return db.prepare(DELETE_STALE_TAILORING_GENERATION_REPLAY_SQL).run(scope, key, 'scan-1', 'scan-1').changes;
}

describe('tailoring generation replay integrity', () => {
  it('invalidates a cached ready response when one referenced suggestion is missing', () => {
    const db = database();
    seedReplay(db);
    db.prepare('INSERT INTO suggestions (id, analysis_id) VALUES (?, ?)').run('sug-1', 'scan-1');
    db.prepare('INSERT INTO versions (id, analysis_id, status) VALUES (?, ?, ?)').run('ver-1', 'scan-1', 'version_ready');
    expect(invalidate(db)).toBe(1);
  });

  it('invalidates a cached ready response when its referenced version is missing or deleted', () => {
    for (const versionStatus of [null, 'deleted'] as const) {
      const db = database();
      seedReplay(db);
      db.prepare('INSERT INTO suggestions (id, analysis_id) VALUES (?, ?), (?, ?)').run('sug-1', 'scan-1', 'sug-2', 'scan-1');
      if (versionStatus) db.prepare('INSERT INTO versions (id, analysis_id, status) VALUES (?, ?, ?)').run('ver-1', 'scan-1', versionStatus);
      expect(invalidate(db)).toBe(1);
    }
  });

  it('keeps a cached ready response when every referenced row still exists', () => {
    const db = database();
    seedReplay(db);
    db.prepare('INSERT INTO suggestions (id, analysis_id) VALUES (?, ?), (?, ?)').run('sug-1', 'scan-1', 'sug-2', 'scan-1');
    db.prepare('INSERT INTO versions (id, analysis_id, status) VALUES (?, ?, ?)').run('ver-1', 'scan-1', 'version_ready');
    expect(invalidate(db)).toBe(0);
  });

  it('invalidates malformed completed JSON before replay and preserves unrelated valid responses', () => {
    const malformed = database();
    malformed.prepare('INSERT INTO resume_idempotency_keys (scope, key, status, response_json) VALUES (?, ?, 200, ?)').run(scope, key, '{not-json');
    expect(invalidate(malformed)).toBe(1);

    const unrelated = database();
    unrelated.prepare('INSERT INTO resume_idempotency_keys (scope, key, status, response_json) VALUES (?, ?, 200, ?)').run(scope, key, JSON.stringify({ status: 'not_started', suggestions: [] }));
    expect(invalidate(unrelated)).toBe(0);
  });
});
