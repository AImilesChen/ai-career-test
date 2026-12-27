import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import SampleScan, { metadata } from './page';

it('renders a standalone fictional scan with internally consistent scores and no private links', () => {
  const { container } = render(<SampleScan />);
  expect(metadata.alternates?.canonical).toBe('/ats-resume-checker/sample');
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ATS resume example');
  expect(screen.getByText(/Maya and her application are fictional/)).toBeVisible();
  const values = Array.from(container.querySelectorAll('.rvBars b'), (n) =>
    Number(n.textContent?.split('/')[0]),
  );
  expect(values).toHaveLength(6);
  expect(values.reduce((a, b) => a + b)).toBe(96);
  expect(container.querySelectorAll('.rvSkills>div')).toHaveLength(3);
  expect(container.querySelector('a[href*="/scan/"]')).toBeNull();
  expect(screen.getAllByRole('link', { name: /Check my resume/ })).toHaveLength(2);
  expect(container.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(2);
  for (const tag of container.querySelectorAll('script'))
    expect(JSON.parse(tag.textContent || '{}')['@type']).toMatch(/FAQPage|BreadcrumbList/);
  const dialog = container.querySelector('dialog')!;
  dialog.showModal = () => dialog.setAttribute('open', '');
  fireEvent.click(screen.getByText('View job posting'));
  expect(dialog).toHaveTextContent('Preferred');
  fireEvent.click(screen.getByText('View sample resume'));
  expect(dialog).toHaveTextContent('Maya Chen');
});
