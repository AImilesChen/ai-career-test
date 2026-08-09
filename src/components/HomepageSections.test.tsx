import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { HomepageSections } from './HomepageSections';
import { SessionProvider } from './SessionProvider';

afterEach(cleanup);

describe('HomepageSections', () => {
  it('explains the adopted three-step flow and four-signal framework before asking visitors to commit', () => {
    render(<HomepageSections />);

    expect(screen.getByRole('heading', { name: 'How it works' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Take the assessment' })).toBeInTheDocument();
    expect(screen.getByText(/answer 40 focused questions/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What we analyze' })).toBeInTheDocument();
    for (const signal of ['Interests & Values', 'Strengths', 'Personality Signals', 'AI-Era Preferences']) {
      expect(screen.getByRole('heading', { name: signal })).toBeInTheDocument();
    }
  });

  it('moves the Career Toolkit ahead of education and groups it by three user tasks', () => {
    const { container } = render(<SessionProvider initialSession={{ user: null, access: { resumeDirectionPack: 'required' } }}><HomepageSections /></SessionProvider>);

    const toolkit = screen.getByTestId('career-toolkit');
    const process = screen.getByRole('heading', { name: 'How it works' }).closest('section');
    expect(process).not.toBeNull();
    expect(toolkit.compareDocumentPosition(process!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const task of ['Choose a direction', 'Build application materials', 'Prepare and progress']) {
      expect(within(toolkit).getByRole('heading', { name: task })).toBeInTheDocument();
    }
    expect(within(toolkit).getAllByText('Free').length).toBeGreaterThanOrEqual(3);
    expect(within(toolkit).getAllByText('Sign in · Resume Direction Pack')).toHaveLength(2);
    expect(within(toolkit).getByText('Sign in · Eligible plan')).toBeInTheDocument();
    expect(within(toolkit).queryByText('Sign in required')).not.toBeInTheDocument();
    expect(container.querySelectorAll('[data-access-state]').length).toBeGreaterThanOrEqual(6);
    for (const card of container.querySelectorAll('.public-v5-task-card')) {
      const linkGroup = card.querySelector('.public-v5-task-links');
      const accessGroup = card.querySelector('.public-v5-group-access');
      expect(accessGroup?.textContent).toContain('Private tools');
      expect(linkGroup).not.toBeNull();
      if (!linkGroup || !accessGroup) continue;
      const children = Array.from(linkGroup.children);
      const accessGroupIndex = children.indexOf(accessGroup);
      expect(accessGroupIndex).toBeGreaterThan(0);
      for (const child of children.slice(0, accessGroupIndex)) {
        expect(child.tagName).toBe('A');
        expect(child.querySelector('[data-access-state="free"]')).not.toBeNull();
      }
      for (const child of children.slice(accessGroupIndex + 1)) {
        expect(child.tagName).toBe('A');
        expect(child.querySelector('[data-access-state="free"]')).toBeNull();
      }
    }
  });

  it('previews both the assessment experience and the report value', () => {
    render(<HomepageSections />);

    expect(screen.getByText('Sample question · preview only')).toBeInTheDocument();
    expect(screen.getAllByTestId('sample-answer')).toHaveLength(4);
    expect(screen.getByRole('link', { name: /explore the sample report/i })).toHaveAttribute('href', '/report/sample');
    expect(screen.getByRole('heading', { name: 'Full Career Report' })).toBeInTheDocument();
    expect(screen.getByText(/full fit rationale, expanded matches, watch-outs, roadmap/i)).toBeInTheDocument();
  });

  it('shows the confirmed one-time options without subscription language', () => {
    const { container } = render(<HomepageSections />);

    const pricing = screen.getByTestId('home-pricing');
    expect(within(pricing).getByText('$0')).toBeInTheDocument();
    expect(within(pricing).getByText('$9.99')).toBeInTheDocument();
    expect(within(pricing).getByText('$19.99')).toBeInTheDocument();
    expect(within(pricing).getAllByText(/tax included/i)).toHaveLength(2);
    expect(within(pricing).getByText(/One-time digital purchases\. No subscription or automatic renewal\. Private builders and exports require Google sign-in/i)).toBeInTheDocument();
    expect(screen.getAllByText(/12 .*layouts built from 7 core templates/i).length).toBeGreaterThanOrEqual(2);
    expect(container.textContent).not.toMatch(/monthly/i);
  });

  it('keeps the main conversion routes explicit', () => {
    render(<HomepageSections />);

    expect(screen.getByRole('link', { name: 'Start the free test' })).toHaveAttribute('href', '/test');
    expect(screen.getByRole('link', { name: 'Explore the sample report' })).toHaveAttribute('href', '/report/sample');
    expect(screen.getByRole('link', { name: 'Compare report options' })).toHaveAttribute('href', '/pricing');
  });

  it('closes the adopted page with one explicit primary action', () => {
    render(<HomepageSections />);

    const heading = screen.getByRole('heading', { name: 'Ready to explore a clearer direction?' });
    const finalSection = heading.closest('section');
    expect(finalSection).not.toBeNull();
    expect(within(finalSection!).getAllByRole('link')).toHaveLength(1);
    expect(within(finalSection!).getByRole('link', { name: 'Start the free test' })).toHaveAttribute('href', '/test');
  });
});
