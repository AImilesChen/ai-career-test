import { render, screen, fireEvent } from '@testing-library/react';
import { expect, it, vi, beforeEach, afterEach } from 'vitest';
import { resumeApi, type ResumeScan } from '@/lib/resume-api';
import { ResumeResult } from './ResumeResult';
import { ScanHistory } from './ScanAccess';

beforeEach(() => {
  vi.spyOn(resumeApi, 'getReview').mockResolvedValue({ notes: [], evidence: [] });
});
afterEach(() => {
  vi.restoreAllMocks();
});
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
      jdRequirementId: 'req-1',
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

it('prioritizes a gap with real excerpts and avoids full source reads across visible sections', async () => {
  vi.mocked(resumeApi.getReview).mockResolvedValue({
    notes: [],
    evidence: [{ id: 'req-1', quote: 'Python, SQL', need: 'Python for data cleaning.' }],
  });
  const source = vi.spyOn(resumeApi, 'getScanSource');
  render(<ResumeResult {...props} />);
  expect(screen.getByText(/1 of 2 required skills/)).toBeVisible();
  expect(screen.getByText(/Show how you used Python/i)).toBeVisible();
  expect((await screen.findByText('Python', { selector: 'mark' })).closest('.rvGood')).toHaveTextContent(
    'Python, SQL',
  );
  expect(screen.getByText(/which dataset/)).toBeVisible();
  expect(screen.getByText('Writing improvements')).toBeVisible();
  expect(resumeApi.getReview).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/Show how you used Python/i)).toBeVisible();
  expect(source).not.toHaveBeenCalled();
  source.mockRestore();
});
it('opens optional comparison and shows optional AI tailoring after the review', () => {
  render(
    <ResumeResult
      {...props}
      scan={{ ...scan, status: 'no_jd_result', jobDescriptionStatus: 'NOT_AVAILABLE_NO_JD', evidence: [] }}
    />,
  );
  expect(screen.queryByLabelText('Job description')).toBeNull();
  expect(screen.getByText(/Career Pro · \$19.99/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Compare with a job' })).toBeVisible();
  expect(screen.getByText('Recheck for free')).toBeVisible();
});
it('keeps paid actions and hides the upgrade on existing entitlements', () => {
  render(<ResumeResult {...props} access={{ ...access, paid: true }} />);
  expect(screen.getByText('Open saved edits')).toBeVisible();
  expect(screen.queryByText(/Explore AI tailoring/)).toBeNull();
});
it('does not authorize edits or show checkout for credits under review', () => {
  render(<ResumeResult {...props} access={{ ...access, paid: true, review: true }} />);
  expect(screen.getByText('Contact support')).toBeVisible();
  expect(screen.queryByText('Open saved edits')).toBeNull();
  expect(screen.queryByText(/Explore AI tailoring/)).toBeNull();
});
it('never creates a new recheck on an orphaned revision and still allows management', () => {
  render(<ResumeResult {...props} scan={{ ...scan, recheck: { child: true, left: 1 } }} />);
  expect(screen.queryByText('Recheck for free')).toBeNull();
  expect(screen.queryByText('View original')).toBeNull();
  fireEvent.click(screen.getByText('Manage or delete scan'));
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

it('shows only the changed excerpts from each version and clears both when hidden', async () => {
  const parent = { ...scan, id: 'base', rulesVersion: 'ats-d-v4.0' };
  const child = {
    ...scan,
    id: 'new',
    rulesVersion: 'ats-d-v4.0',
    recheck: { left: 0, child: true, previous: 87 },
    revision: { added: 1, removed: 1, oldLines: [5], newLines: [8], reordered: false },
  };
  const history = {
    ...access,
    scans: [
      { id: 'base', created: '', expires: '' },
      { id: 'new', originalId: 'base', child: true, created: '', expires: '' },
    ],
  };
  vi.spyOn(resumeApi, 'getScan').mockResolvedValue(parent);
  vi.mocked(resumeApi.getReview).mockImplementation(async (id) => ({
    notes: [
      {
        kind: 'keep',
        headline: 'Keep it',
        quote: id === 'base' ? 'Original wording' : 'Revised wording',
        location: 'Experience',
        reason: 'Reason',
        span: id === 'base' ? 5 : 8,
      },
      {
        kind: 'keep',
        headline: 'Other',
        quote: 'Unrelated example',
        location: 'Experience',
        reason: 'Reason',
        span: 11,
      },
    ],
    evidence: [],
  }));
  const { container } = render(<ResumeResult {...props} scan={child} access={history} />);
  await screen.findByText('Original wording');
  const comparison = container.querySelector('#changes')!;
  expect(comparison).toHaveTextContent('Revised wording');
  expect(comparison).not.toHaveTextContent('Unrelated example');
  fireEvent.click(screen.getAllByText('Hide my lines')[0]);
  expect(comparison).not.toHaveTextContent('Original wording');
  expect(comparison).not.toHaveTextContent('Revised wording');
  expect(screen.queryByText('Recheck for free')).toBeNull();
});

it('preserves the old score without claiming a gain across scoring versions', async () => {
  vi.spyOn(resumeApi, 'getScan').mockResolvedValue({ ...scan, id: 'base', rulesVersion: 'ats-d-v3.0' });
  const child = {
    ...scan,
    rulesVersion: 'ats-d-v4.0',
    diagnosticScore: 96,
    recheck: { left: 0, child: true, previous: 87 },
  };
  const history = {
    ...access,
    scans: [
      { id: 'base', created: '', expires: '' },
      { id: 'a', originalId: 'base', child: true, created: '', expires: '' },
    ],
  };
  render(<ResumeResult {...props} scan={child} access={history} />);
  expect(await screen.findByText(/scoring rules changed/)).toBeVisible();
  expect(screen.queryByText(/87 → 96/)).toBeNull();
});

it('keeps communication and analysis visible outside the technical skills count', () => {
  const rows = [...scan.evidence!, ...['communication', 'analytical'].map(label => ({
    id:label, kind:'skill' as const, label, state:'missing_evidence' as const,
    importance:'required' as const, rationale:'No literal keyword.',
  }))];
  render(<ResumeResult {...props} scan={{...scan, evidence:rows}} />);
  expect(screen.getByText(/1 of 2 required technical skills/)).toBeVisible();
  expect(screen.getByText('Communication')).toBeVisible();
  expect(screen.getByText('Analytical skills')).toBeVisible();
  expect(screen.getByRole('link', {name:'My scans'})).toHaveAttribute('href','/workspace?tab=resume');
  expect(screen.queryByRole('banner')).toBeNull();
});
