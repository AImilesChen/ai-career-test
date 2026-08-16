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

  it('shows only server-authorized admin and Blog entry points in the account menu', async () => {
    mockedApi.getSession.mockResolvedValue({
      user: { id: 'user-1', email: 'owner@example.com', name: 'Owner' },
      capabilities: {
        fullSiteAdmin: true,
        blog: { roles: ['editor', 'publisher', 'admin'], canView: true, canEdit: true, canPublish: true, canManageAccess: true },
      },
    });

    render(<SessionProvider><AuthControls /></SessionProvider>);
    fireEvent.click(await screen.findByRole('button', { name: /account menu for owner/i }));

    expect(screen.getByRole('link', { name: 'Admin Console' })).toHaveAttribute('href', '/admin');
    expect(screen.getByRole('link', { name: 'Blog CMS' })).toHaveAttribute('href', '/admin/blog');
    expect(screen.getByRole('link', { name: 'New article' })).toHaveAttribute('href', '/admin/blog/posts/new');
    expect(screen.getByRole('link', { name: 'Manage Blog Access' })).toHaveAttribute('href', '/admin/blog/access');
  });

  it('does not expose management links to a regular signed-in user', async () => {
    mockedApi.getSession.mockResolvedValue({
      user: { id: 'user-2', email: 'member@example.com', name: 'Member' },
      capabilities: {
        fullSiteAdmin: false,
        blog: { roles: [], canView: false, canEdit: false, canPublish: false, canManageAccess: false },
      },
    });

    render(<SessionProvider><AuthControls /></SessionProvider>);
    fireEvent.click(await screen.findByRole('button', { name: /account menu for member/i }));

    expect(screen.queryByRole('link', { name: 'Admin Console' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Blog CMS' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New article' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Manage Blog Access' })).not.toBeInTheDocument();
  });

  it.each([
    {
      name: 'Editor',
      fullSiteAdmin: false,
      blog: { roles: ['editor'] as const, canView: true, canEdit: true, canPublish: false, canManageAccess: false },
      visible: ['Blog CMS', 'New article'],
      hidden: ['Admin Console', 'Manage Blog Access'],
    },
    {
      name: 'Publisher',
      fullSiteAdmin: false,
      blog: { roles: ['publisher'] as const, canView: true, canEdit: true, canPublish: true, canManageAccess: false },
      visible: ['Blog CMS'],
      hidden: ['Admin Console', 'New article', 'Manage Blog Access'],
    },
    {
      name: 'Blog Admin',
      fullSiteAdmin: false,
      blog: { roles: ['admin'] as const, canView: true, canEdit: true, canPublish: true, canManageAccess: true },
      visible: ['Blog CMS', 'New article', 'Manage Blog Access'],
      hidden: ['Admin Console'],
    },
    {
      name: 'Site Admin',
      fullSiteAdmin: true,
      blog: { roles: [] as const, canView: false, canEdit: false, canPublish: false, canManageAccess: false },
      visible: ['Admin Console'],
      hidden: ['Blog CMS', 'New article', 'Manage Blog Access'],
    },
  ])('renders only the approved management entries for $name', async ({ name, fullSiteAdmin, blog, visible, hidden }) => {
    mockedApi.getSession.mockResolvedValue({
      user: { id: `user-${name}`, email: `${name.toLowerCase().replace(' ', '-')}@example.com`, name },
      capabilities: { fullSiteAdmin, blog: { ...blog, roles: [...blog.roles] } },
    });

    render(<SessionProvider><AuthControls /></SessionProvider>);
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(`account menu for ${name}`, 'i') }));

    for (const link of visible) expect(screen.getByRole('link', { name: link })).toBeInTheDocument();
    for (const link of hidden) expect(screen.queryByRole('link', { name: link })).not.toBeInTheDocument();
  });
});
