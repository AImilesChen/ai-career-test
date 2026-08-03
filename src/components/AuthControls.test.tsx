import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { AuthControls } from './AuthControls';
import { SessionProvider } from './SessionProvider';

vi.mock('@/lib/api', async (original) => {
  const actual = await original<typeof import('@/lib/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getSession: vi.fn(),
      logout: vi.fn(),
    },
  };
});

const mockedApi = vi.mocked(api);

describe('header authentication actions', () => {
  beforeEach(() => {
    mockedApi.getSession.mockReset();
    mockedApi.logout.mockReset();
  });

  it('keeps Workspace as the only signed-in header action and moves sign out into the account menu', async () => {
    mockedApi.getSession.mockResolvedValue({
      user: { id: 'user-1', email: 'minjian@example.com', name: 'MinJian' },
    });

    render(<SessionProvider><AuthControls /></SessionProvider>);

    const accountButton = await screen.findByRole('button', { name: /account menu for minjian/i });
    expect(screen.getByRole('link', { name: 'Workspace' })).toHaveAttribute('href', '/workspace');
    expect(screen.getByRole('link', { name: 'Workspace' })).toHaveClass('btn-primary');
    expect(screen.queryByRole('link', { name: 'Start New Test' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();

    fireEvent.click(accountButton);

    expect(screen.getByText('Signed in as MinJian')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();

    fireEvent.click(accountButton);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
  });

  it('keeps the free-test conversion action for signed-out users', async () => {
    mockedApi.getSession.mockResolvedValue({ user: null });

    render(<SessionProvider><AuthControls /></SessionProvider>);

    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start Free Test' })).toHaveAttribute('href', '/test');
    expect(screen.queryByRole('link', { name: 'Workspace' })).not.toBeInTheDocument();
  });
});
