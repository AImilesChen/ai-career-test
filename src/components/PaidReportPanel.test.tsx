import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PaidReportPanel } from './PaidReportPanel';
import { ApiError } from '@/lib/api';

const { createReportJob, getReportDownload, resendReport, getReportEntitlement } = vi.hoisted(() => ({
  createReportJob: vi.fn(),
  getReportDownload: vi.fn(),
  resendReport: vi.fn(),
  getReportEntitlement: vi.fn(),
}));
vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>();
  return { ...original, api: { ...original.api, createReportJob, getReportDownload, resendReport, getReportEntitlement } };
});

describe('PaidReportPanel', () => {
  beforeEach(() => {
    createReportJob.mockReset();
    getReportDownload.mockReset();
    resendReport.mockReset();
    getReportEntitlement.mockReset();
    getReportEntitlement.mockResolvedValue({ entitled: true, plan: 'report' });
  });

  it('does not fabricate a report when the backend report job fails', async () => {
    createReportJob.mockResolvedValue({
      id: 'job-1',
      assessmentId: 'result-1',
      status: 'failed',
      message: 'Report generation failed',
    });
    render(<PaidReportPanel assessmentId="result-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Generate my entitled report' }));
    expect(await screen.findByRole('button', { name: 'Retry report generation' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download secure PDF' })).not.toBeInTheDocument();
  });

  it('keeps the PDF available and offers email retry when delivery failed', async () => {
    createReportJob.mockResolvedValue({
      id: 'job-2',
      assessmentId: 'result-1',
      orderId: 'order-1',
      plan: 'report',
      reportVersion: 'v1',
      status: 'ready',
      deliveryStatus: 'failed',
      deliveryError: 'provider_unavailable',
      message: 'Report ready',
    });
    resendReport.mockResolvedValue({ ok: true });
    render(<PaidReportPanel assessmentId="result-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Generate my entitled report' }));
    expect(await screen.findByRole('button', { name: 'Download secure PDF' })).toBeInTheDocument();
    const emailButton = screen.getByRole('button', { name: 'Send report by email' });
    fireEvent.click(emailButton);
    expect(await screen.findByText(/fresh secure report link was sent/i)).toBeInTheDocument();
    expect(resendReport).toHaveBeenCalledWith('result-1', undefined);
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
    fireEvent.click(await screen.findByRole('button', { name: 'Generate my entitled report' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Download secure PDF' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Try secure PDF download again' }));

    expect(getReportDownload).toHaveBeenCalledTimes(2);
    expect(resendReport).not.toHaveBeenCalled();
  });
});
