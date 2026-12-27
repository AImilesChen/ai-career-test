import { it, expect, vi } from 'vitest';
import { screen, fireEvent, render } from '@testing-library/react';
import { createResumeApiClient, resumeApi } from '@/lib/resume-api';
import { ScoreDetails } from './FreeReview';
import { ScanActions } from './ScanActions';
import { differences } from './review-advice';

const review = (rulesVersion: string) =>
  createResumeApiClient('https://app.example', async () =>
    Response.json({
      id: 'saved',
      status: 'no_jd_result',
      diagnostic: {
        rulesVersion,
        score: rulesVersion === 'ats-d-v4.0' ? 96 : 87,
        scoreKind: 'structure',
        sections: ['experience'],
        metrics: { bullets: 4, words: 62, quantifiedStatements: 1 },
        quality: {
          unique: 4,
          examples: 4,
          purpose: 3,
          duplicates: 0,
          goals: 0,
          listedOnly: ['python'],
          appliedSkills: ['sql'],
        },
        checks: [{ key: 'contact', points: 20, max: 20 }],
        revision: { added: 1, removed: 1, newLines: [6], oldLines: [6], reordered: false },
        writing: [1, 2, 3, 4].map((span) => ({ span, rule: 'build', bullet: span, section: 'experience' })),
      },
    }),
  ).getScan('saved');

it('preserves the legacy score explanation and uses the v4 breakdown for new checks', async () => {
  const old = await review('ats-d-v3.0'),
    recent = await review('ats-d-v4.0');
  const view = render(<ScoreDetails scan={old} />);
  expect(screen.getByText(/35 starting points/)).toBeInTheDocument();
  view.rerender(<ScoreDetails scan={recent} />);
  expect(screen.queryByText(/35 starting points/)).toBeNull();
  expect(screen.getByText('20/20')).toBeInTheDocument();
  expect(screen.getByText(/without a clear work example: python/)).toBeInTheDocument();
  expect(recent.writing).toHaveLength(4);
  expect(differences(old, recent)).toContainEqual(['Revision · new or updated', 'Line 6']);
});
it('shows the saved review when the uploaded revision is unchanged', async () => {
  const api = vi
    .spyOn(resumeApi, 'createScan')
    .mockResolvedValue({
      id: 'saved',
      status: 'no_jd_result',
      reused: true,
      message: 'Same text. No recheck used.',
    });
  try {
    const { container } = render(
      <ScanActions originalId="saved" left={1} attached={false} compare={false} />,
    );
    const input = container.querySelector('input[type="file"]')!;
    fireEvent.change(input, {
      target: { files: [new File(['resume'], 'sample.pdf', { type: 'application/pdf' })] },
    });
    fireEvent.click(screen.getByText('Recheck now'));
    expect(await screen.findByText(/No recheck used/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View saved review' })).toHaveAttribute(
      'href',
      '/ats-resume-checker/scan/saved',
    );
    expect(api).toHaveBeenCalledTimes(1);
  } finally {
    api.mockRestore();
  }
});
