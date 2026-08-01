import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

describe('P2-Foundation analytics contracts', () => {
  it('keeps optional provider delivery behind consent and CSP-compatible', () => {
    const consent = read('src/components/ConsentAnalytics.tsx');
    const csp = read('next.config.ts');
    expect(consent).toContain('if (!enabled || isBearerShareRoute) return null;');
    expect(consent).toContain("localStorage.setItem('plausible_ignore', 'true')");
    expect(csp).toContain('https://plausible.io');
    expect(csp).toContain('https://www.google-analytics.com');
  });

  it('covers the public-content, free-test, ATS and paid funnel entry points', () => {
    expect(read('src/components/Header.tsx')).toContain("trackCareerEvent('navigation_click'");
    expect(read('src/components/ContentAnalytics.tsx')).toContain("trackCareerEvent('content_engaged'");
    expect(read('src/components/resume/ResumeUpload.tsx')).toContain("trackCareerEvent('ats_scan_complete'");
    expect(read('src/components/CheckoutPreview.tsx')).toContain("trackCareerEvent('checkout_return'");
  });

  it('documents aggregate paid truth without selecting sensitive identifiers', () => {
    const sql = read('scripts/p2_foundation_paid_truth.sql');
    expect(sql).toContain("status = 'fulfilled'");
    expect(sql).toContain("e.status = 'processed'");
    expect(sql).not.toMatch(/SELECT\s+(?:[^;]*,\s*)?(?:user_id|session_id|assessment_id|checkout_session_id|payment_intent_id)\b/i);
  });
});
