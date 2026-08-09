import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
    getReportDownload.mockResolvedValue({ url: 'https://example.test/report.pdf?token=redacted', expiresAt: '2026-08-08T00:00:00Z' });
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

  it('presents missing paid access as an optional value upgrade rather than an error', async () => {
    createReportJob.mockRejectedValue(new ApiError('Forbidden', 403, 'report_entitlement_required'));
    render(<PaidReportPanel assessmentId="result-1" autoStart />);

    expect(await screen.findByRole('heading', { name: 'Go deeper with your Complete Career Report' })).toBeInTheDocument();
    expect(screen.getByText(/optional upgrade adds the reasoning behind your matches/i)).toBeInTheDocument();
    expect(screen.getByText('Detailed career-match reasoning')).toBeInTheDocument();
    expect(screen.getByText(/Full report access is available after purchase confirmation/i)).not.toHaveClass('error');
    expect(screen.getByRole('link', { name: 'View complete report options' })).toHaveAttribute('href', '/pricing?assessment_id=result-1');
    expect(screen.queryByText(/paid entitlement is required|secure service/i)).not.toBeInTheDocument();
  });

  it('shows the complete paid report as a full-width product reading surface', async () => {
    createReportJob.mockResolvedValue({ id: 'job-view', assessmentId: 'result-1', status: 'ready', message: 'Report ready' });
    render(<PaidReportPanel assessmentId="result-1" autoStart />);

    const delivery = screen.getByRole('region', { name: 'Complete paid report delivery' });
    expect(delivery).toHaveClass('paid-report-section');
    const shell = delivery.querySelector('.paid-report-shell');
    expect(shell).toBeInTheDocument();
    expect(shell).not.toHaveClass('prose');
    expect(await screen.findByRole('heading', { name: 'Your Complete Career Report' })).toBeInTheDocument();
    expect(screen.getByText('Ready to read')).toBeInTheDocument();
    expect(screen.queryByText(/browser never invents|backend confirms/i)).not.toBeInTheDocument();

    const viewer = await screen.findByTitle('Complete AI Career Test report');
    expect(viewer.getAttribute('src')).toMatch(/^https:\/\/example\.test\/report\.pdf\?token=.+&view=inline$/);
    expect(viewer).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(getReportDownload).toHaveBeenCalledWith('result-1', 'viewer');

    const fullScreen = screen.getByRole('link', { name: 'Open full screen' });
    expect(fullScreen).toHaveAttribute('href', viewer.getAttribute('src'));
    expect(fullScreen).toHaveAttribute('target', '_blank');
    expect(fullScreen).toHaveAttribute('rel', 'noreferrer');
    expect(screen.getByRole('button', { name: 'Download secure PDF' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Check $10 upgrade eligibility' })).toHaveAttribute('href', '/workspace?tab=reports');
  });

  it('starts report generation automatically on the verified post-payment delivery screen', async () => {
    createReportJob.mockResolvedValue({
      id: 'job-auto',
      assessmentId: 'result-1',
      status: 'ready',
      message: 'Report ready',
    });

    render(<PaidReportPanel assessmentId="result-1" autoStart />);

    expect(await screen.findByRole('button', { name: 'Download secure PDF' })).toBeInTheDocument();
    expect(createReportJob).toHaveBeenCalledTimes(1);
  });

  it('resets delivery state and auto-starts once for a changed assessment', async () => {
    createReportJob
      .mockResolvedValueOnce({ id: 'job-1', assessmentId: 'assessment-1', status: 'ready', attemptCount: 1, maxAttempts: 3 })
      .mockResolvedValueOnce({ id: 'job-2', assessmentId: 'assessment-2', status: 'ready', attemptCount: 1, maxAttempts: 3 });

    const { rerender } = render(<PaidReportPanel assessmentId="assessment-1" autoStart />);
    expect(await screen.findByRole('button', { name: 'Download secure PDF' })).toBeInTheDocument();
    rerender(<PaidReportPanel assessmentId="assessment-2" autoStart />);

    await waitFor(() => expect(createReportJob).toHaveBeenNthCalledWith(2, 'assessment-2'));
    expect(createReportJob).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole('button', { name: 'Download secure PDF' })).toBeInTheDocument();
  });

  it('retries the in-site PDF download instead of calling email resend when a link expires', async () => {
    createReportJob.mockResolvedValue({
      id: 'job-3',
      assessmentId: 'result-1',
      status: 'ready',
      message: 'Report ready',
    });
    getReportDownload
      .mockResolvedValueOnce({ url: 'https://example.test/report.pdf?token=viewer', expiresAt: '2026-08-08T00:00:00Z' })
      .mockRejectedValueOnce(new ApiError('Link expired.', 410, 'report_expired'))
      .mockImplementationOnce(() => new Promise(() => {}));

    render(<PaidReportPanel assessmentId="result-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate my entitled report' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Download secure PDF' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Try secure PDF download again' }));

    expect(getReportDownload).toHaveBeenCalledTimes(3);
    expect(resendReport).not.toHaveBeenCalled();
  });
});
