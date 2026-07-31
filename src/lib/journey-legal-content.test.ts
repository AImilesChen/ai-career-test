import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(join(process.cwd(), 'src', 'app', '[slug]', 'page.tsx'), 'utf8');

describe('Career Journey legal addendum publication contract', () => {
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
