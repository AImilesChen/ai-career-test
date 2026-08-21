import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeedbackWidget } from './FeedbackWidget';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('FeedbackWidget', () => {
  it('opens an accessible feedback dialog and restores trigger focus on Escape', () => {
    render(<FeedbackWidget />);
    const trigger = screen.getByRole('button', { name: 'Send feedback' });
    fireEvent.click(trigger);

    expect(screen.getByRole('dialog', { name: 'Send feedback' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Bug' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Suggestion' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Other' })).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toHaveAttribute('maxLength', '2000');
    expect(screen.getByLabelText('Email (optional)')).toHaveAttribute('type', 'email');

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('submits the minimal payload and shows success without navigating away', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    window.history.replaceState({}, '', '/pricing?from=test');
    const fetcher = vi.fn().mockResolvedValue(Response.json({ id: 'fb_1' }, { status: 201 }));
    vi.stubGlobal('fetch', fetcher);
    vi.stubGlobal('crypto', { randomUUID: () => '12345678-1234-4123-8123-123456789abc' });

    render(<FeedbackWidget />);
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Suggestion' }));
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: '  Please add clearer examples.  ' } });
    fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: '  reader@example.com  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));

    await screen.findByText('Thanks for helping us improve.');
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/feedback');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe('12345678-1234-4123-8123-123456789abc');
    expect(JSON.parse(String(init.body))).toMatchObject({
      type: 'suggestion',
      message: 'Please add clearer examples.',
      email: 'reader@example.com',
      pagePath: '/pricing?from=test',
      deviceCategory: 'mobile',
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('keeps the form open and explains a failed request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: { message: 'Too many requests.' } }, { status: 429 })));
    render(<FeedbackWidget />);
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Something is broken.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Please wait and try again.'));
    expect(screen.getByLabelText('Message')).toHaveValue('Something is broken.');
  });
});
