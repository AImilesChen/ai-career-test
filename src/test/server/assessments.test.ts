import { DatabaseSync } from 'node:sqlite';
import { describe, it, expect } from 'vitest';
import { score, choices } from '@/lib/questions';
import { CLAIM_ANONYMOUS_ASSESSMENTS_SQL } from '@/lib/server/assessments';

describe('assessment ownership', () => {
  it('claims only unowned assessments from the verified anonymous session', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE assessments(id TEXT PRIMARY KEY, session_id TEXT NOT NULL, user_id TEXT, updated_at TEXT NOT NULL)');
    db.prepare('INSERT INTO assessments VALUES (?,?,?,?)').run('claim-me', 'anon-1', null, 'old');
    db.prepare('INSERT INTO assessments VALUES (?,?,?,?)').run('other-session', 'anon-2', null, 'old');
    db.prepare('INSERT INTO assessments VALUES (?,?,?,?)').run('already-owned', 'anon-1', 'user-other', 'old');

    expect(db.prepare(CLAIM_ANONYMOUS_ASSESSMENTS_SQL).run('user-1', 'now', 'anon-1').changes).toBe(1);
    expect(db.prepare('SELECT user_id FROM assessments WHERE id=?').get('claim-me')).toEqual({ user_id: 'user-1' });
    expect(db.prepare('SELECT user_id FROM assessments WHERE id=?').get('other-session')).toEqual({ user_id: null });
    expect(db.prepare('SELECT user_id FROM assessments WHERE id=?').get('already-owned')).toEqual({ user_id: 'user-other' });
    db.close();
  });
});

describe('assessment scoring', () => {
  it('scores all 40 questions', () => {
    const answers: Record<number, number> = {};
    for (let i = 1; i <= 40; i++) answers[i] = 3;
    const result = score(answers);
    expect(Object.keys(result.totals)).toHaveLength(4);
    expect(['interests', 'personality', 'values', 'skills']).toContain(result.strongest);
    expect(result.matches.length).toBeGreaterThan(0);
  });

  it('respects valid choice range', () => {
    expect(choices.map((c) => c.value)).toEqual([1, 2, 3, 4, 5]);
  });
});

import { serializeAnswers, deserializeAnswers } from '@/lib/server/assessments';

describe('answer serialization', () => {
  it('roundtrips', () => {
    const answers = { 1: 2, 5: 4 };
    const json = serializeAnswers(answers);
    expect(deserializeAnswers(json)).toEqual(answers);
  });
});
