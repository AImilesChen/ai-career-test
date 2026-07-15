import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PaidReportPanel } from './PaidReportPanel';

const { createReportJob } = vi.hoisted(() => ({ createReportJob: vi.fn() }));
vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>();
  return { ...original, api: { ...original.api, createReportJob } };
});

describe('PaidReportPanel', () => {
  beforeEach(() => createReportJob.mockReset());

  it('does not fabricate a report when the backend report job fails', async () => {
    createReportJob.mockResolvedValue({
      id: 'job-1',
      assessmentId: 'result-1',
      status: 'failed',
      message: 'Report generation failed',
    });
    render(<PaidReportPanel assessmentId="result-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate my entitled report' }));
    expect(await screen.findByRole('button', { name: 'Retry report generation' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download secure PDF' })).not.toBeInTheDocument();
  });
});
