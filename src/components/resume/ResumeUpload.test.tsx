import { beforeEach, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useScans } from './ScanAccess';
import { resumeApi } from '@/lib/resume-api';
import { ResumeUpload } from './ResumeUpload';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('./ScanAccess', async (source) => ({
  ...(await source<typeof import('./ScanAccess')>()),
  useScans: vi.fn(),
}));
vi.mock('@/lib/resume-api', async (source) => ({
  ...(await source<typeof import('@/lib/resume-api')>()),
  resumeApi: { createScan: vi.fn() },
}));

const access = { free: false, paid: true, remaining: 6, scans: [{ id: 'old', created: '', expires: '' }] };
const pdf = new File(['private'], 'sample.pdf', { type: 'application/pdf' });
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(useScans).mockReturnValue(access);
});
it.each([
  undefined,
  null,
  { ...access, review: true },
  { ...access, remaining: 0 },
  { ...access, remaining: undefined },
  { ...access, paid: false },
])('blocks upload without confirmed allowance (%#)', (state) => {
  vi.mocked(useScans).mockReturnValue(state);
  render(<ResumeUpload />);
  expect(screen.queryByLabelText('Choose a PDF or DOCX')).toBeNull();
  fireEvent.submit(screen.getByRole('form'));
  expect(resumeApi.createScan).not.toHaveBeenCalled();
  if (state)
    expect(screen.getByText('View my latest scan')).toHaveAttribute('href', '/ats-resume-checker/scan/old');
});
it('validates a drop, preserves the target across removal, and submits only on request', () => {
  const { container } = render(<ResumeUpload />);
  expect(screen.getByText(/6 remaining/)).toBeVisible();
  const drop = container.querySelector('.entry-drop')!;
  fireEvent.drop(drop, { dataTransfer: { files: [pdf, pdf] } });
  expect(screen.getByRole('alert')).toHaveTextContent('one resume');
  fireEvent.drop(drop, { dataTransfer: { files: [pdf] } });
  const target = screen.getByLabelText(/Target job description/);
  fireEvent.change(target, { target: { value: 'New target' } });
  fireEvent.click(screen.getByLabelText('Remove file'));
  expect(target).toHaveValue('New target');
  expect(screen.queryByText('Start private scan')).toBeNull();
  expect(resumeApi.createScan).not.toHaveBeenCalled();
});
it('preserves the idempotency key for an interrupted request and changes it on edits', async () => {
  vi.mocked(resumeApi.createScan).mockRejectedValue(new Error('offline'));
  render(<ResumeUpload />);
  fireEvent.change(screen.getByLabelText('Choose a PDF or DOCX'), { target: { files: [pdf] } });
  for (let i = 0; i < 3; i++) {
    if (i === 2)
      fireEvent.change(screen.getByLabelText(/Target job description/), { target: { value: 'Edited' } });
    fireEvent.click(screen.getByText('Start private scan'));
    await screen.findByRole('alert');
  }
  const [a, b, c] = vi.mocked(resumeApi.createScan).mock.calls;
  expect(a[2]).toBeTruthy();
  expect(a[2]).toBe(b[2]);
  expect(c[2]).not.toBe(a[2]);
});
it('leaves manual input intact while the saved job is loading', async () => {
  const get = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(Response.json({ items: [{ targetId: 'job1', description: 'Old target' }] }));
  try {
    render(<ResumeUpload targetId="job1" />);
    const target = screen.getByLabelText(/Target job description/);
    fireEvent.change(target, { target: { value: 'My latest input' } });
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(target).toHaveValue('My latest input');
  } finally {
    get.mockRestore();
  }
});
