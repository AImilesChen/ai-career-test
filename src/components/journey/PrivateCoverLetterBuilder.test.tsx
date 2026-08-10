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
    expect(screen.getByRole('heading', { name: 'Your sources are ready.' })).toBeVisible();
    const sources = screen.getByRole('region', { name: 'Selected sources' });
    expect(within(sources).getByText('Confirmed Product Resume · version 2')).toBeVisible();
    expect(within(sources).getByText('Product Manager at Acme')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Create private cover letter' })).toBeEnabled();
    expect(screen.getByText(/Resume and JD text are not sent to external AI/i)).toBeVisible();
  });

  it('shows the complete blocked task and sends each missing prerequisite to a precise return path', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({ resumeVersions: [], targets: [] }));
    render(<NewCoverLetterProject />);

    expect(await screen.findByRole('heading', { name: 'Prepare your resume facts and target job.' })).toBeInTheDocument();
    expect(screen.getByText('0 of 2 requirements ready')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Prepare resume facts' })).toHaveAttribute('href', '/workspace/resumes?returnTo=%2Fworkspace%2Fcover-letters%2Fnew');
    expect(screen.getByRole('link', { name: 'Add target job' })).toHaveAttribute('href', '/workspace?tab=jobs&returnTo=%2Fworkspace%2Fcover-letters%2Fnew');
    expect(screen.queryByRole('button', { name: 'Create private cover letter' })).not.toBeInTheDocument();
    expect(screen.getByText('Prepare your resume facts and add one target job to continue.')).toBeVisible();
    expect(screen.getByText('After saving a job, use Continue to Cover Letter to return here.')).toBeVisible();
    expect(screen.getByText('Resume facts provide the evidence. The job description provides the role context.')).toBeVisible();
    expect(screen.getByText('Role-specific opening')).toBeVisible();
    expect(screen.getByText('Evidence-backed body paragraphs')).toBeVisible();
    expect(screen.getByText('Editable draft with private PDF export')).toBeVisible();
  });

  it('focuses the only missing prerequisite and shows the selected ready source', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({
      resumeVersions: [{ id: 'resume_1', title: 'Confirmed Product Resume', version: 2, evidence: [
        { id: 'fact_1', factText: 'Led a confirmed launch', confirmed: true },
        { id: 'fact_2', factText: 'Improved conversion by 12%', confirmed: true },
      ] }],
      targets: [],
    }));
    render(<NewCoverLetterProject />);

    expect(await screen.findByRole('heading', { name: 'One step left: add a target job.' })).toBeVisible();
    expect(screen.getByText('1 of 2 requirements ready')).toBeVisible();
    const resumeCard = screen.getByRole('article', { name: 'Resume facts ready' });
    expect(within(resumeCard).getByText('Ready')).toBeVisible();
    expect(within(resumeCard).getByText('Confirmed Product Resume · version 2')).toBeVisible();
    const targetCard = screen.getByRole('article', { name: 'Target job required' });
    expect(within(targetCard).getByText('Required')).toBeVisible();
    expect(within(targetCard).queryByRole('link', { name: 'Add target job' })).not.toBeInTheDocument();
    const primaryAction = screen.getByRole('link', { name: 'Add target job' });
    expect(primaryAction).toHaveAttribute('href', '/workspace?tab=jobs&returnTo=%2Fworkspace%2Fcover-letters%2Fnew');
    expect(screen.queryByRole('button', { name: 'Create private cover letter' })).not.toBeInTheDocument();
    expect(screen.getByText('Your resume facts are ready. Add a target job to continue.')).toBeVisible();
    expect(screen.getByText('Add the job title, company, and full job description.')).toBeVisible();
    expect(screen.getByText('Add and save a target job. You’ll return here to create your cover letter.')).toBeVisible();
  });

  it('uses one page-level resume action when the target job is already ready', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({
      resumeVersions: [],
      targets: [{ targetId: 'target_1', roleTitle: 'Product Manager', companyName: 'Acme', version: 1 }],
    }));
    render(<NewCoverLetterProject />);

    expect(await screen.findByRole('heading', { name: 'One step left: prepare your resume facts.' })).toBeVisible();
    const targetCard = screen.getByRole('article', { name: 'Target job ready' });
    expect(within(targetCard).getByText('Product Manager at Acme')).toBeVisible();
    const resumeCard = screen.getByRole('article', { name: 'Resume facts required' });
    expect(within(resumeCard).queryByRole('link', { name: 'Prepare resume facts' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Prepare resume facts' })).toHaveAttribute('href', '/workspace/resumes?returnTo=%2Fworkspace%2Fcover-letters%2Fnew');
    expect(screen.queryByRole('button', { name: 'Create private cover letter' })).not.toBeInTheDocument();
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

  it('turns an empty list into one task-focused preparation path', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => json({ projects: [] }))
      .mockImplementationOnce(() => json({ resumeVersions: [], targets: [] }));
    render(<CoverLetterProjectList />);

    const empty = await screen.findByRole('status', { name: 'No cover letters yet' });
    expect(screen.queryByRole('link', { name: 'New cover letter' })).not.toBeInTheDocument();
    expect(within(empty).getByRole('link', { name: 'Complete your sources' })).toHaveAttribute('href', '#cover-letter-readiness');
    expect(within(empty).getByText('3 requirements still need attention.')).toBeVisible();

    const requirements = within(empty).getByRole('complementary', { name: 'Your sources' });
    expect(within(requirements).getAllByRole('listitem')).toHaveLength(3);
    expect(within(requirements).getByText('0 of 3 requirements ready')).toBeVisible();
    expect(within(requirements).getByRole('link', { name: 'Create a resume version' })).toHaveAttribute('href', '/workspace/resumes?returnTo=%2Fworkspace%2Fcover-letters%2Fnew');
    expect(within(requirements).getByRole('link', { name: 'Confirm resume facts' })).toHaveAttribute('href', '/workspace/resumes?returnTo=%2Fworkspace%2Fcover-letters%2Fnew');
    expect(within(requirements).getByRole('link', { name: 'Save a target job' })).toHaveAttribute('href', '/workspace?tab=jobs&returnTo=%2Fworkspace%2Fcover-letters%2Fnew');

    const steps = screen.getByRole('region', { name: 'How cover letters are created' });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(3);
    expect(within(steps).getByText('Select sources')).toBeVisible();
    expect(within(steps).getByText('Create a grounded draft')).toBeVisible();
    expect(within(steps).getByText('Review and export')).toBeVisible();

    const outline = screen.getByRole('region', { name: 'Cover letter outline' });
    for (const heading of ['Opening', 'Relevant evidence', 'Role fit', 'Closing']) expect(within(outline).getByText(heading)).toBeVisible();

    expect(screen.getAllByText('Nothing is sent to employers automatically.')).toHaveLength(1);
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/v1/cover-letter-projects', '/v1/cover-letter-projects?include=options']);
  });

  it('shows real readiness and enables creation only when all three source requirements are ready', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => json({ projects: [] }))
      .mockImplementationOnce(() => json({
        resumeVersions: [{ id: 'resume_1', title: 'Product Resume', version: 4, evidence: [
          { id: 'fact_1', factText: 'Led a launch', confirmed: true },
          { id: 'fact_2', factText: 'Improved activation', confirmed: true },
        ] }],
        targets: [{ targetId: 'target_1', roleTitle: 'Product Manager', companyName: 'Acme', version: 2 }],
      }));
    render(<CoverLetterProjectList />);

    const empty = await screen.findByRole('status', { name: 'No cover letters yet' });
    expect(within(empty).getByText('Ready to create')).toBeVisible();
    expect(within(empty).getByRole('link', { name: 'Create a cover letter' })).toHaveAttribute('href', '/workspace/cover-letters/new');
    expect(within(empty).getByText('Product Resume · version 4')).toBeVisible();
    expect(within(empty).getByText('2 confirmed facts')).toBeVisible();
    expect(within(empty).getByText('Product Manager at Acme')).toBeVisible();
  });

  it('shows job and resume context on existing cover letter cards', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => json({ projects: [{
      id: 'cover_1', title: 'Acme application', tone: 'professional', lengthCode: 'standard', status: 'draft', version: 2,
      resumeTitle: 'Product Resume', resumeVersion: 4, roleTitle: 'Product Manager', companyName: 'Acme', updatedAt: '2026-08-10T12:00:00.000Z',
    }] }));
    render(<CoverLetterProjectList />);

    const card = await screen.findByRole('article', { name: 'Acme application' });
    expect(within(card).getByText('Product Manager at Acme')).toBeVisible();
    expect(within(card).getByText('Product Resume · version 4')).toBeVisible();
    expect(within(card).getByRole('link', { name: 'Continue editing' })).toHaveAttribute('href', '/workspace/cover-letters/cover_1');
  });

  it('lets the user retry a temporary load failure without leaving the workspace', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: { code: 'TEMPORARILY_UNAVAILABLE', message: 'Temporary service issue.' } }), headers: new Headers() })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ projects: [] }), headers: new Headers() })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ resumeVersions: [], targets: [] }), headers: new Headers() });
    vi.stubGlobal('fetch', fetchMock);

    render(<CoverLetterProjectList />);
    expect(await screen.findByRole('heading', { name: 'Cover Letters are unavailable.' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading Cover Letters' }));
    expect(await screen.findByRole('heading', { name: 'No cover letters yet' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
