import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlogAccessManager } from './BlogAccessManager';

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('Blog access manager', () => {
  it('assigns roles by Google account email and shows readable account details', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ assignments: [{ user_id: 'user-2', account_email: 'writer@example.com', name: 'Writer', role: 'editor', status: 'active' }] }))
      .mockResolvedValueOnce(json({ tokens: [] }))
      .mockResolvedValueOnce(json({ user_id: 'user-2', account_email: 'writer@example.com', name: 'Writer', roles: ['editor'] }))
      .mockResolvedValueOnce(json({ assignments: [] }));
    vi.stubGlobal('fetch', fetchMock);

    render(<BlogAccessManager />);

    expect(await screen.findByText('writer@example.com')).toBeInTheDocument();
    expect(screen.getByText('Writer')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Google account email'), { target: { value: 'writer@example.com' } });
    fireEvent.click(screen.getByLabelText('Editor'));
    fireEvent.click(screen.getByRole('button', { name: 'Save roles' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    const request = fetchMock.mock.calls[2][1] as RequestInit;
    expect(JSON.parse(String(request.body))).toEqual({ account_email: 'writer@example.com', roles: ['editor'] });
  });

  it('creates a named Publisher token and reveals the secret once', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ assignments: [] }))
      .mockResolvedValueOnce(json({ tokens: [] }))
      .mockResolvedValueOnce(json({ token: 'aict_pub_one_time_secret', token_record: { id: 'tok-1', label: '圆圆', status: 'active' } }, 201))
      .mockResolvedValueOnce(json({ tokens: [{ id: 'tok-1', label: '圆圆', token_prefix: 'aict_pub_one', status: 'active', scopes: [], created_at: '2026-08-16T00:00:00Z', expires_at: '2026-11-14T00:00:00Z' }] }));
    vi.stubGlobal('fetch', fetchMock);

    render(<BlogAccessManager />);
    fireEvent.change(await screen.findByLabelText('Token name'), { target: { value: '圆圆' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create token' }));

    expect(await screen.findByText('aict_pub_one_time_secret')).toBeInTheDocument();
    expect(screen.getByText(/copy it now/i)).toBeInTheDocument();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/v1/admin/blog/tokens', expect.objectContaining({ method: 'POST' })));
  });
});
