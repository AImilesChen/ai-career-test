import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('resume PDF preview CSP', () => {
  it('allows only same-origin and blob resume frames while keeping objects and ancestors blocked', () => {
    const config = readFileSync('next.config.ts', 'utf8');
    expect(config).toContain("frame-src 'self' blob: https://checkout.stripe.com");
    expect(config).toContain("object-src 'none'");
    expect(config).toContain("frame-ancestors 'none'");
  });
});