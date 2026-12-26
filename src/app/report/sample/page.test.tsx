import { readFile } from 'node:fs/promises';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import SampleReportPage, { metadata } from './page';
import { roles, slides } from './data';

describe('public career test report sample', () => {
  it('exposes the illustrative example, matching limits and canonical metadata', () => {
    const { container } = render(<SampleReportPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sample Career Test Report');
    expect(screen.getByText('Fictional profile')).toBeInTheDocument();
    expect(screen.getByText(/don’t predict hiring chances/)).toBeVisible();
    expect(metadata.alternates?.canonical).toBe('/report/sample');
    const [report, trail] = JSON.parse(container.querySelector('script')!.textContent!);
    expect(report['@type']).toBe('Report');
    expect(report.encoding.contentUrl).toMatch(/\/sample-career-report.pdf$/);
    expect(trail['@type']).toBe('BreadcrumbList');
    expect(container.querySelectorAll('#faq details')).toHaveLength(6);
  });
  it('has working section links, mobile menu and a public path to the test, pricing and workspace', () => {
    render(<SampleReportPage />);
    const nav = screen.getByRole('navigation', { name: 'Sample report sections' });
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(5);
    for (const link of links) expect(document.querySelector(link.getAttribute('href')!)).toBeTruthy();
    const menu = screen.getByRole('button', { name: 'Open navigation' });
    fireEvent.click(menu);
    expect(menu).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByText('FAQ'));
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    for (const a of screen.getAllByRole('link', { name: /Start Free Career Test/ }))
      expect(a).toHaveAttribute('href', '/test');
    expect(screen.getByText('Compare all plans')).toHaveAttribute('href', '/pricing');
    expect(screen.getByText(/Already taken/)).toHaveAttribute('href', '/workspace');
  });
  it('keeps all five narratives available and synchronizes the selected profile', () => {
    const { container } = render(<SampleReportPage />);
    const buttons = within(screen.getByRole('group', { name: 'Select a career' })).getAllByRole('button');
    expect(buttons).toHaveLength(5);
    expect(new Set(roles.map((r) => r.title)).size).toBe(5);
    expect(container.querySelectorAll('article.careerDetail')).toHaveLength(5);
    buttons.forEach((button, i) => {
      fireEvent.click(button);
      expect(button).toHaveAttribute('aria-pressed', 'true');
      const role = roles[i];
      const article = screen.getByRole('article', { name: role.title });
      expect(article).toHaveTextContent(role.evidence);
      expect(article).toHaveTextContent(role.friction);
      fireEvent.click(within(article).getByText(/Daily work/));
      expect(article).toHaveTextContent(role.readiness);
    });
    fireEvent.keyDown(buttons[4], { key: 'ArrowRight' });
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
  });
  it('cycles six previews and serves the same 25-page sample for viewing and download', async () => {
    const { container } = render(<SampleReportPage />);
    for (const slide of slides) {
      expect(container.querySelector('#sheet')).toHaveAttribute('src', slide.src);
      expect((await readFile('public' + slide.src)).length).toBeGreaterThan(10000);
      fireEvent.click(screen.getByRole('button', { name: 'Next highlight' }));
    }
    expect(container.querySelector('#sheet')).toHaveAttribute('src', slides[0].src);
    expect(container.querySelectorAll('a[href="/sample-career-report.pdf"]')).toHaveLength(3);
    expect(screen.getByText('Download')).toHaveAttribute('download', 'Sample-Career-Test-Report.pdf');
    const doc = await PDFDocument.load(Uint8Array.from(await readFile('public/sample-career-report.pdf')));
    expect(doc.getPageCount()).toBe(25);
    expect(doc.getTitle()).toContain('Sample Career Test Report');
  });
});
