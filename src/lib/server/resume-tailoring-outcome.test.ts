import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { noRewriteOutcomeFor, RECORD_TAILORING_OUTCOME_SQL, TAILORING_POLICY_VERSION, tailoringOutcomeFor, tailoringStatusFor } from './resume-tailoring-outcome';

function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE analyses (id TEXT PRIMARY KEY, status TEXT NOT NULL, diagnostic_json TEXT, updated_at TEXT);
    CREATE TABLE job_descriptions (id TEXT PRIMARY KEY, scan_id TEXT NOT NULL, normalized_hash TEXT NOT NULL);
    CREATE TABLE suggestions (id TEXT PRIMARY KEY, analysis_id TEXT NOT NULL);
    CREATE TABLE versions (id TEXT PRIMARY KEY, analysis_id TEXT NOT NULL, status TEXT NOT NULL);
    INSERT INTO analyses VALUES ('scan-1', 'jd_mapped_result', '{}', 'before');
    INSERT INTO job_descriptions VALUES ('jd-1', 'scan-1', 'hash-a');
  `);
  return db;
}

function record(db: DatabaseSync, outcome: 'needs_more_detail' | 'already_matched', hash: string) {
  return db.prepare(RECORD_TAILORING_OUTCOME_SQL).run(outcome, hash, TAILORING_POLICY_VERSION, 'after', 'scan-1', 'scan-1', hash, 'scan-1', 'scan-1').changes;
}

function diagnostic(db: DatabaseSync) {
  return db.prepare("SELECT diagnostic_json FROM analyses WHERE id = 'scan-1'").get() as { diagnostic_json: string };
}

describe('durable tailoring no-rewrite outcomes', () => {
  it('records and restores only an outcome bound to the current JD hash', () => {
    const db = database();
    expect(record(db, 'already_matched', 'hash-a')).toBe(1);
    expect(tailoringOutcomeFor(diagnostic(db).diagnostic_json, 'hash-a')).toBe('already_matched');
    expect(tailoringOutcomeFor(diagnostic(db).diagnostic_json, 'hash-b')).toBeUndefined();
    db.close();
  });

  it('ignores a legacy empty outcome produced by an older tailoring policy', () => {
    expect(tailoringOutcomeFor(JSON.stringify({ tailoringOutcome: 'needs_more_detail', tailoringJdHash: 'hash-a' }), 'hash-a')).toBeUndefined();
  });

  it('records nothing when the JD is replaced while generation is in flight', () => {
    const db = database();
    db.prepare("UPDATE job_descriptions SET normalized_hash = 'hash-b' WHERE scan_id = 'scan-1'").run();
    expect(record(db, 'needs_more_detail', 'hash-a')).toBe(0);
    expect(tailoringOutcomeFor(diagnostic(db).diagnostic_json, 'hash-b')).toBeUndefined();
    db.close();
  });

  it('does not overwrite a saved suggestion or live version result', () => {
    for (const blocker of ['suggestion', 'version'] as const) {
      const db = database();
      if (blocker === 'suggestion') db.prepare("INSERT INTO suggestions VALUES ('sug-1', 'scan-1')").run();
      else db.prepare("INSERT INTO versions VALUES ('ver-1', 'scan-1', 'version_ready')").run();
      expect(record(db, 'needs_more_detail', 'hash-a')).toBe(0);
      db.close();
    }
  });

  it('keeps a completed outcome visible after quota is exhausted elsewhere', () => {
    expect(tailoringStatusFor(false, 'needs_more_detail', 3)).toBe('not_started');
    expect(tailoringStatusFor(false, undefined, 3)).toBe('quota_exhausted');
    expect(tailoringStatusFor(true, undefined, 3)).toBe('ready');
  });

  it('does not claim already matched when unsupported requirements were filtered from display cards', () => {
    expect(noRewriteOutcomeFor(1)).toBe('needs_more_detail');
    expect(noRewriteOutcomeFor(0)).toBe('already_matched');
  });
});