import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminDashboard, { DataTable } from './AdminDashboard';

afterEach(() => vi.unstubAllGlobals());

const rows = Array.from({ length: 12 }, (_, index) => ({
  id: `order-${index + 1}`,
  status: index === 0 ? 'fulfilled' : 'failed',
}));

describe('admin record tables', () => {
  it('keeps records collapsed by default and exposes the record count', () => {
    render(<DataTable title="Recent orders / payments" columns={['id', 'status']} rows={rows} />);

    const toggle = screen.getByRole('button', { name: /Recent orders \/ payments/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('12 records');
    const controlsId = toggle.getAttribute('aria-controls');
    expect(controlsId).toBeTruthy();
    expect(document.getElementById(controlsId!)).toHaveAttribute('hidden');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows a bounded first batch, loads more, and can collapse again', () => {
    render(<DataTable title="Recent orders / payments" columns={['id', 'status']} rows={rows} />);

    const toggle = screen.getByRole('button', { name: /Recent orders \/ payments/ });
    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('row')).toHaveLength(8);
    expect(screen.getByText('Showing 7 of 12 records')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Load 5 more records' }));
    expect(screen.getAllByRole('row')).toHaveLength(13);
    expect(screen.getByText('Showing all 12 records')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.getAllByRole('row')).toHaveLength(8);
    expect(screen.getByText('Showing 7 of 12 records')).toBeInTheDocument();
  });

  it('shows a Blog publishing card with the approved management paths', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      generatedAt: '2026-08-16T00:00:00.000Z',
      summary: {},
      runtime: { appEnv: 'production', stripeMode: 'test', integrations: { status: 'configuration_ready', missing: [] }, resend: { status: 'verified', domain: 'example.com' } },
      users: [], orders: [], reports: [], refunds: [],
    }), { status: 200, headers: { 'content-type': 'application/json' } })));

    render(<AdminDashboard />);

    expect(await screen.findByRole('heading', { name: 'Blog Publishing' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Blog CMS' })).toHaveAttribute('href', '/admin/blog');
    expect(screen.getByRole('link', { name: 'New article' })).toHaveAttribute('href', '/admin/blog/posts/new');
    expect(screen.getByRole('link', { name: 'Manage Blog Access' })).toHaveAttribute('href', '/admin/blog/access');
  });
});
