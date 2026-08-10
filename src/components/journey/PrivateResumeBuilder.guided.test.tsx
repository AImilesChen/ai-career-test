import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFile } from 'node:fs/promises';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('template=modern'),
}));

import { ResumeEditor } from './PrivateResumeBuilder';

function json(body: unknown, status = 200, etag = '"1"'): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', etag },
  });
}

const projectPayload = {
  project: { id: 'resume_project_12345678', title: 'My resume', template: 'modern', status: 'draft', version: 1, updatedAt: '2026-08-04T00:00:00Z' },
  evidence: [],
  sections: [],
  suggestions: [],
  versions: [],
  exports: [],
};

describe('guided resume builder', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.cookie = '__aict_csrf=csrf-test; Path=/';
  });

  it('guides ordinary users through standard resume sections without internal workflow concepts', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(projectPayload));
    render(<ResumeEditor projectId="resume_project_12345678" />);

    await screen.findByRole('heading', { name: 'Contact & target role' });
    expect(screen.getByLabelText('Full name')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Target role')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Work experience' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Education' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Skills' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Projects' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add another experience' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add education' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add project' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Section')).not.toBeInTheDocument();
    expect(screen.queryByText('Suggestions')).not.toBeInTheDocument();
    expect(screen.queryByText(/Evidence:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/PENDING/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Confirm this saved fact')).not.toBeInTheDocument();
  });

  it('keeps the optional Resume Assistant and section-level entry points visible without hiding the non-AI path', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(projectPayload));
    render(<ResumeEditor projectId="resume_project_12345678" />);

    await screen.findByRole('heading', { name: 'Resume Assistant' });
    expect(screen.getByRole('button', { name: 'Improve my wording' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Get summary wording help' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Get experience wording help' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Get project wording help' })).toBeInTheDocument();

    const templates = screen.getByRole('group', { name: 'Resume templates' });
    expect(within(templates).getByRole('radio', { name: /ATS Professional/i })).toBeChecked();
    expect(within(templates).getByRole('radio', { name: /Modern/i })).toBeInTheDocument();
    expect(within(templates).getByRole('radio', { name: /Executive/i })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'PDF layout' })).not.toBeInTheDocument();

    const confirm = screen.getByLabelText('I confirm the information in this resume is accurate and mine to use.');
    expect(confirm).not.toBeChecked();
    const generate = screen.getByRole('button', { name: 'Generate my resume' });
    expect(generate).toBeDisabled();
    expect(screen.getByText('Confirm the information below to generate.')).toBeInTheDocument();
    expect(screen.getByText('Generate a resume before previewing or downloading.')).toBeInTheDocument();

    expect(screen.getByText(/Only your summary, experience highlights, and project text are sent/)).toBeInTheDocument();
  });

  it('keeps the completion actions visible, explains their gates, and exposes the expanded resume fields', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(projectPayload));
    render(<ResumeEditor projectId="resume_project_12345678" />);

    const taskbar = await screen.findByRole('region', { name: 'Resume completion' });
    expect(within(taskbar).getByText('Changes save automatically')).toBeInTheDocument();
    expect(within(taskbar).getByText(/Missing:/)).toHaveTextContent('Full name');
    expect(within(taskbar).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('Confirm the information below to generate.')).toBeInTheDocument();
    expect(screen.getByText('Generate a resume before previewing or downloading.')).toBeInTheDocument();

    expect(screen.getByLabelText('Location')).toBeInTheDocument();
    expect(screen.getByLabelText('LinkedIn')).toBeInTheDocument();
    expect(screen.getByLabelText('Portfolio or website')).toBeInTheDocument();
    expect(screen.getByLabelText('GitHub')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add another experience' }));
    expect(screen.getByLabelText('Start date')).toBeInTheDocument();
    expect(screen.getByLabelText('End date')).toBeInTheDocument();
    expect(screen.getByLabelText('Current role')).toBeInTheDocument();
    expect(screen.getByLabelText('Achievement bullets')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add certification' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add language' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add award' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add custom section' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Resume section order and visibility' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add project' })).toHaveClass('btn', 'btn-secondary');
  });

  it('keeps both long workspace columns in the page scroll and uses a light non-overlay completion bar', async () => {
    const stylesheet = await readFile('src/app/globals.css', 'utf8');

    expect(stylesheet).toMatch(/\.resume-build-panel\{position:static/);
    expect(stylesheet).toMatch(/\.resume-taskbar\{position:static/);
    expect(stylesheet).toMatch(/\.resume-taskbar\{[^}]*background:rgba\(255,255,255/);
    expect(stylesheet).toMatch(/\.resume-taskbar-actions \.btn\{[^}]*min-height:44px/);
  });

  it('gives preview secondary emphasis and PDF download the primary action treatment', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({
      ...projectPayload,
      project: { ...projectPayload.project, updatedAt: '2026-08-04T10:00:00Z' },
      versions: [{ id: 'resume_version_current', createdAt: '2026-08-04T11:00:00Z' }],
    }));
    render(<ResumeEditor projectId="resume_project_12345678" />);

    const taskbar = await screen.findByRole('region', { name: 'Resume completion' });
    const preview = within(taskbar).getByRole('button', { name: 'Preview' });
    const download = within(taskbar).getByRole('button', { name: 'Download PDF' });
    expect(preview).toHaveClass('btn-secondary');
    expect(download).toHaveClass('btn-primary');
    expect(within(preview).getByTestId('preview-icon')).toHaveAttribute('aria-hidden', 'true');
    expect(within(download).getByTestId('download-icon')).toHaveAttribute('aria-hidden', 'true');
  });

  it('does not present a historical PDF version as current after the draft changed', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({
      ...projectPayload,
      project: { ...projectPayload.project, updatedAt: '2026-08-04T12:00:00Z' },
      versions: [{ id: 'resume_version_old', createdAt: '2026-08-04T11:00:00Z' }],
    }));
    render(<ResumeEditor projectId="resume_project_12345678" />);
    await screen.findByRole('heading', { name: 'Contact & target role' });
    expect(screen.getByRole('button', { name: 'Preview resume' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeDisabled();
  });

  it('opens a real generated PDF preview automatically and exposes the next actions', async () => {
    const completePayload = {
      ...projectPayload,
      evidence: [
        { id: 'resume_evidence_profile_12345678', evidenceType: 'profile', factText: 'Alex Morgan\nalex@example.com\nProduct Manager', details: { fullName: 'Alex Morgan', email: 'alex@example.com', targetRole: 'Product Manager' } },
        { id: 'resume_evidence_summary_12345678', evidenceType: 'summary', factText: 'Product strategy', details: { summary: 'Product strategy' } },
      ],
      sections: [
        { id: 'resume_section_profile_12345678', sectionType: 'profile', evidenceIds: ['resume_evidence_profile_12345678'], position: 0 },
        { id: 'resume_section_summary_12345678', sectionType: 'summary', evidenceIds: ['resume_evidence_summary_12345678'], position: 1 },
      ],
    };
    const createObjectUrl = vi.fn(() => 'blob:generated-resume');
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectUrl });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (!init?.method) {
        if (url.includes('/resume-exports/')) return new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
        return json(completePayload, 200, '"1"');
      }
      if (url.endsWith('/versions')) return json({ projectVersion: 2, $etag: '"2"', version: { id: 'resume_version_12345678' } }, 201, '"2"');
      if (url.endsWith('/exports')) return json({ export: { id: 'resume_export_12345678', downloadUrl: '/v1/resume-exports/resume_export_12345678/download' } }, 201, '"2"');
      throw new Error(`unexpected fetch: ${url}`);
    });

    render(<ResumeEditor projectId="resume_project_12345678" />);
    const organizer = await screen.findByRole('group', { name: 'Resume section order and visibility' });
    expect(within(organizer).queryByText(/^profile$/i)).not.toBeInTheDocument();
    fireEvent.click(await screen.findByLabelText('I confirm the information in this resume is accurate and mine to use.'));
    fireEvent.click(screen.getByRole('button', { name: 'Generate my resume' }));
    const preview = await screen.findByTitle('Generated resume PDF preview');
    expect(preview).toHaveAttribute('src', 'blob:generated-resume');
    expect(createObjectUrl).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Regenerate my resume' })).toBeInTheDocument();
    expect(screen.getByText('Your resume is ready. Review the preview, then download the PDF.')).toBeInTheDocument();
  });

  it('consumes aggregate revisions from polish and decisions, and resets truth confirmation after each', async () => {
    const evidenceId = 'resume_evidence_summary_12345678';
    const suggestionId = 'resume_suggestion_12345678';
    const completePayload = {
      ...projectPayload,
      evidence: [
        { id: 'resume_evidence_profile_12345678', evidenceType: 'profile', factText: 'Alex Morgan\nalex@example.com\nProduct Manager', details: { fullName: 'Alex Morgan', email: 'alex@example.com', targetRole: 'Product Manager' } },
        { id: evidenceId, evidenceType: 'summary', factText: 'Product strategy', details: { summary: 'Product strategy' } },
      ],
      sections: [],
    };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (!init?.method) return json(completePayload, 200, '"1"');
      if (url.endsWith('/polish')) return json({
        projectVersion: 2,
        $etag: '"2"',
        suggestions: [{ id: suggestionId, evidenceIds: [evidenceId], suggestionText: '**Product strategy**', decision: 'pending', version: 1 }],
      }, 200, '"2"');
      if (url.includes('/resume-suggestions/')) return json({ projectVersion: 3, $etag: '"3"', suggestion: { version: 2 } }, 200, '"3"');
      if (url.endsWith('/versions')) return json({ projectVersion: 4, $etag: '"4"', version: { id: 'resume_version_12345678' } }, 201, '"4"');
      throw new Error(`unexpected fetch: ${url}`);
    });

    render(<ResumeEditor projectId="resume_project_12345678" />);
    await screen.findByLabelText('Full name');
    const confirmation = screen.getByLabelText('I confirm the information in this resume is accurate and mine to use.');
    fireEvent.click(confirmation);
    fireEvent.click(screen.getByRole('button', { name: 'Improve my wording' }));
    await screen.findByText('AI option');
    expect(screen.getByRole('heading', { name: 'Product strategy' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('**Product strategy**');
    expect(confirmation).not.toBeChecked();

    fireEvent.click(confirmation);
    fireEvent.click(screen.getByRole('button', { name: 'Use original' }));
    await waitFor(() => expect(confirmation).not.toBeChecked());

    fireEvent.click(confirmation);
    fireEvent.click(screen.getByRole('button', { name: 'Generate my resume' }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/versions'))).toBe(true));
    const versionCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/versions'));
    expect(new Headers((versionCall?.[1] as RequestInit).headers).get('If-Match')).toBe('"3"');
  });

  it('serializes an in-flight autosave, the latest edit, and version generation in order', async () => {
    const completePayload = {
      ...projectPayload,
      evidence: [
        { id: 'resume_evidence_profile_12345678', evidenceType: 'profile', factText: 'Alex Morgan\nalex@example.com\nProduct Manager', details: { fullName: 'Alex Morgan', email: 'alex@example.com', targetRole: 'Product Manager' } },
        { id: 'resume_evidence_skills_12345678', evidenceType: 'skills', factText: 'Original skill', details: { skills: 'Original skill' } },
      ],
      sections: [],
    };
    let releaseFirstSave!: (response: Response) => void;
    const firstSave = new Promise<Response>((resolve) => { releaseFirstSave = resolve; });
    let draftCount = 0;
    const callOrder: string[] = [];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (!init?.method) return json(completePayload, 200, '"1"');
      if (url.endsWith('/drafts')) {
        draftCount += 1;
        callOrder.push(`draft-${draftCount}`);
        return draftCount === 1 ? firstSave : json({ version: 3, $etag: '"3"' }, 200, '"3"');
      }
      if (url.endsWith('/versions')) {
        callOrder.push('version');
        return json({ projectVersion: 4, $etag: '"4"', version: { id: 'resume_version_12345678' } }, 201, '"4"');
      }
      throw new Error(`unexpected fetch: ${url}`);
    });

    render(<ResumeEditor projectId="resume_project_12345678" />);
    const skills = await screen.findByLabelText('Skills');
    fireEvent.change(skills, { target: { value: 'First edit' } });
    await waitFor(() => expect(draftCount).toBe(1), { timeout: 2500 });

    fireEvent.change(skills, { target: { value: 'Latest edit' } });
    fireEvent.click(screen.getByLabelText('I confirm the information in this resume is accurate and mine to use.'));
    fireEvent.click(screen.getByRole('button', { name: 'Generate my resume' }));
    expect(callOrder).toEqual(['draft-1']);

    releaseFirstSave(json({ version: 2, $etag: '"2"' }, 200, '"2"'));
    await waitFor(() => expect(callOrder).toEqual(['draft-1', 'draft-2', 'version']), { timeout: 2500 });
    const draftCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/drafts'));
    expect(JSON.parse(String((draftCalls[1]?.[1] as RequestInit).body)).evidence).toEqual(expect.arrayContaining([
      expect.objectContaining({ evidenceType: 'skills', factText: 'Latest edit' }),
    ]));
    const versionCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/versions'));
    expect(new Headers((versionCall?.[1] as RequestInit).headers).get('If-Match')).toBe('"3"');
  });

  it('preserves legacy projects and unrecognized evidence when saving an edited guided draft', async () => {
    const legacyPayload = {
      ...projectPayload,
      evidence: [
        { id: 'resume_evidence_projects_12345678', evidenceType: 'projects', factText: 'Legacy portfolio', details: { name: 'Legacy portfolio', highlights: 'Original' }, sourceType: 'user_asserted', userAsserted: true, confirmed: true },
        { id: 'resume_evidence_award_12345678', evidenceType: 'award', factText: 'Existing award', sourceType: 'ats_confirmed', userAsserted: false, confirmed: true },
      ],
      sections: [{ id: 'resume_section_award_12345678', sectionType: 'award', evidenceIds: ['resume_evidence_award_12345678'], position: 0 }],
    };
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(legacyPayload, 200, '"1"'))
      .mockResolvedValue(json({ version: 2, $etag: '"2"' }, 200, '"2"'));

    render(<ResumeEditor projectId="resume_project_12345678" />);
    await screen.findByDisplayValue('Legacy portfolio');
    expect(screen.getByRole('link', { name: 'Back to resumes' })).toHaveAttribute('href', '/workspace/resumes');
    fireEvent.change(screen.getByDisplayValue('Original'), { target: { value: 'Updated' } });

    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/drafts'))).toBe(true), { timeout: 2500 });
    const draftCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/drafts'));
    const body = JSON.parse(String((draftCall?.[1] as RequestInit).body)) as { evidence: Array<{ evidenceType: string; factText: string }>; sections: Array<{ sectionType: string; evidenceIds: string[] }> };
    expect(body.evidence).toEqual(expect.arrayContaining([
      expect.objectContaining({ evidenceType: 'projects', factText: 'Legacy portfolio\nUpdated' }),
      expect.objectContaining({ evidenceType: 'award', factText: 'Existing award' }),
    ]));
    expect(body.sections).toEqual(expect.arrayContaining([expect.objectContaining({ sectionType: 'award', evidenceIds: ['resume_evidence_award_12345678'] })]));
    expect(body.sections.some((item) => item.sectionType === 'projects' || item.sectionType === 'project')).toBe(false);
  });
});
