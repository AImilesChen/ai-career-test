import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { ConsentBanner } from './ConsentBanner';
import { CONSENT_STORAGE_KEY } from '@/lib/consent';

describe('ConsentBanner', () => {
  beforeEach(() => localStorage.clear());

  it('shows choices in the required order before consent is decided', () => {
    render(<ConsentBanner />);
    const buttons = screen.getAllByRole('button').map((button) => button.textContent);
    expect(buttons).toEqual(['Reject non-essential', 'Manage preferences', 'Accept all']);
  });

  it('stores rejection and closes without enabling analytics', () => {
    render(<ConsentBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'Reject non-essential' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem(CONSENT_STORAGE_KEY)).toBe('{"analytics":false,"decided":true}');
  });

  it('lets the user explicitly save analytics preferences', () => {
    render(<ConsentBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'Manage preferences' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Analytics' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));
    expect(localStorage.getItem(CONSENT_STORAGE_KEY)).toBe('{"analytics":true,"decided":true}');
  });
});
