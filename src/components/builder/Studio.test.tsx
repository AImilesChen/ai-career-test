import { fireEvent, render, screen, within } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { empty, type Draft } from '@/lib/builder-model';
import { generate } from '@/lib/builder-studio';
import { Studio } from './Studio';
import { Engine } from './local';

function setup(job = '') {
  const engine = new Engine();
  vi.spyOn(engine, 'run').mockResolvedValue({
    score: 91,
    skills: [
      { term: 'excel', state: 'supported' },
      { term: 'pivot tables', state: 'missing_evidence' },
    ],
  });
  const role = 'Analyst';
  const source = {
    ...empty(),
    name: 'Test',
    role,
    jobs: [{ title: role, company: 'Example', dates: '2024', lines: '• Prepared reports' }],
  };
  const report = generate(source, role, job, 'professional', {
    'work-0-0': 'I prepared 12 sales reports using Excel.',
  });
  const props = {
    report,
    engine,
    job,
    records: new WeakMap(),
    result: { pdf: new Uint8Array(), pages: [[]] },
    renderError: '',
    status: 'Local draft',
    pro: false,
    preview: false,
    pdf: vi.fn(),
    ai: vi.fn(),
    change: vi.fn(),
    setJob: vi.fn(),
    save: vi.fn(),
    more: vi.fn(),
    home: vi.fn(),
    premium: vi.fn(),
    regenerate: vi.fn(),
    onPending: vi.fn(),
    hideTip: vi.fn(),
    polish: { signedIn: false, loading: false, access: null, open: vi.fn(), refresh: vi.fn(), cancel: vi.fn() },
  };
  const view = (draft: Draft) => <Studio {...props} d={draft} />;
  const { rerender } = render(view(report.d));
  return { props, restore: () => rerender(view(source)) };
}

it('shows only the current contribution and downloads a free PDF without entering AI or payment', async () => {
  const { props, restore } = setup();
  expect(await screen.findByText(/Structure score · 91/)).toBeVisible();
  expect(screen.getByText(/12 sales reports/)).toBeVisible();
  expect(screen.getByText(/Compare with a job description/)).toBeVisible();
  expect(screen.getByText(/Free PDF/)).toBeVisible();
  expect(screen.getByText(/Optional · Paid feature/)).toBeVisible();
  const ready = screen.getByRole('heading', { level: 1 }).closest('.readyView') as HTMLElement;
  fireEvent.click(within(ready).getByRole('button', { name: 'Download PDF' }));
  expect(props.pdf).toHaveBeenCalledOnce();
  expect(props.ai).not.toHaveBeenCalled();
  expect(props.polish.open).not.toHaveBeenCalled();
  expect(props.polish.refresh).not.toHaveBeenCalled();
  restore();
  expect(screen.queryByText(/12 sales reports/)).toBeNull();
});

it('opens existing matches directly and allows canceling a job edit without changing the comparison', async () => {
  const { props } = setup('Required: Excel, Pivot Tables');
  const stub = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  try {
    await screen.findByText('1 of 2 required skills supported');
    fireEvent.click(screen.getByRole('button', { name: 'Job match' }));
    expect(screen.getByText('Pivot Tables')).toBeVisible();
    fireEvent.click(screen.getByText('Edit job description'));
    const field = screen.getByRole('textbox', { name: 'Job description' });
    expect(field).toHaveValue(props.job);
    fireEvent.change(field, { target: { value: 'Required: SQL' } });
    fireEvent.click(screen.getByText('Cancel'));
    expect(props.setJob).not.toHaveBeenCalled();
    expect(screen.getByText('Pivot Tables')).toBeVisible();
    fireEvent.click(screen.getByText('Edit job description'));
    expect(screen.getByRole('textbox', { name: 'Job description' })).toHaveValue(props.job);
  } finally {
    stub.mockRestore();
  }
});
