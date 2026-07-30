import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(`${process.cwd()}/migrations/0010_private_practice_target.sql`, 'utf8');

describe('0010 private practice target additive migration', () => {
  it('adds only the journey target reference and preserves existing rows', () => {
    expect(sql).toContain('ALTER TABLE private_interview_practices ADD COLUMN target_id TEXT REFERENCES journey_targets(target_id) ON DELETE SET NULL');
    expect(sql).toContain('CREATE INDEX idx_practice_target');
    expect(sql).toContain('PRAGMA foreign_key_check');
    expect(sql).not.toMatch(/\b(?:DROP|RENAME)\s+(?:TABLE|COLUMN)\b/i);
  });
});
