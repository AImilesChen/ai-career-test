import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { navigation } = vi.hoisted(() => ({ navigation: { search: 'template=modern' } }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

import { NewResumeProject } from './PrivateResumeBuilder';

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('new private resume task flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    navigation.search = 'template=modern';
    document.cookie = '__aict_csrf=csrf-test; Path=/';
  });

  it('starts with one clear task and hides empty optional selectors', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(response({ candidates: [], targets: [] }));

    render(<NewResumeProject />);

    expect(screen.getByRole('heading', { name: 'Create a resume' })).toBeInTheDocument();
    expect(screen.getByLabelText('Resume name')).toHaveValue('My resume');
    expect(screen.getByRole('button', { name: 'Create resume and start editing' })).toBeInTheDocument();
    await screen.findByText('No saved career or job targets yet. You can link one later.');
    expect(screen.queryByRole('combobox', { name: 'Target career' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Target job (optional)' })).not.toBeInTheDocument();
    expect(screen.getByText('No confirmed ATS facts yet. You can add facts in the editor.')).toBeInTheDocument();
    expect(screen.queryByText(/Selected PDF layout/)).not.toBeInTheDocument();
  });

  it('keeps blank-resume creation available when optional context fails to load', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(response({ error: { code: 'REQUEST_FAILED', message: 'REQUEST_FAILED' } }, 500));

    render(<NewResumeProject />);

    await screen.findByText('Optional details could not be loaded. You can still create a blank resume.');
    expect(screen.getByRole('button', { name: 'Retry optional details' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create resume and start editing' })).toBeEnabled();
    expect(screen.queryByText('Resume project could not be created.')).not.toBeInTheDocument();
  });

  it('preserves the Cover Letter return path when Google sign-in is required', async () => {
    navigation.search = 'template=modern&returnTo=%2Fworkspace%2Fcover-letters%2Fnew';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(response({ error: { code: 'AUTH_REQUIRED', message: 'AUTH_REQUIRED' } }, 401));

    render(<NewResumeProject />);

    const link = await screen.findByRole('link', { name: 'Sign in with Google' });
    expect(link).toHaveAttribute('href', '/v1/auth/google/start?return_to=%2Fworkspace%2Fresumes%2Fnew%3Ftemplate%3Dmodern%26returnTo%3D%252Fworkspace%252Fcover-letters%252Fnew');
  });

  it('refreshes a stale CSRF token automatically and reuses the create key for the same payload', async () => {
    document.cookie = '__aict_csrf=csrf-stale; Path=/';
    let call = 0;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      call += 1;
      if (call === 1) return response({ candidates: [], targets: [] });
      if (call === 2) return response({ error: { code: 'CSRF_REJECTED', message: 'CSRF_REJECTED' } }, 403);
      if (call === 3) {
        document.cookie = '__aict_csrf=csrf-fresh; Path=/';
        return response({ user: { id: 'user-1' } });
      }
      return response({ error: { code: 'CSRF_REJECTED', message: 'CSRF_REJECTED' } }, 403);
    });

    render(<NewResumeProject />);
    await screen.findByText('No confirmed ATS facts yet. You can add facts in the editor.');
    fireEvent.change(screen.getByLabelText('Resume name'), { target: { value: '中文产品经理简历' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create resume and start editing' }));

    await screen.findByText('Your secure session needs to be refreshed. Reload this page, then try again.');
    expect(screen.getByLabelText('Resume name')).toHaveValue('中文产品经理简历');
    expect(fetchMock.mock.calls[2]?.[0]).toBe('/v1/auth/session');
    const firstPost = fetchMock.mock.calls[1]?.[1] as RequestInit;
    const refreshedPost = fetchMock.mock.calls[3]?.[1] as RequestInit;
    expect(new Headers(firstPost.headers).get('Idempotency-Key')).toBeTruthy();
    expect(new Headers(refreshedPost.headers).get('Idempotency-Key')).toBe(new Headers(firstPost.headers).get('Idempotency-Key'));
    expect(new Headers(refreshedPost.headers).get('X-CSRF-Token')).toBe('csrf-fresh');
  });

  it('creates with a Chinese name and empty optional values, then uses a new key only when the payload changes', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response({ candidates: [], targets: [] }))
      .mockResolvedValue(response({ error: { code: 'REQUEST_FAILED', message: 'REQUEST_FAILED' } }, 500));

    render(<NewResumeProject />);
    await screen.findByText('No confirmed ATS facts yet. You can add facts in the editor.');
    const input = screen.getByLabelText('Resume name');
    fireEvent.change(input, { target: { value: '中文产品经理简历' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create resume and start editing' }));
    await screen.findByText('The resume could not be created right now. Your entries are still here—try again.');

    const firstPost = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect(JSON.parse(String(firstPost.body))).toEqual({
      title: '中文产品经理简历', targetCareerId: null, targetJobId: null, atsCandidateIds: [], template: 'modern',
    });
    fireEvent.change(input, { target: { value: '修改后的中文简历' } });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const changedPost = fetchMock.mock.calls[2]?.[1] as RequestInit;
    expect(new Headers(changedPost.headers).get('Idempotency-Key')).not.toBe(new Headers(firstPost.headers).get('Idempotency-Key'));

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Check the resume name, then try again.');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
