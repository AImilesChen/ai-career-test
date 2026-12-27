import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { resumeApi, type ResumeScan } from '@/lib/resume-api';
import { ResumeResult } from './ResumeResult';
import { ScanHistory } from './ScanAccess';

const scan: ResumeScan = {
  id: 'a',
  status: 'jd_mapped_result',
  jobDescriptionStatus: 'AVAILABLE',
  scoreKind: 'structure',
  diagnosticScore: 87,
  recheck: { left: 1, child: false },
  evidence: [
    {
      kind: 'skill',
      id: 's',
      importance: 'required',
      state: 'ambiguous',
      label: 'python',
      rationale: 'Mentioned, but no project.',
      resumeSpanIds: ['span-1'],
    },
    {
      kind: 'skill',
      id: 't',
      importance: 'required',
      state: 'supported',
      label: 'SQL',
      rationale: 'In a project.',
    },
  ],
};
const access = { paid: false, free: false, v3: true, scans: [] };
const props = {
  scan,
  access,
  actions: <button>Open saved edits</button>,
  management: <button>Delete scan</button>,
};

it('prioritizes the first gap, counts required skills, and reads no source on tab change', () => {
  const source = vi.spyOn(resumeApi, 'getScanSource');
  render(<ResumeResult {...props} />);
  expect(screen.getByText('1 of 2')).toBeVisible();
  expect(screen.getByText(/Show how you used Python/i)).toBeVisible();
  fireEvent.click(screen.getByText('Writing tips'));
  expect(screen.getByText(/Show how you used Python/i)).not.toBeVisible();
  expect(screen.getByText('What to edit')).toBeVisible();
  expect(source).not.toHaveBeenCalled();
  source.mockRestore();
});
it('offers a comparison without selling job-specific edits on a general scan', () => {
  render(
    <ResumeResult
      {...props}
      scan={{ ...scan, status: 'no_jd_result', jobDescriptionStatus: 'NOT_AVAILABLE_NO_JD', evidence: [] }}
    />,
  );
  expect(screen.getByLabelText('Job description')).toBeVisible();
  expect(screen.queryByText(/View Pro/)).toBeNull();
  expect(screen.getByText('Recheck for free')).toBeVisible();
});
it('keeps paid actions and hides the upgrade on existing entitlements', () => {
  render(<ResumeResult {...props} access={{ ...access, paid: true }} />);
  expect(screen.getByText('Open saved edits')).toBeVisible();
  expect(screen.queryByText(/View Pro/)).toBeNull();
});
it('does not authorize edits or show checkout for credits under review', () => {
  render(<ResumeResult {...props} access={{ ...access, paid: true, review: true }} />);
  expect(screen.getByText('Contact support')).toBeVisible();
  expect(screen.queryByText('Open saved edits')).toBeNull();
  expect(screen.queryByText(/View Pro/)).toBeNull();
});
it('never creates a new recheck on an orphaned revision and still allows management', () => {
  render(<ResumeResult {...props} scan={{ ...scan, recheck: { child: true, left: 1 } }} />);
  expect(screen.queryByText('Recheck for free')).toBeNull();
  expect(screen.queryByText('View original')).toBeNull();
  fireEvent.click(screen.getByText('Manage scan'));
  expect(screen.getByText('Delete scan')).toBeVisible();
});
it('groups revisions under their own original and preserves orphaned history', () => {
  const original = { id: 'one', created: '', expires: '' };
  const revision = { ...original, id: 'two', originalId: 'one', child: true };
  const orphan = { ...revision, id: 'three', originalId: 'gone' };
  const { container } = render(<ScanHistory access={{ ...access, scans: [revision, orphan, original] }} />);
  expect(container.querySelectorAll('.scanFamily')).toHaveLength(2);
  expect(container.querySelector('.scanFamily')?.querySelectorAll('.task-row')).toHaveLength(2);
  expect(screen.getAllByText('View original')).toHaveLength(1);
  expect(screen.getByText(/View recheck · latest/)).toHaveAttribute('href', '/ats-resume-checker/scan/two');
});
