import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Home from './page';

describe('homepage P1 hero shortcuts', () => {
  it('offers three free task shortcuts before sign-in or entitlement checks', () => {
    render(<Home />);

    const shortcuts = screen.getByRole('navigation', { name: 'Free career resources' });
    const expected = [
      ['Explore Careers', '/careers'],
      ['Interview Prep', '/interview-prep'],
      ['Resume Templates', '/resume-templates'],
    ] as const;

    expect(within(shortcuts).getAllByRole('link')).toHaveLength(3);
    expect(within(shortcuts).getAllByText('Free')).toHaveLength(3);
    for (const [name, href] of expected) {
      expect(within(shortcuts).getByRole('link', { name: new RegExp(name, 'i') })).toHaveAttribute('href', href);
    }
  });
});
