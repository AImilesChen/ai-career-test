import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResumeProjectList } from './PrivateResumeBuilder';

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const projects = [
  { id: 'resume_delete', title: 'My private resume', targetRole: 'Sustainability Coordinator', template: 'modern', status: 'draft', version: 3, createdAt: '2026-08-01T00:00:00.000Z', updatedAt: '2026-08-08T00:00:00.000Z', deleteAt: '2026-08-31T00:00:00.000Z', readiness: { readyCount: 3, total: 4, next: 'Add at least one content section' }, pdfStatus: 'ready_to_generate' },
];

async function openManagement(title: string) {
  fireEvent.click(await screen.findByRole('button', { name: `Manage ${title}` }));
}

describe('private resume workspace', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.cookie = '__aict_csrf=csrf-test; Path=/';
  });

  it('turns an empty resume list into one clear evidence-first next step', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(response({ projects: [] }));
    render(<ResumeProjectList />);

    const empty = await screen.findByRole('status', { name: /No private resumes yet/ });
    expect(within(empty).getByText(/start from scratch and add only facts you choose/i)).toBeInTheDocument();
    expect(within(empty).getByText(/edit every section, keep versions, and export a private PDF/i)).toBeInTheDocument();
    expect(within(empty).getByRole('link', { name: 'Create my first resume' })).toHaveAttribute('href', '/workspace/resumes/new?start=create');
  });

  it('makes the latest resume the primary task and shows only real workspace status', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(response({ projects: [
      { ...projects[0], id: 'resume_latest', updatedAt: '2026-08-10T00:00:00.000Z' },
      { ...projects[0], id: 'resume_ready', title: 'Leadership resume', targetRole: 'Project Coordinator', template: 'executive', updatedAt: '2026-08-04T00:00:00.000Z', readiness: { readyCount: 4, total: 4, next: 'Review your generated resume' }, pdfStatus: 'pdf_ready' },
    ] }));

    render(<ResumeProjectList />);

    expect(await screen.findByRole('link', { name: 'Continue latest resume' })).toHaveAttribute('href', expect.stringContaining('/workspace/resumes/resume_latest'));
    expect(screen.getByRole('link', { name: 'New resume' })).toHaveClass('btn-secondary');
    const latest = screen.getByRole('article', { name: 'Latest resume: My private resume' });
    expect(within(latest).getByText('Sustainability Coordinator')).toBeVisible();
    expect(within(latest).getByText('3 of 4 required steps ready')).toBeVisible();
    expect(latest).toHaveTextContent('Next: Add at least one content section');
    expect(within(latest).getByText('ATS Professional')).toBeVisible();
    expect(within(latest).getByText('Ready to generate')).toBeVisible();
    expect(screen.getByText('2 resumes')).toBeVisible();
    expect(screen.getByText('Generated PDFs').parentElement).toHaveTextContent('Generated PDFs1');
    expect(screen.getByRole('heading', { name: 'Other resumes' })).toBeVisible();
    const other = screen.getByRole('article', { name: 'Resume: Leadership resume' });
    expect(within(other).getByText('Project Coordinator')).toBeVisible();
    expect(within(other).getByText('Executive')).toBeVisible();
    expect(within(other).getByRole('link', { name: 'Preview and download' })).toBeVisible();
  });

  it('renames a resume through the existing versioned project mutation', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response({ projects }))
      .mockResolvedValueOnce(response({ project: { ...projects[0], title: 'Sustainability resume', version: 4 }, $etag: '"4"' }));
    render(<ResumeProjectList />);

    await openManagement('My private resume');
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Resume name' }), { target: { value: 'Sustainability resume' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));

    expect(await screen.findByRole('heading', { name: 'Sustainability resume' })).toBeVisible();
    expect(fetchMock.mock.calls[1][0]).toBe('/v1/resume-projects/resume_delete');
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'PATCH', body: JSON.stringify({ title: 'Sustainability resume' }) });
    const headers = new Headers(fetchMock.mock.calls[1][1]?.headers);
    expect(headers.get('If-Match')).toBe('"3"');
    expect(headers.get('Idempotency-Key')).toBeTruthy();
  });

  it('requires explicit confirmation, restores focus on cancel, then removes only the confirmed resume', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response({ projects }))
      .mockResolvedValueOnce(response({ id: 'resume_delete', deleted: true }));

    render(<ResumeProjectList />);
    await openManagement('My private resume');
    const trigger = screen.getByRole('button', { name: 'Delete draft' });
    fireEvent.click(trigger);

    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Delete “My private resume”?');
    expect(dialog).toHaveTextContent('saved versions');
    expect(dialog).toHaveTextContent('exported PDFs');
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Manage My private resume' })).toHaveFocus());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await openManagement('My private resume');
    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'My private resume' })).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'No private resumes yet.' })).toBeVisible();
    expect(screen.getByText('“My private resume” was permanently deleted.')).toHaveClass('resume-delete-success');

    expect(fetchMock.mock.calls[1][0]).toBe('/v1/resume-projects/resume_delete');
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'DELETE', body: '{}' });
    const headers = new Headers(fetchMock.mock.calls[1][1]?.headers);
    expect(headers.get('X-CSRF-Token')).toBe('csrf-test');
    expect(headers.get('Idempotency-Key')).toBeTruthy();
  });

  it('keeps the resume and the same logical idempotency key when deletion fails and is retried', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response({ projects }))
      .mockRejectedValueOnce(new TypeError('response lost'))
      .mockResolvedValueOnce(response({ id: 'resume_delete', deleted: true }));

    render(<ResumeProjectList />);
    await openManagement('My private resume');
    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Your draft is still available');
    expect(screen.getByRole('heading', { name: 'My private resume' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Try deleting again' }));

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'My private resume' })).not.toBeInTheDocument());
    const firstKey = new Headers(fetchMock.mock.calls[1][1]?.headers).get('Idempotency-Key');
    const retryKey = new Headers(fetchMock.mock.calls[2][1]?.headers).get('Idempotency-Key');
    expect(firstKey).toBeTruthy();
    expect(retryKey).toBe(firstKey);
  });
});
