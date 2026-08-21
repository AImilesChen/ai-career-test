import { fireEvent, screen, waitFor } from '@testing-library/dom';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const widgetScript = readFileSync(join(process.cwd(), 'public/feedback-widget.js'), 'utf8');

function mountWidget() {
  new Function(widgetScript)();
}

beforeEach(() => {
  document.body.innerHTML = '';
  window.history.replaceState({}, '', '/');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('static FeedbackWidget', () => {
  it('opens an accessible dialog and restores trigger focus on Escape', () => {
    mountWidget();
    const trigger = screen.getByRole('button', { name: 'Send feedback' });
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Send feedback' });
    expect(screen.getByRole('radio', { name: 'Bug' })).toBeChecked();
    expect(screen.getByLabelText('Message')).toHaveAttribute('maxlength', '2000');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('submits the minimal payload and shows success without navigation', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    window.history.replaceState({}, '', '/pricing?from=test');
    const fetcher = vi.fn().mockResolvedValue(Response.json({ id: 'fb_1' }, { status: 201 }));
    vi.stubGlobal('fetch', fetcher);
    vi.stubGlobal('crypto', { randomUUID: () => '12345678-1234-4123-8123-123456789abc' });
    mountWidget();
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Suggestion' }));
    fireEvent.input(screen.getByLabelText('Message'), { target: { value: '  Please add clearer examples.  ' } });
    fireEvent.input(screen.getByLabelText('Email (optional)'), { target: { value: '  reader@example.com  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));
    await screen.findByText('Thanks for helping us improve.');
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/feedback');
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe('12345678-1234-4123-8123-123456789abc');
    expect(JSON.parse(String(init.body))).toMatchObject({
      type: 'suggestion',
      message: 'Please add clearer examples.',
      email: 'reader@example.com',
      pagePath: '/pricing?from=test',
      deviceCategory: 'mobile',
    });
  });

  it('preserves input and explains a failed request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status: 429 })));
    mountWidget();
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    fireEvent.input(screen.getByLabelText('Message'), { target: { value: 'Something is broken.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Please wait and try again.'));
    expect(screen.getByLabelText('Message')).toHaveValue('Something is broken.');
  });
});
