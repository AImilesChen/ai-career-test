import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ResumeScanView } from './ResumeScanView';
import { api } from '@/lib/api';
import { type ResumeScan, resumeApi } from '@/lib/resume-api';
import { useScans } from './ScanAccess';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('./ScanAccess', async (original) => ({
  ...(await original<typeof import('./ScanAccess')>()),
  useScans: vi.fn(),
}));
vi.mock('@/lib/api', async (original) => {
  const actual = await original<typeof import('@/lib/api')>();
  return { ...actual, api: { history: vi.fn(), getAddonEligibility: vi.fn(), createCheckout: vi.fn() } };
});
vi.mock('@/lib/resume-api', () => ({
  resumeApi: { getScan: vi.fn(), getScanSource: vi.fn(), getTailoring: vi.fn(), startTailoring: vi.fn() },
}));
const item = {
  id: 'career-a',
  title: 'Research',
  date: '2026-07-01',
  access: 'free' as const,
  processing: false,
};
const free = { paid: false, free: false, scans: [] };
const scan: ResumeScan = {
  id: 'id',
  scoreKind: 'structure',
  diagnosticScore: 87,
  status: 'jd_mapped_result',
  jobDescriptionStatus: 'AVAILABLE',
  evidence: [
    {
      id: 'a',
      kind: 'skill',
      importance: 'required',
      state: 'ambiguous',
      label: 'python',
      rationale: 'Mentioned, but no example.',
      resumeSpanIds: ['span-2'],
    },
    {
      id: 'b',
      kind: 'skill',
      importance: 'required',
      state: 'supported',
      label: 'sql',
      rationale: 'Evidence found.',
    },
    {
      id: 'c',
      kind: 'skill',
      importance: 'preferred',
      state: 'missing_evidence',
      label: 'tableau',
      rationale: 'No evidence.',
    },
    {
      id: 'd',
      kind: 'degree',
      importance: 'required',
      state: 'supported',
      label: 'degree',
      rationale: 'Degree found.',
    },
  ],
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.mocked(useScans).mockReturnValue(free);
  vi.mocked(resumeApi.getScan).mockResolvedValue(scan);
  vi.mocked(api.history).mockResolvedValue({ signedIn: true, results: [item] });
});
async function open() {
  render(<ResumeScanView scanId="id" />);
  fireEvent.click((await screen.findAllByRole('button', { name: /tailor my resume/i }))[0]);
  return within(await screen.findByRole('dialog'));
}
describe('ATS review and checkout', () => {
  it('counts only required skills and reads a source on demand', async () => {
    vi.mocked(resumeApi.getScanSource).mockResolvedValue('Contact\n\nPython, SQL\nFooter');
    render(<ResumeScanView scanId="id" />);
    expect(await screen.findByText('1 of 2')).toBeInTheDocument();
    expect(resumeApi.getScanSource).not.toHaveBeenCalled();
    expect(resumeApi.getTailoring).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('View source'));
    expect(await screen.findByText('Python, SQL')).toBeInTheDocument();
    expect(resumeApi.getScanSource).toHaveBeenCalledWith('id', 'resume');
    expect(screen.queryByText('Contact')).not.toBeInTheDocument();
  });
  it('keeps a saved legacy score separate with no invented role or match rate', async () => {
    vi.mocked(resumeApi.getScan).mockResolvedValue({ ...scan, scoreKind: undefined });
    render(<ResumeScanView scanId="id" />);
    expect(await screen.findByText('Saved diagnostic')).toBeInTheDocument();
    expect(screen.queryByText('1 of 2')).not.toBeInTheDocument();
    expect(screen.queryByText('Data Analyst')).not.toBeInTheDocument();
  });
  it.each([null, { ...free, review: true }])(
    'does not offer purchases or generation without verified access %j',
    async (access) => {
      vi.mocked(useScans).mockReturnValue(access);
      render(<ResumeScanView scanId="id" />);
      await screen.findByText('Resume structure');
      expect(
        screen.queryByRole('button', { name: /tailor my resume|generate tailored/i }),
      ).not.toBeInTheDocument();
      expect(api.history).not.toHaveBeenCalled();
    },
  );
  it('offers a new test if there is no previous result', async () => {
    vi.mocked(api.history).mockResolvedValue({ signedIn: false, results: [] });
    const box = await open();
    expect(await box.findByRole('link', { name: /Take the free test/ })).toHaveAttribute(
      'href',
      '/test?plan=resume&new=1',
    );
    expect(api.createCheckout).not.toHaveBeenCalled();
  });
  it.each(['processing', 'owned'] as const)('does not sell a duplicate pack when %s', async (condition) => {
    vi.mocked(api.history).mockResolvedValue({
      signedIn: true,
      results: [
        { ...item, processing: condition === 'processing', access: condition === 'owned' ? 'resume' : 'free' },
      ],
    });
    const box = await open();
    await box.findByRole('link', { name: 'My reports' });
    expect(box.queryByText('Review order')).not.toBeInTheDocument();
    expect(api.createCheckout).not.toHaveBeenCalled();
  });
  it('reserves checkout for an explicit confirmation and binds the selected assessment', async () => {
    vi.mocked(api.history).mockResolvedValue({
      signedIn: true,
      results: [item, { ...item, id: 'career-b', title: 'Analyst' }],
    });
    vi.mocked(api.createCheckout).mockRejectedValue(new Error('offline'));
    const box = await open();
    fireEvent.change(await box.findByRole('combobox'), { target: { value: 'career-b' } });
    fireEvent.click(box.getByText('Review order'));
    expect(api.createCheckout).not.toHaveBeenCalled();
    fireEvent.click(box.getByText('Continue to payment'));
    await box.findByRole('alert');
    expect(api.createCheckout).toHaveBeenCalledWith('resume', 'career-b', undefined, expect.any(String));
    expect(resumeApi.startTailoring).not.toHaveBeenCalled();
  });
  it.each([true, false])('checks upgrade eligibility against the original order (%s)', async (eligible) => {
    vi.mocked(api.history).mockResolvedValue({
      signedIn: true,
      results: [{ ...item, access: 'report', upgradeUntil: '2099-01-01' }],
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          resources: [
            {
              orderId: 'other',
              assessmentId: 'wrong',
              plan: 'report',
              entitlement: 'active',
              status: 'fulfilled',
            },
            {
              orderId: 'original',
              assessmentId: item.id,
              plan: 'report',
              entitlement: 'active',
              status: 'fulfilled',
            },
          ],
        }),
      }),
    );
    vi.mocked(api.getAddonEligibility).mockResolvedValue({ eligible });
    vi.mocked(api.createCheckout).mockRejectedValue(new Error('offline'));
    try {
      const box = await open();
      if (eligible) {
        await box.findByText('$10');
        fireEvent.click(box.getByText('Review order'));
        fireEvent.click(box.getByText('Continue to payment'));
        await box.findByRole('alert');
        expect(api.createCheckout).toHaveBeenCalledWith(
          'report_to_resume_addon',
          item.id,
          'original',
          'addon-checkout:original',
        );
        expect(api.getAddonEligibility).toHaveBeenCalledTimes(2);
      } else {
        await box.findByText(/could not confirm your upgrade/);
        expect(api.createCheckout).not.toHaveBeenCalled();
      }
      expect(api.getAddonEligibility).toHaveBeenCalledWith(item.id, 'original');
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('retains nonstandard limits and restores the saved version when credits run out', async () => {
    vi.mocked(useScans).mockReturnValue({
      ...free,
      paid: true,
      edits: 0,
      scans: [{ id: 'id', created: '', expires: '', version: 'saved' }],
    });
    vi.mocked(resumeApi.getScan).mockResolvedValue({
      ...scan,
      usage: { atsScans: 3, atsScanLimit: 7, tailoring: 4, tailoringLimit: 4, exports: 2, exportLimit: 9 },
    });
    vi.mocked(resumeApi.getTailoring).mockResolvedValue({
      id: 't',
      scanId: 'id',
      status: 'quota_exhausted',
      suggestions: [],
    });
    render(<ResumeScanView scanId="id" />);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('No tailoring uses remain'));
    for (const count of ['3 / 7', '4 / 4', '2 / 9']) expect(screen.getByText(count)).toBeInTheDocument();
    expect(screen.getByText('Latest version')).toHaveAttribute(
      'href',
      '/ats-resume-checker/scan/id/versions/saved',
    );
    expect(screen.queryByText(/Tailor my resume/)).not.toBeInTheDocument();
    expect(resumeApi.startTailoring).not.toHaveBeenCalled();
  });
});
