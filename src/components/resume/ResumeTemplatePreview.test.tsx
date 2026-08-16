import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ResumeTemplatePreview } from './ResumeTemplatePreview';

describe('resume template page chrome', () => {
  it('keeps the executive navy identity on page one without obscuring continuation-page text', () => {
    const text = ['ALEX CHEN', 'SUMMARY', ...Array.from({ length: 100 }, (_, index) => `Leadership result ${index + 1} grew revenue 42%.`)].join('\n');
    const { container } = render(<ResumeTemplatePreview text={text} template="executive" />);
    expect(screen.getAllByRole('img', { name: /Resume preview page/ }).length).toBeGreaterThan(1);
    expect(container.querySelectorAll('[data-decoration="executive-header-band"]')).toHaveLength(1);
  });
});
