import { fireEvent, render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ResumeTemplatesPage from './page';

describe('Resume Templates contextual conversion', () => {
  it('renders the complete compact twelve-template selection grid while keeping builder access honest', () => {
    const html = renderToStaticMarkup(<ResumeTemplatesPage />);

    expect(html).toContain('Preview for free, then build privately');
    expect(html.match(/data-access-state="free"/g)).toHaveLength(1);
    expect(html.match(/data-access-state="sign-in"/g)).toHaveLength(12);
    expect(html.match(/data-access-state="plan-included"/g)).toHaveLength(12);
    expect(html.match(/Included in Resume Direction Pack/g)).toHaveLength(12);
    expect(html.match(/data-template-id=/g)).toHaveLength(12);
    expect(html.match(/<span>ATS-friendly<\/span>/g)).toHaveLength(12);
    expect(html.match(/Quick preview/g)).toHaveLength(12);
    expect(html).not.toContain('Best when you want');
    for (const template of ['Modern Professional', 'Classic Business', 'Minimal Elegant', 'Executive', 'Tech Compact', 'Career Switcher', 'Graduate', 'Contemporary Clean', 'Sales Impact', 'Project Portfolio', 'Academic Research', 'One-Page Focus']) {
      expect(html).toContain(`Use ${template}`);
    }
  });

  it('filters in place and opens a detailed quick preview without changing the template route', () => {
    render(<ResumeTemplatesPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Modern business' }));
    expect(screen.getAllByTestId('template-card')).toHaveLength(4);
    expect(screen.getByRole('heading', { name: 'Modern Professional' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Minimal Elegant' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Contemporary Clean' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sales Impact' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Classic Business' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'All templates' }));
    fireEvent.click(screen.getByRole('button', { name: 'Quick preview Executive' }));
    const dialog = screen.getByRole('dialog', { name: 'Executive template preview' });
    expect(within(dialog).getByText('Best when you want')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Use Executive' })).toHaveAttribute('href', '/workspace/resumes/new?template=executive');
  });
});
