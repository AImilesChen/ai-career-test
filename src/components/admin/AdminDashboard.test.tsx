import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DataTable } from './AdminDashboard';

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
});
