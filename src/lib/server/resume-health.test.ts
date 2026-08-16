import fs from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { buildDeterministicResumeHealthFindings } from './resume-health';
import { generateResumeHealthFindings, redactResumeHealthInput, selectJobRequirementExcerpts, selectResumeHealthExcerpts } from './resume-health-provider';

const environment = { DEEPSEEK_API_KEY: 'test-key', DEEPSEEK_BASE_URL: 'https://api.deepseek.com', DEEPSEEK_MODEL: 'deepseek-v4-pro' };

describe('Resume Health V2 isolated diagnostic contract', () => {
  it('detects only concrete deterministic problems without a JD assumption', () => {
    const findings = buildDeterministicResumeHealthFindings(`EXPERIENCE\n• Built the reporting workflow for finance teams.\n• Built the reporting workflow for finance teams.\nProduct Manager | 2025 - 2023\n[TBD: insert metric here]\nResponsible for various tasks.`);
    expect(findings.map((finding) => finding.code)).toEqual([
      'exact_duplicate_statement', 'reversed_date_range', 'unfinished_placeholder', 'vague_responsibility_statement',
    ]);
    expect(findings.some((finding) => finding.category === 'target_context')).toBe(false);
  });

  it('redacts contact channels before any provider call', () => {
    const value = redactResumeHealthInput('Jane Doe\njane@example.com\n+1 (415) 555-1212\nhttps://linkedin.com/in/jane\n123 Main Street\nBuilt analytics.');
    expect(value).not.toContain('jane@example.com');
    expect(value).not.toContain('555-1212');
    expect(value).not.toContain('linkedin.com');
    expect(value).not.toContain('123 Main Street');
    expect(value).toContain('Built analytics.');
  });

  it('minimizes explicit-AI input to selected resume and requirement excerpts', () => {
    const resume = selectResumeHealthExcerpts('Jane Doe\njane@example.com\nAcme Corporation\n• Built analytics used by 12 finance teams.\nGeneral profile summary without an action.');
    const jd = selectJobRequirementExcerpts('Hiring team contact: hiring@example.com\nRequires SQL and dashboard ownership.\nShort');
    expect(resume).toBe('• Built analytics used by 12 finance teams.');
    expect(resume).not.toContain('Jane Doe');
    expect(resume).not.toContain('Acme Corporation');
    expect(jd).toContain('Requires SQL and dashboard ownership.');
    expect(jd).not.toContain('hiring@example.com');
    expect(jd).not.toContain('Short');
  });

  it('does not accept role-context findings when no JD was supplied', async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(init?.body)).toContain('No target job description was provided');
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ findings: [{ category: 'target_context', severity: 'medium', title: 'Target gap', detail: 'Role context gap.', evidence: ['Built analytics dashboards for finance teams.'] }] }) } }] }), { status: 200 });
    }) as typeof fetch;
    await expect(generateResumeHealthFindings('Built analytics dashboards for finance teams.', '', environment, fetcher)).resolves.toEqual([]);
  });

  it('rejects AI findings whose evidence is not an exact supplied quote', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ findings: [{ category: 'clarity', severity: 'medium', title: 'Unsupported', detail: 'Not grounded.', evidence: ['Managed a team of 20.'] }] }) } }] }), { status: 200 })) as typeof fetch;
    await expect(generateResumeHealthFindings('Built analytics dashboards for finance teams.', '', environment, fetcher)).rejects.toThrow('resume_health_ai_invalid_response');
  });

  it('keeps schema, routes, quota, and canonical deletion isolated', () => {
    const migration = fs.readFileSync('migrations/0030_resume_health_v2.sql', 'utf8');
    const service = fs.readFileSync('src/lib/server/resume-health.ts', 'utf8');
    const canonical = fs.readFileSync('src/lib/server/resume.ts', 'utf8');
    const route = fs.readFileSync('src/app/v1/resume/scans/[id]/health/route.ts', 'utf8');
    const alias = fs.readFileSync('src/app/api/v1/resume/scans/[id]/health/route.ts', 'utf8');
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS resume_health_runs');
    expect(migration).toContain('context_checksum TEXT NOT NULL');
    expect(migration).toContain('lease_token TEXT NOT NULL');
    expect(migration).toContain("'not_requested'");
    expect(migration).toContain("NEW.status = 'deleted'");
    expect(migration).toContain('DELETE FROM resume_health_runs');
    expect(service).toContain("Date.now() - 120_000");
    expect(service).toContain('contextChecksum');
    expect(service).toContain("body.ai === true");
    expect(service).toContain('health_lease');
    expect(service).toContain("lease_token = ? AND source_checksum = ? AND context_checksum = ?");
    expect(service).toContain('resume_health_ai_rate_limited');
    expect(service).not.toContain('withResumeScanAllowance');
    expect(service).not.toMatch(/tailoring_used\s*=|ats_scans_used\s*=/);
    expect(route).toContain('createResumeHealth');
    expect(alias).toContain("@/app/v1/resume/scans/[id]/health/route");
    expect(canonical).not.toContain('resume_health_');
  });
});
