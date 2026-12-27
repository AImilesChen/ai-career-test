import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { inspectWriting, readWriting } from '@/lib/resume-writing';
import { resumeApi, type ResumeScan, type EvidenceItem } from '@/lib/resume-api';
import { RecheckSummary, WritingReview, useReview } from './ReviewDetails';
import { jobAdvice, differences } from './review-advice';

import { buildReview } from '@/lib/server/resume-feedback';
vi.mock('@/lib/resume-api', () => ({
  resumeApi: { getScan: vi.fn(), getScanSource: vi.fn(), getReview: vi.fn() },
}));
function Review({ scan }: { scan: ResumeScan }) {
  const review = useReview(scan.id);
  return <WritingReview scan={scan} review={review} />;
}

const doc =
  'Example\nWork Experience\n\n• Built dashboards for weekly reviews.\n• Reduced reporting time by 25% using SQL.\n• Shared weekly findings with regional managers.\nSkills\n• Excel, SQL, Python';
const sample: ResumeScan = {
  id: 's',
  status: 'no_jd_result',
  scoreKind: 'structure',
  diagnosticScore: 87,
  writing: inspectWriting(doc),
  structure: { sections: ['experience', 'education'], email: true, bullets: 3, numbers: 1, words: 70 },
};
const python: EvidenceItem = {
  id: 'skill',
  kind: 'skill',
  label: 'python',
  state: 'ambiguous',
  rationale: 'Mentioned, but no example.',
};
beforeEach(() => {
  vi.resetAllMocks();
});

describe('resume review writing notes', () => {
  it('returns only references, in priority order, without the private text', () => {
    expect(sample.writing).toEqual([
      { rule: 'briefing', section: 'experience', span: 5, bullet: 3 },
      { rule: 'dashboard', section: 'experience', span: 3, bullet: 1 },
      { rule: 'impact', section: 'experience', span: 4, bullet: 2 },
    ]);
    expect(readWriting(sample.writing)).toEqual(sample.writing);
    expect(readWriting([{ rule: 'unknown' }])).toBeUndefined();
  });
  it('omits contact, negation, learning goals and unsupported numeric claims', () => {
    expect(
      inspectWriting(
        'Projects\n- Contact me at demo@example.org\n- Never built a tool\n- Learning how to build dashboards\n- Team increased usage by 14%\n- Projected savings increased by 8%',
      ),
    ).toEqual([]);
  });
  it.each([
    ['Responsible for updating accounts', 'duty'],
    ['Handled order disputes over the phone', 'service'],
    ['Created a calendar for staff', 'build'],
    ['Built Excel forecasts for demand', 'forecast'],
    ['Led the opening shift', 'scope'],
    ['Ran ' + 'two '.repeat(38), 'dense'],
  ])('gives a specific note for %s', (line, rule) => {
    expect(inspectWriting('Selected Projects\n1. ' + line)[0]).toMatchObject({
      rule,
      section: 'projects',
      bullet: 1,
    });
  });
  it('shows three selected excerpts without fetching the full source and lets the owner hide them', async () => {
    vi.mocked(resumeApi.getReview).mockResolvedValue(
      buildReview(
        doc.replace('Built dashboards for weekly reviews.', 'Created Excel forecasts for seasonal demand.'),
        'Target',
      ),
    );
    const { container } = render(<Review scan={sample} />);
    await screen.findByText('Keep this measurable result');
    expect(resumeApi.getScanSource).not.toHaveBeenCalled();
    expect(container.querySelectorAll('blockquote')).toHaveLength(3);
    expect(container.querySelectorAll('details')).toHaveLength(0);
    expect(container.textContent).not.toMatch(/Excel, SQL|\\[.+\\]/);
    expect(screen.getByText(/What did you tell regional/)).toBeVisible();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    fireEvent.click(screen.getByText('Copy edit'));
    await screen.findByText('Copied');
    expect(writeText).toHaveBeenCalledWith('Forecasted seasonal demand in Excel.');
    fireEvent.click(screen.getByText('Hide my lines'));
    expect(container.querySelector('blockquote')).toBeNull();
    fireEvent.click(screen.getByText('Show my lines'));
    expect((await screen.findByText('findings')).closest('blockquote')).toHaveTextContent(
      'Shared weekly findings',
    );
  });
  it('can read an authorized historical review without rewriting the original score', async () => {
    vi.mocked(resumeApi.getReview).mockResolvedValue(buildReview(doc));
    render(<Review scan={{ ...sample, writing: undefined }} />);
    expect(await screen.findByText('Keep this measurable result')).toBeVisible();
  });
  it('never fabricates a quote if a source has expired', async () => {
    vi.mocked(resumeApi.getReview).mockRejectedValue(new Error());
    const { container } = render(<Review scan={sample} />);
    await screen.findByRole('alert');
    expect(container.querySelector('blockquote')).toBeNull();
    expect(screen.queryByText('Copy edit')).toBeNull();
  });
  it('keeps a learning goal distinct from personal work', () => {
    expect(
      jobAdvice({ ...python, rationale: 'Learning, planned work or an unverified qualification.' }, 'Python'),
    ).toHaveLength(1);
    expect(jobAdvice(python, 'Python')[1]).toContain('What data');
    expect(
      jobAdvice({ ...python, importance: 'preferred', state: 'missing_evidence' }, 'Python')[0],
    ).toContain('Optional');
  });
  it('compares named requirements, independent of ordering and IDs at equal scores', () => {
    const role = { ...sample, jobDescriptionStatus: 'AVAILABLE' as const };
    const sql = { ...python, label: 'sql', state: 'supported' as const };
    const prior = { ...role, evidence: [python, sql] };
    const after = {
      ...role,
      evidence: [
        { ...sql, state: 'missing_evidence' as const },
        { ...python, id: 'new', state: 'supported' as const },
      ],
    };
    expect(differences(prior, after)).toEqual([
      ['Lost support', 'SQL'],
      ['Now supported', 'Python'],
    ]);
    expect(differences(prior, sample)).toEqual([]);
  });
  it('shows new and lost structure evidence even at equal scores', () => {
    expect(
      differences(sample, {
        ...sample,
        structure: { ...sample.structure!, sections: ['experience', 'projects'], bullets: 4, email: false },
      }),
    ).toEqual([
      ['Bullet points', '3 → 4'],
      ['Email', 'No longer detected'],
      ['New sections', 'projects'],
      ['Sections no longer detected', 'education'],
    ]);
  });
  it('does not fetch inaccessible parents', () => {
    render(<RecheckSummary scan={sample} />);
    expect(resumeApi.getScan).not.toHaveBeenCalled();
  });
});
