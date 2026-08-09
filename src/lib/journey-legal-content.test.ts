import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(join(process.cwd(), 'src', 'app', '[slug]', 'page.tsx'), 'utf8');

describe('Career Journey legal addendum publication contract', () => {
  it('publishes an effective refund policy with automatic-failure and delivered-service boundaries', () => {
    expect(source).toContain('Automatic refunds');
    expect(source).toContain('If the final generation attempt fails');
    expect(source).toContain('Not opening the report or not downloading the PDF does not by itself mean the service was undelivered.');
    expect(source).toContain('Effective August 9, 2026');
    expect(source).not.toContain('Payment functionality remains unavailable until separately approved and activated.');
  });

  it('publishes finalized operator, age, retention, and governing-law terms without exposing personal details', () => {
    expect(source).toContain("const LEGAL_EFFECTIVE_DATE = 'Effective August 9, 2026'");
    expect(source).toContain('The service is intended only for people who are at least 18 years old.');
    expect(source).toContain('governed by the laws applicable at the operator’s location');
    expect(source).toContain('mandatory consumer-protection rights that apply where you live');
    expect(source).toContain('Operator contact details required for a valid legal request can be obtained through support@aicareertest.work.');
    expect(source).toContain('Assessment answers and generated reports are retained for 30 days');
    expect(source).toContain('security and error logs are generally retained for 30 to 90 days');
    expect(source).not.toContain('Draft for independent legal review');
    expect(source).not.toContain('pending approval');
    expect(source).not.toContain('require owner and legal confirmation');
  });

  it.each([
    ['Career Journey tools', 'These tools are private by default.'],
    ['Retention and deletion', 'a download link is valid for no more than 15 minutes.'],
    ['Private content boundary', 'on public pages or in public share cards.'],
    ['Truthful materials and private use', 'it is not a verification of any fact.'],
    ['Planning and interview support', 'they are not employment, legal, immigration, tax, financial, or other professional advice.'],
    ['Private workspace information', 'an account record, not an advertising cookie.'],
    ['Career Journey access after a payment event', 'A support request is not an automatic refund decision.'],
    ['Career Journey materials', 'They may be incomplete, inaccurate, or unsuitable for a particular situation.'],
    ['Career Journey', 'must not enable web search, plugins, external tools, or an unapproved fallback for private content.'],
  ])('publishes the required section and approved text: %s', (heading, requiredText) => {
    expect(source).toContain(`['${heading}',`);
    expect(source).toContain(requiredText);
  });
});
