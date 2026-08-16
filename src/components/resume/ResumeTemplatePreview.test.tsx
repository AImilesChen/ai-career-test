import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ResumeTemplatePreview } from './ResumeTemplatePreview';

const multiPageText = ['ALEX CHEN', 'SUMMARY', ...Array.from({ length: 100 }, (_, index) => `Leadership result ${index + 1} grew revenue 42%.`)].join('\n');

describe('resume template preview reader', () => {
  it('keeps the executive navy identity on page one without obscuring continuation-page text', () => {
    const { container } = render(<ResumeTemplatePreview text={multiPageText} template="executive" />);
    expect(screen.getByRole('img', { name: 'Resume preview page 1 of 3' })).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: /Resume preview page/ })).toHaveLength(1);
    expect(container.querySelectorAll('[data-decoration="executive-header-band"]')).toHaveLength(1);
  });

  it('provides bounded page navigation and a truthful PDF-parity status', () => {
    render(<ResumeTemplatePreview text={multiPageText} template="executive" />);

    expect(screen.getByText('Preview matches exported PDF')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Template rendering status' })).toHaveTextContent('Rendered Executive');
    expect(screen.getByLabelText('Current page')).toHaveTextContent('Page 1 of 3');
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByLabelText('Current page')).toHaveTextContent('Page 2 of 3');
    expect(screen.getByRole('img', { name: 'Resume preview page 2 of 3' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(screen.getByLabelText('Current page')).toHaveTextContent('Page 1 of 3');
  });

  it('supports fit-width, actual size, and bounded zoom controls', () => {
    render(<ResumeTemplatePreview text="ALEX CHEN\nSUMMARY\nProduct leader." template="modern" />);
    const page = screen.getByTestId('resume-preview-page');
    expect(screen.getByRole('button', { name: 'Fit width' })).toHaveAttribute('aria-pressed', 'true');
    expect(page).toHaveAttribute('data-preview-zoom', 'fit');

    fireEvent.click(screen.getByRole('button', { name: '100%' }));
    expect(page).toHaveAttribute('data-preview-zoom', '100');
    expect(page).toHaveStyle({ width: '816px' });

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(page).toHaveAttribute('data-preview-zoom', '125');
    expect(screen.getByText('125%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(page).toHaveAttribute('data-preview-zoom', '100');
  });

  it('announces template rendering before showing the newly rendered template', async () => {
    const { rerender } = render(<ResumeTemplatePreview text="ALEX CHEN\nSUMMARY\nProduct leader." template="modern" />);
    rerender(<ResumeTemplatePreview text="ALEX CHEN\nSUMMARY\nProduct leader." template="classic" />);

    expect(screen.getByRole('status', { name: 'Template rendering status' })).toHaveTextContent('Rendering Classic Business');
    expect(screen.queryByText('Preview matches exported PDF')).not.toBeInTheDocument();
    expect(screen.getByText('Updating preview to match the selected template…')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('status', { name: 'Template rendering status' })).toHaveTextContent('Rendered Classic Business'));
    expect(screen.getByText('Preview matches exported PDF')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Final resume preview' })).toHaveAttribute('data-template', 'classic');
  });

  it('labels the original import as preview-only instead of claiming export parity', () => {
    render(<ResumeTemplatePreview text="ORIGINAL RESUME" template="modern" previewOnly />);
    expect(screen.getByText('Original source preview — not exportable')).toBeInTheDocument();
    expect(screen.queryByText('Preview matches exported PDF')).not.toBeInTheDocument();
  });

  it('returns to page one when the preview document changes', () => {
    const { rerender } = render(<ResumeTemplatePreview text={multiPageText} template="executive" />);
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByLabelText('Current page')).toHaveTextContent('Page 2 of 3');

    rerender(<ResumeTemplatePreview text="ALEX CHEN\nSUMMARY\nShort approved version." template="executive" />);
    expect(screen.getByLabelText('Current page')).toHaveTextContent('Page 1 of 1');
    rerender(<ResumeTemplatePreview text={multiPageText} template="executive" />);
    expect(screen.getByLabelText('Current page')).toHaveTextContent('Page 1 of 3');
  });
});
