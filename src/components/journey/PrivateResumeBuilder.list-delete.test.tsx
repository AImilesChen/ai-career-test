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
  { id: 'resume_delete', title: 'My private resume', template: 'modern', status: 'draft', version: 3, updatedAt: '2026-08-08T00:00:00.000Z' },
];

describe('private resume project deletion', () => {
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
    expect(within(empty).getByRole('link', { name: 'Create my first resume' })).toHaveAttribute('href', '/workspace/resumes/new');
  });

  it('requires explicit confirmation, restores focus on cancel, then removes only the confirmed resume', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response({ projects }))
      .mockResolvedValueOnce(response({ id: 'resume_delete', deleted: true }));

    render(<ResumeProjectList />);
    const trigger = await screen.findByRole('button', { name: 'Delete My private resume' });
    fireEvent.click(trigger);

    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Delete “My private resume”?');
    expect(dialog).toHaveTextContent('saved versions');
    expect(dialog).toHaveTextContent('exported PDFs');
    expect(screen.getByRole('button', { name: 'Delete permanently' })).toHaveFocus();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(trigger);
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
    fireEvent.click(await screen.findByRole('button', { name: 'Delete My private resume' }));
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
