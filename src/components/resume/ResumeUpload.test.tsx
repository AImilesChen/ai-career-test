import { beforeEach, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useSessionState } from '../SessionProvider';
import { useScans } from './ScanAccess';
import { resumeApi } from '@/lib/resume-api';
import { ResumeUpload } from './ResumeUpload';

vi.mock('../SessionProvider', () => ({ useSessionState: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('./ScanAccess', async (source) => ({
  ...(await source<typeof import('./ScanAccess')>()),
  useScans: vi.fn(),
}));
vi.mock('@/lib/resume-api', async (source) => ({
  ...(await source<typeof import('@/lib/resume-api')>()),
  resumeApi: { createScan: vi.fn(), deleteScan: vi.fn() },
}));

const access = { free: false, paid: true, remaining: 6, scans: [{ id: 'old', created: '', expires: '' }] };
const pdf = new File(['private'], 'sample.pdf', { type: 'application/pdf' });
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(useSessionState).mockReturnValue({ session: null, status: 'ready', setSession: vi.fn() });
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
  expect(screen.queryByText('Check my resume')).toBeNull();
  expect(resumeApi.createScan).not.toHaveBeenCalled();
});
it('preserves the idempotency key for an interrupted request and changes it on edits', async () => {
  vi.mocked(resumeApi.createScan).mockRejectedValue(new Error('offline'));
  render(<ResumeUpload />);
  fireEvent.change(screen.getByLabelText('Choose a PDF or DOCX'), { target: { files: [pdf] } });
  for (let i = 0; i < 3; i++) {
    if (i === 2)
      fireEvent.change(screen.getByLabelText(/Target job description/), { target: { value: 'Edited' } });
    fireEvent.click(screen.getByText('Check my resume'));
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

const original = {
  id: 'original',
  fileName: 'One.docx',
  score: 87,
  created: '',
  expires: '',
  canCompare: true,
  rechecks: 1,
};
const child = {
  ...original,
  id: 'revision',
  fileName: 'Two.docx',
  originalId: original.id,
  child: true,
  canCompare: false,
  rechecks: 0,
};
const guest = { v3: true, signedIn: false, paid: false, free: false, remaining: 0, scans: [original] };
it('retains actionable comparison and a recheck after the guest scan is used', async () => {
  vi.mocked(useScans).mockReturnValue(guest);
  render(<ResumeUpload />);
  expect(screen.getByText('One.docx')).toBeInTheDocument();
  expect(screen.getByLabelText('Job description')).not.toBeVisible();
  fireEvent.click(screen.getByText('Compare with a job'));
  fireEvent.change(screen.getByLabelText('Job description'), { target: { value: 'SQL role' } });
  fireEvent.click(screen.getByText('Compare with a job'));
  expect(screen.getByRole('button', { name: 'Upload revised resume' })).toBeVisible();
  fireEvent.click(screen.getByText('Compare with a job'));
  expect(screen.getByLabelText('Job description')).toHaveValue('SQL role');
  fireEvent.click(screen.getByText('Compare with a job'));
  expect(screen.getByLabelText('Job description')).toBeInTheDocument();
  expect(screen.queryByLabelText('Choose a PDF or DOCX')).toBeNull();
  vi.mocked(resumeApi.createScan).mockRejectedValue(new Error('Retry'));
  fireEvent.change(screen.getByLabelText('Choose revised PDF or DOCX'), { target: { files: [pdf] } });
  fireEvent.click(screen.getByText('Recheck for free'));
  await screen.findByText('Retry');
  expect(resumeApi.createScan).toHaveBeenCalledWith(pdf, '', expect.any(String), 'original');
});
it('returns to the correct original from a guest revision and does not grant another recheck', () => {
  vi.mocked(useScans).mockReturnValue({ ...guest, scans: [child, { ...original, rechecks: 0 }] });
  render(<ResumeUpload />);
  expect(screen.getByText('View original')).toHaveAttribute('href', '/ats-resume-checker/scan/original');
  expect(screen.getByLabelText('Job description')).toBeInTheDocument();
  expect(screen.queryByText('Recheck for free')).toBeNull();
  expect(screen.queryByText('Choose revised PDF or DOCX')).toBeNull();
});
it('does not offer a stale original or a comparison on an orphaned recheck', () => {
  vi.mocked(useScans).mockReturnValue({ ...guest, scans: [{ ...child, originalId: undefined }] });
  render(<ResumeUpload />);
  expect(screen.queryByText('View original')).toBeNull();
  expect(screen.queryByLabelText('Job description')).toBeNull();
  expect(screen.getByText('Sign in for a new scan')).toBeInTheDocument();
});

it.each([
  {signedIn:false,paid:false,review:false},
  {signedIn:true,paid:false,review:true},
  {signedIn:true,paid:true,review:false},
])('keeps unlimited uploads available despite historical counters (%#)', state => {
  vi.mocked(useScans).mockReturnValue({ ...guest, ...state, free:true, unlimited:true });
  render(<ResumeUpload />);
  expect(screen.queryByText('Your credits need review.')).toBeNull();
  expect(screen.getByText(/Unlimited free scans/)).toBeVisible();
  fireEvent.change(screen.getByLabelText('Choose a PDF or DOCX'), { target: { files: [pdf] } });
  expect(screen.getByText('Check my resume for free')).toBeEnabled();
  expect(resumeApi.createScan).not.toHaveBeenCalled();
});

it('waits for the guest session before allowing an upload', () => {
  vi.mocked(useSessionState).mockReturnValue({ status: 'loading', session: null, setSession: vi.fn() });
  const view = render(<ResumeUpload />);
  expect(useScans).toHaveBeenCalledWith(false);
  expect(screen.queryByLabelText('Choose a PDF or DOCX')).toBeNull();
  vi.mocked(useSessionState).mockReturnValue({ status: 'ready', session: null, setSession: vi.fn() });
  view.rerender(<ResumeUpload />);
  expect(useScans).toHaveBeenCalledWith(true);
  expect(screen.getByLabelText('Choose a PDF or DOCX')).toBeInTheDocument();
});

it('keeps the job field optional and sends pasted text only on submit', async () => {
  vi.mocked(useScans).mockReturnValue({ ...guest, free: true, remaining: 1, scans: [] });
  vi.mocked(resumeApi.createScan).mockRejectedValue(new Error('unavailable'));
  render(<ResumeUpload />);
  expect(screen.getByLabelText('Target job description')).not.toBeVisible();
  fireEvent.click(screen.getByText('Paste resume text'));
  expect(screen.getByText('Check my resume for free')).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Resume text'), {
    target: { value: 'Experience\nSQL & sales <report> – 陈' },
  });
  fireEvent.click(screen.getByText('Add a job description'));
  expect(screen.getByLabelText('Target job description')).toBeVisible();
  expect(resumeApi.createScan).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Check my resume for free'));
  await waitFor(() => expect(resumeApi.createScan).toHaveBeenCalledTimes(1));
  expect(vi.mocked(resumeApi.createScan).mock.calls[0][0].name).toBe('Pasted resume.docx');
});
it('deletes only the confirmed record without granting another free upload', async () => {
  vi.mocked(useScans).mockReturnValue(guest);
  vi.mocked(resumeApi.deleteScan).mockResolvedValue({ id: 'del', scanId: 'original', status: 'queued' });
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  render(<ResumeUpload />);
  fireEvent.click(screen.getByRole('button', { name: 'Manage One.docx' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete scan' }));
  expect(resumeApi.deleteScan).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Delete scan' }));
  await screen.findByText(/Scan removed/);
  expect(resumeApi.deleteScan).toHaveBeenCalledWith('original', expect.any(String));
  expect(screen.queryByText('Upload your resume')).toBeNull();
});
