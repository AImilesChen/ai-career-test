import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PaidReportPanel } from './PaidReportPanel';
import { ApiError } from '@/lib/api';

const { createReportJob, getReportDownload, resendReport } = vi.hoisted(() => ({
  createReportJob: vi.fn(),
  getReportDownload: vi.fn(),
  resendReport: vi.fn(),
}));
vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>();
  return { ...original, api: { ...original.api, createReportJob, getReportDownload, resendReport } };
});

describe('PaidReportPanel', () => {
  beforeEach(() => {
    createReportJob.mockReset();
    getReportDownload.mockReset();
    resendReport.mockReset();
  });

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

  it('offers only in-site secure PDF download and never an email resend action', async () => {
    createReportJob.mockResolvedValue({
      id: 'job-2',
      assessmentId: 'result-1',
      status: 'ready',
      message: 'Report ready',
    });
    render(<PaidReportPanel assessmentId="result-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate my entitled report' }));
    expect(await screen.findByRole('button', { name: 'Download secure PDF' })).toBeInTheDocument();
    expect(screen.queryByText(/email|resend/i)).not.toBeInTheDocument();
    expect(resendReport).not.toHaveBeenCalled();
  });

  it('retries the in-site PDF download instead of calling email resend when a link expires', async () => {
    createReportJob.mockResolvedValue({
      id: 'job-3',
      assessmentId: 'result-1',
      status: 'ready',
      message: 'Report ready',
    });
    getReportDownload
      .mockRejectedValueOnce(new ApiError('Link expired.', 410, 'report_expired'))
      .mockImplementationOnce(() => new Promise(() => {}));

    render(<PaidReportPanel assessmentId="result-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate my entitled report' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Download secure PDF' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Try secure PDF download again' }));

    expect(getReportDownload).toHaveBeenCalledTimes(2);
    expect(resendReport).not.toHaveBeenCalled();
  });
});
