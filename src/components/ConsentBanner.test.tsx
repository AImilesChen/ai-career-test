import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { ConsentBanner } from './ConsentBanner';
import { CONSENT_OPEN_EVENT, CONSENT_STORAGE_KEY } from '@/lib/consent';

describe('ConsentBanner', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.style.overflow = '';
  });

  it('shows every adopted consent action and an accessible close target', () => {
    render(<ConsentBanner />);
    expect(screen.getByRole('button', { name: 'Manage choices' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept all' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject non-essential' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close cookie choices' })).toHaveClass('consent-close');
  });

  it('keeps every mobile consent action at least 44px tall', () => {
    const css = readFileSync(`${process.cwd()}/src/app/globals.css`, 'utf8');
    expect(css).toContain('.consent-close{top:12px;right:14px;width:44px;height:44px}');
    expect(css).toContain('.consent-actions .btn{min-height:44px}');
  });

  it('stores rejection and closes without enabling analytics', () => {
    render(<ConsentBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'Reject non-essential' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem(CONSENT_STORAGE_KEY)).toBe('{"analytics":false,"decided":true}');
  });

  it('locks scrolling, focuses the manage heading, then saves synchronously and restores focus', () => {
    render(<><button data-consent-focus>Continue</button><ConsentBanner /></>);
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.click(screen.getByRole('button', { name: 'Manage choices' }));
    expect(screen.getByRole('heading', { name: 'Manage Preferences' })).toHaveFocus();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Optional analytics' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveFocus();
    expect(localStorage.getItem(CONSENT_STORAGE_KEY)).toBe('{"analytics":true,"decided":true}');
  });

  it('treats Close as rejecting optional analytics and restores the usable Continue control', () => {
    render(<><button data-consent-focus>Continue</button><ConsentBanner /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Close cookie choices' }));
    expect(localStorage.getItem(CONSENT_STORAGE_KEY)).toBe('{"analytics":false,"decided":true}');
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveFocus();
  });

  it('reopens saved choices from the shared footer event and closes on Escape', () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, '{"analytics":true,"decided":true}');
    render(<><button>Cookie choices</button><button data-consent-focus>Continue</button><ConsentBanner /></>);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const trigger = screen.getByRole('button', { name: 'Cookie choices' });
    trigger.focus();
    fireEvent(window, new Event(CONSENT_OPEN_EVENT));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem(CONSENT_STORAGE_KEY)).toBe('{"analytics":true,"decided":true}');
    expect(trigger).toHaveFocus();
  });

  it('keeps both consent states named and traps focus from their headings', () => {
    render(<ConsentBanner />);
    const choiceDialog = screen.getByRole('dialog', { name: 'We value your privacy' });
    const choiceHeading = screen.getByRole('heading', { name: 'We value your privacy' });
    expect(choiceHeading).toHaveFocus();
    fireEvent.keyDown(choiceDialog, { key: 'Tab', shiftKey: true });
    expect(screen.getByRole('link', { name: 'Read the Cookie Policy' })).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: 'Manage choices' }));
    const manageDialog = screen.getByRole('dialog', { name: 'Manage Preferences' });
    const manageHeading = screen.getByRole('heading', { name: 'Manage Preferences' });
    expect(manageHeading).toHaveFocus();
    fireEvent.keyDown(manageDialog, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Back to cookie choices' })).toHaveFocus();
  });
});
