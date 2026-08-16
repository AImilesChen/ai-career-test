import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlogAccessManager } from './BlogAccessManager';

afterEach(() => vi.unstubAllGlobals());

describe('Blog access manager', () => {
  it('assigns roles by Google account email and shows readable account details', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        assignments: [{ user_id: 'user-2', account_email: 'writer@example.com', name: 'Writer', role: 'editor', status: 'active' }],
      }), { status: 200, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        user_id: 'user-2', account_email: 'writer@example.com', name: 'Writer', roles: ['editor'],
      }), { status: 200, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ assignments: [] }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    render(<BlogAccessManager />);

    expect(await screen.findByText('writer@example.com')).toBeInTheDocument();
    expect(screen.getByText('Writer')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Google account email'), { target: { value: 'writer@example.com' } });
    fireEvent.click(screen.getByLabelText('Editor'));
    fireEvent.click(screen.getByRole('button', { name: 'Save roles' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const request = fetchMock.mock.calls[1][1] as RequestInit;
    expect(JSON.parse(String(request.body))).toEqual({ account_email: 'writer@example.com', roles: ['editor'] });
  });
});
