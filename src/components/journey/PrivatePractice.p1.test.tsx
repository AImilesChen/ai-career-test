import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NewPractice, PracticeEditor } from './PrivatePractice';

const response = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

afterEach(() => vi.restoreAllMocks());

describe('Batch3 P1 private-practice UI repairs', () => {
  it('loads only reusable owner journey targets and submits the selected career or JD target', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => response({ targets: [
        { targetId: 'target_career', targetType: 'career', careerEntryId: 'career_data', roleTitle: 'Data Analyst', companyName: null, version: 1, updatedAt: '2026-07-30T00:00:00.000Z' },
        { targetId: 'target_jd', targetType: 'job', careerEntryId: null, roleTitle: 'Senior Analyst', companyName: 'Acme', version: 2, updatedAt: '2026-07-30T00:00:00.000Z' },
      ] }))
      .mockImplementationOnce(() => response({ error: { code: 'RESOURCE_NOT_FOUND', message: 'fixture stops before navigation' } }, 404));

    render(<NewPractice initialItem="interview_impact" initialVersion={2} />);

    const target = await screen.findByLabelText('Target career or job description');
    expect(within(target).getByRole('option', { name: 'Data Analyst — career target' })).toBeInTheDocument();
    expect(within(target).getByRole('option', { name: 'Senior Analyst at Acme — saved JD' })).toBeInTheDocument();
    fireEvent.change(target, { target: { value: 'target_jd' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create private practice' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[0][0]).toBe('/v1/interview-practices?include=targets');
    expect(JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body))).toEqual({
      targetId: 'target_jd',
      catalogItemId: 'interview_impact',
      catalogItemVersion: 2,
    });
  });

  it('does not prefetch the disabled-by-default public catalog from the private creation page', () => {
    const source = readFileSync(`${process.cwd()}/src/components/journey/PrivatePractice.tsx`, 'utf8');
    expect(source).toContain('<Link className="btn btn-secondary" prefetch={false} href="/interview-prep">Choose from catalog</Link>');
  });

  it.each([
    ['FEATURE_NOT_INCLUDED', 'Resume Direction Pack is required for private interview practice.', 'View Resume Direction Pack', '/pricing'],
    ['ACTIVE_PLAN_REQUIRED', 'Your Resume Direction Pack is already available. Start or resume its included 90-day Career Growth plan—do not purchase it again.', 'Open Career Growth', '/growth'],
  ] as const)('gives a package-specific recovery path for %s without telling an existing owner to repurchase', async (code, message, linkName, href) => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => response({ error: { code, message: code } }, 403));
    render(<NewPractice initialItem="interview_impact" initialVersion={2} />);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: linkName })).toHaveAttribute('href', href);
  });

  it('keeps a dedicated save-status rail visible without replacing the editor controls', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => response({
      practice: { id: 'practice_1', targetId: 'target_job', catalogItemId: 'interview_impact', catalogItemVersion: 1, status: 'active', version: 1, answer: '', reflection: '', createdAt: '2026-07-30T00:00:00Z', updatedAt: '2026-07-30T00:00:00Z' },
      versions: [{ version: 1, createdAt: '2026-07-30T00:00:00Z' }],
    }));

    render(<PracticeEditor practiceId="practice_1" />);

    await screen.findByRole('heading', { name: 'Build one structured answer.' });
    const status = screen.getByRole('status');
    expect(status).toHaveClass('practice-save-state', 'practice-save-state-sticky');
    expect(screen.getByLabelText(/Your answer/)).toBeVisible();
    expect(screen.getByLabelText(/Private reflection/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save' })).toBeVisible();
  });
});
