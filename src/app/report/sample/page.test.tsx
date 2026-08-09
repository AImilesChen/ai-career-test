import { readFile } from 'node:fs/promises';
import { render, screen, within } from '@testing-library/react';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import SampleReportPage from './page';

const expectedSections = [
  'Executive summary and limits',
  'Interests',
  'Personality and work style',
  'Work values',
  'Skills and AI readiness',
  'Top 5 career matches',
  'Skill gaps and development',
  'AI risk and leverage',
  '30/60/90-day roadmap',
  'Resume and interview themes',
] as const;

describe('public sample career report', () => {
  it('renders the complete ten-section paid-report contract with illustrative data', () => {
    const { container } = render(<SampleReportPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Sample Complete Career Report' })).toBeInTheDocument();
    expect(screen.getAllByText(/Illustrative data/i).length).toBeGreaterThan(0);
    expect(container.querySelectorAll('[data-sample-report-section]')).toHaveLength(10);
    for (const title of expectedSections) {
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    }
  });

  it('shows five distinct career matches with evidence, trade-offs, and experiments', () => {
    const { container } = render(<SampleReportPage />);
    const cards = [...container.querySelectorAll('[data-sample-career-match]')];

    expect(cards).toHaveLength(5);
    expect(new Set(cards.map((card) => within(card as HTMLElement).getByRole('heading', { level: 3 }).textContent)).size).toBe(5);
    for (const card of cards) {
      expect(within(card as HTMLElement).getByText('Why it fits')).toBeInTheDocument();
      expect(within(card as HTMLElement).getByText('Trade-off')).toBeInTheDocument();
      expect(within(card as HTMLElement).getByText('Validation experiment')).toBeInTheDocument();
    }
  });

  it('offers the bounded public next steps and a real static sample PDF', async () => {
    render(<SampleReportPage />);

    expect(screen.getAllByRole('link', { name: /Start Free Career Test/i })[0]).toHaveAttribute('href', '/test');
    expect(screen.getAllByRole('link', { name: /Compare Report Options/i })[0]).toHaveAttribute('href', '/pricing');
    expect(screen.getAllByRole('link', { name: /View Sample PDF/i })[0]).toHaveAttribute('href', '/sample-career-report.pdf');
    expect(screen.getByRole('img', { name: 'Cover of the Sample Complete Career Report PDF' })).toHaveAttribute('src', expect.stringContaining('sample-career-report-preview.jpg'));

    const file = await readFile('public/sample-career-report.pdf');
    const pdf = await PDFDocument.load(Uint8Array.from(file));
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(10);
  });
});
