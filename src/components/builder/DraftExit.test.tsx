import Link from 'next/link';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DraftExit } from './DraftExit';

function wouldPrompt() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

it('warns on reload only while there is unsaved work', () => {
  const clean = { changes: false, answers: false, versions: false };
  const { rerender, unmount } = render(<DraftExit {...clean} />);
  expect(wouldPrompt()).toBe(false);
  for (const flag of ['changes', 'answers', 'versions']) {
    rerender(<DraftExit {...clean} {...{ [flag]: true }} />);
    expect(wouldPrompt()).toBe(true);
    rerender(<DraftExit {...clean} />);
    expect(wouldPrompt()).toBe(false);
  }
  rerender(<DraftExit {...clean} answers />);
  unmount();
  expect(wouldPrompt()).toBe(false);
});

it('keeps the draft protected when cancelling or when device storage fails', () => {
  const save = vi.fn(() => { throw new Error('device full'); });
  const proto = HTMLDialogElement.prototype;
  Object.defineProperties(proto, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', ''); } },
    close: { configurable: true, value() {} },
  });
  try {
    render(
      <>
        <Link href="/pricing" prefetch={false}>Pricing</Link>
        <DraftExit answers={false} versions={false} changes saveLocal={save} />
      </>,
    );
    expect(fireEvent.click(screen.getByText('Pricing'))).toBe(false);
    fireEvent.click(screen.getByText('Keep editing'));
    expect(save).not.toHaveBeenCalled();
    expect(wouldPrompt()).toBe(true);
    fireEvent.click(screen.getByText('Pricing'));
    fireEvent.click(screen.getByText('Save on this device and leave'));
    expect(screen.getByRole('alert')).toHaveTextContent('still open');
    expect(wouldPrompt()).toBe(true);
  } finally {
    cleanup();
    Reflect.deleteProperty(proto, 'showModal');
    Reflect.deleteProperty(proto, 'close');
  }
});
