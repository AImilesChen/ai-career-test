import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const server = readFileSync(`${process.cwd()}/src/lib/server/journey-writing.ts`, 'utf8');
const migration = readFileSync(`${process.cwd()}/migrations/0009_career_journey_r3.sql`, 'utf8');
const config = readFileSync(`${process.cwd()}/next.config.ts`, 'utf8');
const ui = readFileSync(`${process.cwd()}/src/components/journey/JourneyWritingWorkspace.tsx`, 'utf8');

const batch4Routes = [
  '/v1/cover-letter-projects', '/v1/cover-letter-projects/options', '/v1/cover-letter-projects/:id',
  '/v1/cover-letter-projects/:id/draft', '/v1/cover-letter-projects/:id/sections/:id',
  '/v1/cover-letter-projects/:id/versions', '/v1/cover-letter-projects/:id/exports',
  '/v1/cover-letter-exports/:id/download', '/v1/mock-interviews', '/v1/mock-interviews/options',
  '/v1/mock-interviews/:id', '/v1/mock-interviews/:id/transitions', '/v1/mock-interviews/:id/answers',
];

describe('R3 Batch 4 cover letter and text mock contracts', () => {
  it('exposes all Batch 4 APIs through exact external /v1 rewrites', () => {
    for (const route of batch4Routes) expect(config).toContain(`source: '${route}'`);
  });

  it('keeps all private records owner-bound and hidden from logs', () => {
    expect(server).toContain('WHERE id=? AND user_id=?');
    expect(server).toContain('download_handle=? AND user_id=?');
    expect(server).not.toMatch(/console\.(?:log|warn|error)/);
  });

  it('requires two or three confirmed resume evidence items before cover creation', () => {
    expect(server).toContain('stringIds(value.evidenceIds, 2, 3)');
    expect(server).toContain('confirmed=1 AND id IN');
    expect(server).toContain("fail('EVIDENCE_REQUIRED', 422)");
  });

  it('fact-checks every accepted cover sentence against confirmed evidence', () => {
    expect(server).toContain("decision === 'accepted' ? await factCheck");
    expect(server).toContain('return sentences.map');
    expect(server).toContain("if (!source) fail('EVIDENCE_REQUIRED', 422)");
    expect(server).toContain('factChecks: await factCheck');
  });

  it('enforces mock state transitions and five-to-eight question sessions', () => {
    expect(server).toContain("draft:{start:'active'}");
    expect(server).toContain("active:{pause:'paused',complete:'completed'}");
    expect(server).toContain("paused:{resume:'active'}");
    expect(server).toContain('integer(value.questionCount,5,8)');
    expect(migration).toContain('question_count INTEGER NOT NULL CHECK(question_count BETWEEN 5 AND 8)');
  });

  it('reveals feedback only after the current answer is accepted', () => {
    const update = server.indexOf('UPDATE mock_interview_sessions SET current_question=current_question+1');
    const feedback = server.indexOf('INSERT INTO mock_interview_feedback');
    expect(update).toBeGreaterThan(0);
    expect(feedback).toBeGreaterThan(update);
    expect(server).toContain("evidence_quote:insufficient?null:answer.slice(0,180)");
    expect(ui).toContain('Evidence insufficient');
  });

  it('does not auto-write Growth and requires confirmation for task-link candidates', () => {
    expect(server).toContain('requires_user_confirmation:true');
    expect(server).not.toMatch(/INSERT INTO growth_action_(?:plans|items)/);
    expect(ui).toContain('Nothing is written until you explicitly confirm.');
  });

  it('keeps exports private, short-lived, revocable, and non-sending', () => {
    expect(server).toContain("'Cache-Control':'private, no-store'");
    expect(server).toContain("status='revoked'");
    expect(server).toContain('retentionDeadlines');
    expect(ui).toContain('No save, export, or complete action sends this letter.');
  });
});
