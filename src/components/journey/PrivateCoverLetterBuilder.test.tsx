import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoverLetterEditor, CoverLetterProjectList, NewCoverLetterProject } from './PrivateCoverLetterBuilder';

const json = (body: unknown, status = 200, etag?: string) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...(etag ? { ETag: etag } : {}) } }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Batch5 private Cover Letter UI', () => {
  it('requires a confirmed resume and at least two confirmed evidence facts before generation', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({
      resumeVersions: [{ id: 'resume_1', title: 'Confirmed Product Resume', version: 2, evidence: [
        { id: 'fact_1', factText: 'Led a confirmed launch', confirmed: true },
        { id: 'fact_2', factText: 'Improved conversion by 12%', confirmed: true },
        { id: 'fact_3', factText: 'Managed a five-person team', confirmed: true },
      ] }],
      targets: [{ targetId: 'target_1', roleTitle: 'Product Manager', companyName: 'Acme', version: 1 }],
    }));
    render(<NewCoverLetterProject />);
    const resume = await screen.findByLabelText('Confirmed resume version');
    expect(within(resume).getByRole('option', { name: 'Confirmed Product Resume · version 2' })).toBeInTheDocument();
    fireEvent.change(resume, { target: { value: 'resume_1' } });
    fireEvent.change(screen.getByLabelText('Target job with JD'), { target: { value: 'target_1' } });
    fireEvent.click(screen.getByLabelText('Led a confirmed launch'));
    expect(screen.getByText('1/3 selected; minimum 2.')).toBeVisible();
    fireEvent.click(screen.getByLabelText('Improved conversion by 12%'));
    expect(screen.getByText('2/3 selected; minimum 2.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Create private draft' })).toBeEnabled();
    expect(screen.getByText(/Resume and JD text are not sent to external AI/i)).toBeVisible();
  });

  it('shows separate preparation progress and sends each missing prerequisite to a precise return path', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({ resumeVersions: [], targets: [] }));
    render(<NewCoverLetterProject />);

    expect(await screen.findByRole('heading', { name: 'Prepare two things before drafting.' })).toBeInTheDocument();
    expect(screen.getByText('Resume facts 0/2')).toBeVisible();
    expect(screen.getByText('Target job 0/1')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Create confirmed resume version' })).toHaveAttribute('href', '/workspace/resumes?returnTo=%2Fworkspace%2Fcover-letters%2Fnew');
    expect(screen.getByRole('link', { name: 'Find and save a job with its description' })).toHaveAttribute('href', '/workspace?tab=jobs&returnTo=%2Fworkspace%2Fcover-letters%2Fnew');
    expect(screen.getByText('Role-specific opening')).toBeVisible();
    expect(screen.getByText('Evidence-backed body paragraphs')).toBeVisible();
    expect(screen.getByText('Editable private PDF draft')).toBeVisible();
  });

  it('renders paragraph-level lineage and fences draft saves with CSRF, ETag, and idempotency', async () => {
    Object.defineProperty(document, 'cookie', { configurable: true, get: () => '__aict_csrf=csrf-token' });
    const project = {
      project: { id: 'cover_1', title: 'Acme Product Manager', tone: 'professional', lengthCode: 'standard', status: 'draft', version: 3, updatedAt: '2026-07-30T00:00:00Z' },
      target: { id: 'target_1', roleTitle: 'Product Manager', companyName: 'Acme' },
      evidence: [{ id: 'fact_1', factText: 'Led a confirmed launch', confirmed: true }],
      sections: [{ id: 'section_1', position: 0, sectionText: 'I am applying for the role.', evidenceIds: ['fact_1'], decision: 'accepted', version: 1 }],
      suggestions: [{ id: 'suggestion_1', sectionId: 'section_1', suggestionText: 'I am applying for the role.', evidenceIds: ['fact_1'], decision: 'accepted', version: 1, etag: '"suggestion:suggestion_1:1"' }],
      versions: [], exports: [], etag: '"cover:cover_1:3"',
    };
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => json(project, 200, '"cover:cover_1:3"'))
      .mockImplementationOnce(() => json({ saved: true }))
      .mockImplementationOnce(() => json({ ...project, project: { ...project.project, version: 4 }, etag: '"cover:cover_1:4"' }, 200, '"cover:cover_1:4"'));
    render(<CoverLetterEditor projectId="cover_1" />);
    expect(await screen.findByText('Led a confirmed launch')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Paragraph 1'), { target: { value: 'Edited evidence-backed opening.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save edits' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const request = fetchMock.mock.calls[1][1] as RequestInit;
    expect(request.method).toBe('POST');
    expect(request.headers).toMatchObject({ 'X-CSRF-Token': 'csrf-token', 'If-Match': '"cover:cover_1:3"' });
    expect((request.headers as Record<string, string>)['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it('turns an empty list into a clear private drafting next step', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({ projects: [] }));
    render(<CoverLetterProjectList />);

    const empty = await screen.findByRole('status', { name: 'No cover letters yet' });
    expect(within(empty).getByText(/role-specific draft from confirmed resume facts and a saved job description/i)).toBeInTheDocument();
    expect(within(empty).getByText(/two confirmed facts/i)).toBeInTheDocument();
    expect(within(empty).getByRole('link', { name: 'Prepare a cover letter' })).toHaveAttribute('href', '/workspace/cover-letters/new');
  });

  it('lets the user retry a temporary load failure without leaving the workspace', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: { code: 'TEMPORARILY_UNAVAILABLE', message: 'Temporary service issue.' } }), headers: new Headers() })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ projects: [] }), headers: new Headers() });
    vi.stubGlobal('fetch', fetchMock);

    render(<CoverLetterProjectList />);
    expect(await screen.findByRole('heading', { name: 'Cover Letters are unavailable.' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading Cover Letters' }));
    expect(await screen.findByRole('heading', { name: 'No cover letters yet' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
